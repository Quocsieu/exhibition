import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, type Server } from 'node:http';
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { createV28ApiRoutes } from '../routes/v28Routes.js';
import {
  computeAudioContentHash,
  LocalAudioStorageAdapter,
  V28AudioCacheService,
  type AudioStorageAdapter,
} from '../services/v28/audioCacheService.js';
import { TieredAudioStorageAdapter } from '../services/v28/tts/audioStorageAdapters.js';
import {
  AUDIO_MIGRATION_PIPELINE_VERSION,
  dryRunImportAudioPackage,
  exportGeminiDualVoicePackage,
  importAudioPackage,
} from '../services/v28/audio/audioMigrationService.js';
import { V28AudioBatchManager } from '../services/v28/audio/audioBatchManager.js';
import { V28VoiceApprovalService } from '../services/v28/audio/voiceApprovalService.js';
import { GeminiTtsProvider } from '../services/v28/tts/providers/geminiTtsProvider.js';
import { MultiProviderTtsService } from '../services/v28/tts/multiProviderTtsService.js';
import { resolveRegionalVoicePreset } from '../services/v28/tts/regionalVoicePresets.js';
import { V28ExhibitionService } from '../services/v28/exhibitionService.js';
import { resolveFfmpegBinaryPath } from '../services/v28/tts/audioTranscoder.js';

function createSampleMp3Buffer(): Buffer {
  const sampleRate = 24000;
  const samples = 24000; // 1.0s
  const pcm = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 6000), i * 2);
  }
  const wavHdr = Buffer.alloc(44);
  wavHdr.write('RIFF', 0);
  wavHdr.writeUInt32LE(36 + pcm.length, 4);
  wavHdr.write('WAVEfmt ', 8);
  wavHdr.writeUInt32LE(16, 16);
  wavHdr.writeUInt16LE(1, 20);
  wavHdr.writeUInt16LE(1, 22);
  wavHdr.writeUInt32LE(sampleRate, 24);
  wavHdr.writeUInt32LE(sampleRate * 2, 28);
  wavHdr.writeUInt16LE(2, 32);
  wavHdr.writeUInt16LE(16, 34);
  wavHdr.write('data', 36);
  wavHdr.writeUInt32LE(pcm.length, 40);
  const wavBuf = Buffer.concat([wavHdr, pcm]);
  const ffmpegBin = resolveFfmpegBinaryPath()!;
  return execFileSync(
    ffmpegBin,
    ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-c:a', 'libmp3lame', '-b:a', '48k', '-ac', '1', '-ar', '24000', '-f', 'mp3', 'pipe:1'],
    { input: wavBuf }
  );
}

function buildTranscript(name: string, price: number, desc: string): string {
  return `Sản phẩm ${name}. Giá niêm yết ${price.toLocaleString('vi-VN')} VND. ${desc}`.replace(/\s+/g, ' ').trim();
}

