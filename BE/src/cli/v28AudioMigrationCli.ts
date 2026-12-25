import path from 'node:path';
import dotenv from 'dotenv';
import { V28CatalogDatabase } from '../database/v28Database.js';
import { createAudioStorageAdapterFromEnv, LocalAudioStorageAdapter } from '../services/v28/audioCacheService.js';
import {
  dryRunImportAudioPackage,
  exportGeminiDualVoicePackage,
  importAudioPackage,
} from '../services/v28/audio/audioMigrationService.js';

function getArg(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

async function main() {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
  const args = process.argv.slice(2);
  const cmd = args[0];

  const dbPath = path.resolve(getArg(args, '--db') || 'BE/data/expo_v28_dev.db');
  const audioDir = getArg(args, '--audio-dir');
  const db = new V28CatalogDatabase(dbPath);
  const storage = audioDir ? new LocalAudioStorageAdapter(path.resolve(audioDir)) : createAudioStorageAdapterFromEnv();

  try {
    if (cmd === 'export') {
      const outDir = getArg(args, '--out');
      if (!outDir) throw new Error('Thiếu --out <packageDir>');
      const res = await exportGeminiDualVoicePackage({ db, storage, outputDir: outDir });
      console.log(JSON.stringify({
        command: 'export',
        packageDir: res.packageDir,
        manifestPath: res.manifestPath,
        exportedCount: res.exportedCount,
        skippedCount: res.skippedCount,
      }, null, 2));
      return;
    }

    if (cmd === 'dry-run') {
      const pkgDir = getArg(args, '--package');
      if (!pkgDir) throw new Error('Thiếu --package <packageDir>');
      const companyId = getArg(args, '--company');
      const res = await dryRunImportAudioPackage({ db, storage, packageDir: pkgDir, targetCompanyId: companyId });
      console.log(JSON.stringify({ command: 'dry-run', ...res }, null, 2));
      return;
    }

    if (cmd === 'import') {
      const pkgDir = getArg(args, '--package');
      if (!pkgDir) throw new Error('Thiếu --package <packageDir>');
      const companyId = getArg(args, '--company');
      const confirmImport = args.includes('--confirm');
      const res = await importAudioPackage({
        db,
        storage,
        packageDir: pkgDir,
        targetCompanyId: companyId,
        confirmImport,
      });
      console.log(JSON.stringify({ command: 'import', ...res }, null, 2));
      return;
    }

    throw new Error('Cách dùng: tsx BE/src/cli/v28AudioMigrationCli.ts <export|dry-run|import> [options]');
  } finally {
    db.close();
  }
}

void main().catch((err) => {
  console.error('[v28AudioMigrationCli] ERROR:', (err as Error).message);
  process.exit(1);
});