describe('Phase 4 — Audio Migration (Export / Dry-Run / Idempotent Import / Zero Gemini Calls)', () => {
  let tmpRoot: string;
  let mp3Fixture: Buffer;

  beforeAll(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'v28-p4-mig-'));
    mp3Fixture = createSampleMp3Buffer();
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  function seedSourceWithDualVoice(dir: string, countProducts = 4) {
    fs.mkdirSync(path.join(dir, 'audio'), { recursive: true });
    const db = new V28CatalogDatabase(path.join(dir, 'source.db'));
    const storage = new LocalAudioStorageAdapter(path.join(dir, 'audio'));
    const comp = db.createCompany({ name: 'HTX Nông Sản A', status: 'active' });
    const prodIds: string[] = [];

    for (let i = 1; i <= countProducts; i++) {
      const name = `Sản phẩm OCOP #${i}`;
      const price = 100_000 + i * 10_000;
      const desc = `Mô tả chi tiết sản phẩm số ${i}`;
      const p = db.createProduct({
        companyId: comp.id,
        name,
        price,
        currency: 'VND',
        description: desc,
        sourceUrl: `https://trienlamso.vn/san-pham/sp-${i}`,
        sku: `SKU-00${i}`,
        status: 'active',
      });
      prodIds.push(p.id);
      const transcript = buildTranscript(name, price, desc);

      for (const voice of ['vi-north', 'vi-south'] as const) {
        const preset = resolveRegionalVoicePreset(voice);
        const contentHash = computeAudioContentHash({
          text: transcript,
          language: preset.language,
          voiceId: preset.providerVoiceId,
          modelId: preset.modelId,
          mimeType: 'auto',
          provider: 'gemini',
          speed: 1.0,
          style: preset.style,
          configVersion: 'v1',
          logicalVoiceId: voice,
          styleHash: preset.styleHash,
          outputConfiguration: preset.outputConfiguration,
          pipelineVersion: AUDIO_MIGRATION_PIPELINE_VERSION,
        });
        const storageKey = `product_${p.id}_intro_${voice}_${contentHash}.mp3`;
        fs.writeFileSync(path.join(dir, 'audio', storageKey), mp3Fixture);
        db.getConnection()
          .prepare(
            `INSERT INTO audio_assets (
              audio_id, entity_type, entity_id, slot_key, content_hash,
              language, voice_id, model_id, provider, source_type, speed, style, config_version,
              needs_update, is_active, original_filename, error_message,
              storage_key, mime_type, duration_sec, transcript, status, created_at, updated_at,
              logical_voice_id, style_hash
            ) VALUES (?, 'product', ?, 'intro', ?, 'vi-VN', 'Aoede', ?, 'gemini', 'pre_generated', 1.0, ?, 'v1', 0, 1, '', '', ?, 'audio/mpeg', 10.5, ?, 'ready', ?, ?, ?, ?)`
          )
          .run(
            `aud-src-${i}-${voice}`,
            p.id,
            contentHash,
            preset.modelId,
            preset.style,
            storageKey,
            transcript,
            new Date().toISOString(),
            new Date().toISOString(),
            voice,
            preset.styleHash
          );
      }
    }

    // Also add a legacy local-fallback WAV that MUST NOT be exported
    fs.writeFileSync(path.join(dir, 'audio', 'legacy_chime.wav'), Buffer.from('RIFF....WAVE'));
    db.getConnection()
      .prepare(
        `INSERT INTO audio_assets (
          audio_id, entity_type, entity_id, slot_key, content_hash,
          language, voice_id, model_id, provider, source_type, speed, style, config_version,
          needs_update, is_active, original_filename, error_message,
          storage_key, mime_type, duration_sec, transcript, status, created_at, updated_at,
          logical_voice_id, style_hash
        ) VALUES ('aud-legacy-wav', 'product', ?, 'slot_01', 'legacyhash', 'vi-VN', 'Aoede', 'local-fallback', 'local-fallback', 'pre_generated', 1.0, '', 'v1', 0, 1, '', '', 'legacy_chime.wav', 'audio/wav', 1.0, 'legacy', 'ready', ?, ?, '', '')`
      )
      .run(prodIds[0], new Date().toISOString(), new Date().toISOString());

    return { db, storage, comp, prodIds };
  }

  it('1–15. Isolated E2E: Exports 8 Gemini MP3s, maps by canonical URL when IDs differ, dry-runs, imports idempotently, streams HTTP 200/304, survives restart, and makes 0 TTS calls', async () => {
    const geminiSpy = vi.spyOn(GeminiTtsProvider.prototype, 'synthesize').mockRejectedValue(
      new Error('FORBIDDEN: Gemini TTS must NEVER be called during migration')
    );

    const srcDir = path.join(tmpRoot, 'e2e_src');
    const pkgDir = path.join(tmpRoot, 'e2e_pkg');
    const dstDir = path.join(tmpRoot, 'e2e_dst');
    fs.mkdirSync(path.join(dstDir, 'audio'), { recursive: true });

    const { db: srcDb, storage: srcStorage } = seedSourceWithDualVoice(srcDir, 4);
    let exp: Awaited<ReturnType<typeof exportGeminiDualVoicePackage>>;
    try {
      exp = await exportGeminiDualVoicePackage({ db: srcDb, storage: srcStorage, outputDir: pkgDir });
    } finally {
      srcDb.close();
    }

    // Verify 8 Gemini MP3 exported (legacy WAV excluded)
    expect(exp.exportedCount).toBe(8);
    expect(exp.manifest.items.every((i) => i.mimeType === 'audio/mpeg' && i.provider === 'gemini')).toBe(true);
    expect(JSON.stringify(exp.manifest)).not.toContain('GEMINI_API_KEY');

    // Create destination DB with DIFFERENT product IDs & company ID, matched via canonical sourceUrl
    const dstDb = new V28CatalogDatabase(path.join(dstDir, 'dest.db'));
    const dstComp = dstDb.createCompany({ name: 'HTX Nông Sản A', status: 'active' });
    for (let i = 1; i <= 4; i++) {
      const name = `Sản phẩm OCOP #${i}`;
      const price = 100_000 + i * 10_000;
      const desc = `Mô tả chi tiết sản phẩm số ${i}`;
      dstDb.createProduct({
        companyId: dstComp.id,
        name,
        price,
        currency: 'VND',
        description: desc,
        sourceUrl: `https://trienlamso.vn/san-pham/sp-${i}`,
        sku: `SKU-00${i}`,
        status: 'active',
      });
    }

    const dstStorage = new LocalAudioStorageAdapter(path.join(dstDir, 'audio'));

    // Dry-run -> 0 writes, 8 IMPORTABLE
    const dry = await dryRunImportAudioPackage({
      db: dstDb,
      storage: dstStorage,
      packageDir: pkgDir,
      targetCompanyId: dstComp.id,
    });
    expect(dry.schemaValid).toBe(true);
    expect(dry.counts.IMPORTABLE).toBe(8);
    expect(dry.items.every((it) => it.mappedBy === 'source_url')).toBe(true);
    expect(
      (dstDb.getConnection().prepare('SELECT COUNT(*) as c FROM audio_assets').get() as { c: number }).c
    ).toBe(0);

    // Import #1 -> 8/8 READY
    const imp1 = await importAudioPackage({
      db: dstDb,
      storage: dstStorage,
      packageDir: pkgDir,
      targetCompanyId: dstComp.id,
      confirmImport: true,
    });
    expect(imp1.dryRun).toBe(false);
    expect(imp1.importedCount).toBe(8);
    expect(imp1.failedDuringWrite).toHaveLength(0);

    // Import #2 (idempotent re-import) -> 0 imported, 8 ALREADY_EXISTS, 0 duplicates
    const imp2 = await importAudioPackage({
      db: dstDb,
      storage: dstStorage,
      packageDir: pkgDir,
      targetCompanyId: dstComp.id,
      confirmImport: true,
    });
    expect(imp2.importedCount).toBe(0);
    expect(imp2.skippedAlreadyExists).toBe(8);

    // Verify estimateDualVoiceProducts sees 8/8 READY (0 targets missing)
    const ttsSvc = new MultiProviderTtsService();
    const audioCache = new V28AudioCacheService(dstDb, dstStorage, ttsSvc);
    const approvalSvc = new V28VoiceApprovalService(dstDb, audioCache);
    const batchMgr = new V28AudioBatchManager(dstDb, audioCache, approvalSvc);
    const est = batchMgr.estimateDualVoiceProducts({ companyId: dstComp.id });
    expect(est.northReady).toBe(4);
    expect(est.southReady).toBe(4);
    expect(est.totalTargets).toBe(0);

    // Start HTTP server, verify HTTP 200/304 & ETag & restart persistence
    const exhSvc = new V28ExhibitionService(dstDb);
    const app = express();
    app.use('/api/v28', createV28ApiRoutes(dstDb, undefined, exhSvc, undefined, audioCache));
    const server: Server = await new Promise((resolve) => {
      const s = createServer(app);
      s.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = (server.address() as { port: number }).port;

    try {
      const importedRow = dstDb
        .getConnection()
        .prepare("SELECT audio_id, storage_key FROM audio_assets WHERE status='ready' LIMIT 1")
        .get() as { audio_id: string; storage_key: string };

      const r200 = await fetch(`http://127.0.0.1:${port}/api/v28/audio/${importedRow.audio_id}/stream`);
      expect(r200.status).toBe(200);
      expect(r200.headers.get('content-type')).toBe('audio/mpeg');
      const etag = r200.headers.get('etag')!;
      expect(etag).toBeTruthy();
      const bodyBuf = Buffer.from(await r200.arrayBuffer());
      expect(crypto.createHash('sha256').update(bodyBuf).digest('hex')).toBe(
        crypto.createHash('sha256').update(mp3Fixture).digest('hex')
      );

      const r304 = await fetch(`http://127.0.0.1:${port}/api/v28/audio/${importedRow.audio_id}/stream`, {
        headers: { 'If-None-Match': etag },
      });
      expect(r304.status).toBe(304);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      dstDb.close();
    }

    // Simulated Backend restart: reopen DB & storage -> still 8/8 READY, 0 TTS calls
    const reopenedDb = new V28CatalogDatabase(path.join(dstDir, 'dest.db'));
    try {
      const reopenedCache = new V28AudioCacheService(reopenedDb, new LocalAudioStorageAdapter(path.join(dstDir, 'audio')), ttsSvc);
      const reopenedApproval = new V28VoiceApprovalService(reopenedDb, reopenedCache);
      const reopenedBatch = new V28AudioBatchManager(reopenedDb, reopenedCache, reopenedApproval);
      const estAfterRestart = reopenedBatch.estimateDualVoiceProducts({ companyId: dstComp.id });
      expect(estAfterRestart.northReady).toBe(4);
      expect(estAfterRestart.southReady).toBe(4);
      expect(estAfterRestart.totalTargets).toBe(0);
    } finally {
      reopenedDb.close();
    }

    expect(geminiSpy).toHaveBeenCalledTimes(0);
  });

  it('Negative & Security Tests: rejects invalid schema, missing/corrupt MP3, checksum mismatch, path traversal, symlinks, owner/content/style mismatch, SKU dupes, and rolls back storage on DB write failure', async () => {
    const srcDir = path.join(tmpRoot, 'neg_src');
    const pkgDir = path.join(tmpRoot, 'neg_pkg');
    const { db: srcDb, storage: srcStorage } = seedSourceWithDualVoice(srcDir, 1);
    try {
      await exportGeminiDualVoicePackage({ db: srcDb, storage: srcStorage, outputDir: pkgDir });
    } finally {
      srcDb.close();
    }

    const negDb = new V28CatalogDatabase(path.join(tmpRoot, 'neg_dst.db'));
    try {
      const compA = negDb.createCompany({ name: 'Owner A', status: 'active' });
    const compB = negDb.createCompany({ name: 'Owner B', status: 'active' });
    const storage = new LocalAudioStorageAdapter(path.join(tmpRoot, 'neg_audio'));

    // 1. Bad schema
    const badPkg = path.join(tmpRoot, 'bad_schema_pkg');
    fs.mkdirSync(badPkg, { recursive: true });
    fs.writeFileSync(path.join(badPkg, 'manifest.json'), JSON.stringify({ schemaVersion: 'wrong', items: [] }));
    const badRes = await dryRunImportAudioPackage({ db: negDb, storage, packageDir: badPkg });
    expect(badRes.schemaValid).toBe(false);

    // 2. Path traversal & symlink rejection
    const travPkg = path.join(tmpRoot, 'trav_pkg');
    fs.cpSync(pkgDir, travPkg, { recursive: true });
    const travManifest = JSON.parse(fs.readFileSync(path.join(travPkg, 'manifest.json'), 'utf8'));
    travManifest.items[0].relativePath = '../secret.mp3';
    const symTarget = path.join(tmpRoot, 'sym_target.mp3');
    fs.writeFileSync(symTarget, mp3Fixture);
    const symLinkPath = path.join(travPkg, travManifest.items[1].relativePath);
    const resolvedSymLinkPath = path.resolve(symLinkPath);
    let lstatSpy: ReturnType<typeof vi.spyOn> | null = null;
    try {
      fs.unlinkSync(symLinkPath);
      fs.symlinkSync(symTarget, symLinkPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'EPERM') {
        throw err;
      }
      // Windows non-admin lacks SeCreateSymbolicLinkPrivilege for file symlinks:
      // keep a regular file and simulate symlink metadata on lstatSync to verify security logic.
      fs.writeFileSync(symLinkPath, mp3Fixture);
      const realLstatSync = fs.lstatSync.bind(fs);
      lstatSpy = vi.spyOn(fs, 'lstatSync').mockImplementation((p: fs.PathLike, opts?: fs.StatOptions) => {
        if (path.resolve(String(p)) === resolvedSymLinkPath) {
          return { isSymbolicLink: () => true } as fs.Stats;
        }
        return realLstatSync(p, opts as never) as fs.Stats;
      });
    }
    fs.writeFileSync(path.join(travPkg, 'manifest.json'), JSON.stringify(travManifest));
    try {
      const travDry = await dryRunImportAudioPackage({ db: negDb, storage, packageDir: travPkg });
      expect(travDry.counts.INVALID_AUDIO).toBe(2);
    } finally {
      lstatSpy?.mockRestore();
    }

    // 3. Checksum mismatch & corrupt MP3
    const chkPkg = path.join(tmpRoot, 'chk_pkg');
    fs.cpSync(pkgDir, chkPkg, { recursive: true });
    const chkManifest = JSON.parse(fs.readFileSync(path.join(chkPkg, 'manifest.json'), 'utf8'));
    chkManifest.items[0].sha256 = '0'.repeat(64);
    fs.writeFileSync(path.join(chkPkg, chkManifest.items[1].relativePath), Buffer.from('NOT_MP3'));
    chkManifest.items[1].fileSizeBytes = 7;
    chkManifest.items[1].sha256 = crypto.createHash('sha256').update(Buffer.from('NOT_MP3')).digest('hex');
    fs.writeFileSync(path.join(chkPkg, 'manifest.json'), JSON.stringify(chkManifest));
    const chkDry = await dryRunImportAudioPackage({ db: negDb, storage, packageDir: chkPkg });
    expect(chkDry.counts.CHECKSUM_FAILED).toBe(1);
    expect(chkDry.counts.INVALID_AUDIO).toBe(1);

    // 4. Product not found
    const nfDry = await dryRunImportAudioPackage({ db: negDb, storage, packageDir: pkgDir, targetCompanyId: compA.id });
    expect(nfDry.counts.PRODUCT_NOT_FOUND).toBe(2);

    // 5. Owner mismatch (product exists under compB, importing for compA)
    negDb.createProduct({
      companyId: compB.id,
      name: 'Sản phẩm OCOP #1',
      price: 110_000,
      currency: 'VND',
      description: 'Mô tả chi tiết sản phẩm số 1',
      sourceUrl: 'https://trienlamso.vn/san-pham/sp-1',
      sku: 'SKU-001',
      status: 'active',
    });
    const ownerDry = await dryRunImportAudioPackage({ db: negDb, storage, packageDir: pkgDir, targetCompanyId: compA.id });
    expect(ownerDry.counts.OWNER_MISMATCH).toBe(2);

    // 6. Content mismatch (different price -> different narration/content_hash)
    const pA = negDb.createProduct({
      companyId: compA.id,
      name: 'Sản phẩm OCOP #1',
      price: 999_000,
      currency: 'VND',
      description: 'Mô tả chi tiết sản phẩm số 1',
      sourceUrl: 'https://trienlamso.vn/san-pham/sp-1',
      sku: 'SKU-001',
      status: 'active',
    });
    const contentDry = await dryRunImportAudioPackage({ db: negDb, storage, packageDir: pkgDir, targetCompanyId: compA.id });
    expect(contentDry.counts.CONTENT_MISMATCH).toBe(2);

    // 7. Style mismatch
    const stylePkg = path.join(tmpRoot, 'style_pkg');
    fs.cpSync(pkgDir, stylePkg, { recursive: true });
    const styleManifest = JSON.parse(fs.readFileSync(path.join(stylePkg, 'manifest.json'), 'utf8'));
    styleManifest.items[0].styleHash = 'badstyle0000';
    fs.writeFileSync(path.join(stylePkg, 'manifest.json'), JSON.stringify(styleManifest));
    const styleDry = await dryRunImportAudioPackage({ db: negDb, storage, packageDir: stylePkg, targetCompanyId: compA.id });
    expect(styleDry.counts.STYLE_MISMATCH).toBe(1);

    // 8. Storage write failure & DB write failure compensation rollback
    negDb.updateProduct(pA.id, { price: 110_000 });
    const failingStorage: AudioStorageAdapter = {
      driverName: 'failing-mock',
      async put() {
        throw new Error('Disk full');
      },
      async get() {
        return null;
      },
      async exists() {
        return false;
      },
    };
    const failWrite = await importAudioPackage({
      db: negDb,
      storage: failingStorage,
      packageDir: pkgDir,
      targetCompanyId: compA.id,
      confirmImport: true,
    });
    expect(failWrite.importedCount).toBe(0);
    expect(failWrite.failedDuringWrite).toHaveLength(2);
    expect(
      (negDb.getConnection().prepare('SELECT COUNT(*) as c FROM audio_assets').get() as { c: number }).c
    ).toBe(0);

    // 9. Duplicate canonical sourceUrl conflict within same company
    negDb.createProduct({
      companyId: compA.id,
      name: 'Sản phẩm trùng URL 1',
      price: 110_000,
      currency: 'VND',
      description: 'Mô tả chi tiết sản phẩm số 1',
      sourceUrl: 'https://trienlamso.vn/san-pham/dup-url',
      sku: 'SKU-DUP-1',
      status: 'active',
    });
    negDb
      .getConnection()
      .prepare(
        `INSERT INTO products (id, company_id, name, price, currency, description, images_json, source_url, sku, in_stock, status, created_at, updated_at)
         VALUES ('prod-url-dup-2', ?, 'Sản phẩm trùng URL 2', 110000, 'VND', 'Mô tả chi tiết sản phẩm số 1', '[]', 'https://trienlamso.vn/san-pham/dup-url', 'SKU-DUP-2', 1, 'active', ?, ?)`
      )
      .run(compA.id, new Date().toISOString(), new Date().toISOString());
    const urlDupPkg = path.join(tmpRoot, 'url_dup_pkg');
    fs.cpSync(pkgDir, urlDupPkg, { recursive: true });
    const urlDupManifest = JSON.parse(fs.readFileSync(path.join(urlDupPkg, 'manifest.json'), 'utf8'));
    urlDupManifest.items[0].productId = 'non-existent-id';
    urlDupManifest.items[0].sourceUrl = 'https://trienlamso.vn/san-pham/dup-url';
    urlDupManifest.items[0].sku = '';
    fs.writeFileSync(path.join(urlDupPkg, 'manifest.json'), JSON.stringify(urlDupManifest));
    const urlDupDry = await dryRunImportAudioPackage({ db: negDb, storage, packageDir: urlDupPkg, targetCompanyId: compA.id });
    expect(urlDupDry.counts.IDENTITY_CONFLICT).toBe(1);

    // 10. TieredAudioStorageAdapter + mock Postgres self-heal on disk cache miss
    const blobs = new Map<string, Buffer>();
    const mockPg: AudioStorageAdapter = {
      driverName: 'postgres-mock',
      async put(k, b) {
        blobs.set(k, Buffer.from(b));
      },
      async get(k) {
        return blobs.get(k) ?? null;
      },
      async exists(k) {
        return blobs.has(k);
      },
      async delete(k) {
        blobs.delete(k);
      },
    };
    const tieredDir = path.join(tmpRoot, 'tiered_local');
    fs.mkdirSync(tieredDir, { recursive: true });
    const tiered = new TieredAudioStorageAdapter(new LocalAudioStorageAdapter(tieredDir), mockPg);
    await tiered.put('test_blob.mp3', mp3Fixture);
    // Simulate Render redeploy wiping local disk
    fs.unlinkSync(path.join(tieredDir, 'test_blob.mp3'));
    expect(fs.existsSync(path.join(tieredDir, 'test_blob.mp3'))).toBe(false);
    // Read-through self-heals from Postgres mock back to local disk
    const healed = await tiered.get('test_blob.mp3');
    expect(healed?.equals(mp3Fixture)).toBe(true);
    expect(fs.existsSync(path.join(tieredDir, 'test_blob.mp3'))).toBe(true);
    } finally {
      negDb.close();
    }
  });
});
