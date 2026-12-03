import fs from 'node:fs';
import path from 'node:path';

export interface OriginRateLimiterOptions {
  maxRequestsPerWindow?: number;
  windowMs?: number;
  maxConcurrency?: number;
  minSpacingMs?: number;
  robotsTtlMs?: number;
  sitemapTtlMs?: number;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  stateFilePath?: string | null;
}

export type OriginBlockCode = 'HTTP_429' | 'CAPTCHA_BLOCKED' | 'HTTP_403';

export interface OriginBlockState {
  blocked: boolean;
  code: OriginBlockCode | null;
  reason: string | null;
  retryAfterSec: number | null;
  blockedAtMs: number | null;
  blockedUntilMs: number | null;
}

interface InternalOriginState {
  timestamps: number[];
  inFlight: number;
  lastStartAtMs: number;
  queue: Promise<void>;
  block: OriginBlockState;
}

export class OriginRateLimitError extends Error {
  public readonly code: OriginBlockCode;
  public readonly statusCode: number;
  public readonly retryAfterSec: number | null;

  constructor(message: string, code: OriginBlockCode, retryAfterSec: number | null = null) {
    super(message);
    this.name = 'OriginRateLimitError';
    this.code = code;
    this.statusCode = code === 'HTTP_429' ? 429 : 403;
    this.retryAfterSec = retryAfterSec;
  }
}

export function parseRetryAfterSec(raw: string | null | undefined, nowMs = Date.now()): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed, 10);
    return Number.isFinite(secs) && secs >= 0 ? Math.min(secs, 86_400) : null;
  }
  const parsedDateMs = Date.parse(trimmed);
  if (Number.isFinite(parsedDateMs)) {
    const diffSec = Math.ceil((parsedDateMs - nowMs) / 1000);
    return Math.max(0, Math.min(diffSec, 86_400));
  }
  return null;
}

async function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export class OriginRateLimiter {
  public readonly maxRequestsPerWindow: number;
  public readonly windowMs: number;
  public readonly maxConcurrency: number;
  public readonly minSpacingMs: number;
  public readonly robotsTtlMs: number;
  public readonly sitemapTtlMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly stateFilePath: string | null;

  private readonly origins = new Map<string, InternalOriginState>();
  private readonly robotsCache = new Map<string, { text: string; disallowAll: boolean; fetchedAtMs: number }>();
  private readonly sitemapCache = new Map<string, { text: string; fetchedAtMs: number }>();

  constructor(options: OriginRateLimiterOptions = {}) {
    this.maxRequestsPerWindow = Math.max(1, options.maxRequestsPerWindow ?? 40);
    this.windowMs = Math.max(1_000, options.windowMs ?? 60_000);
    this.maxConcurrency = Math.max(1, options.maxConcurrency ?? 2);
    this.minSpacingMs = Math.max(0, options.minSpacingMs ?? 1_600);
    this.robotsTtlMs = Math.max(1_000, options.robotsTtlMs ?? 15 * 60_000);
    this.sitemapTtlMs = Math.max(1_000, options.sitemapTtlMs ?? 15 * 60_000);
    this.now = options.now ?? (() => Date.now());
    this.sleep = options.sleep ?? defaultSleep;
    this.stateFilePath = options.stateFilePath ?? null;
    this.loadPersistedBlocks();
  }

  private getOrCreate(origin: string): InternalOriginState {
    let st = this.origins.get(origin);
    if (!st) {
      st = {
        timestamps: [],
        inFlight: 0,
        lastStartAtMs: 0,
        queue: Promise.resolve(),
        block: {
          blocked: false,
          code: null,
          reason: null,
          retryAfterSec: null,
          blockedAtMs: null,
          blockedUntilMs: null,
        },
      };
      this.origins.set(origin, st);
    }
    return st;
  }

  private loadPersistedBlocks(): void {
    if (!this.stateFilePath) return;
    try {
      if (!fs.existsSync(this.stateFilePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.stateFilePath, 'utf8')) as Record<string, OriginBlockState>;
      for (const [origin, block] of Object.entries(raw || {})) {
        if (block && block.blocked && block.code) {
          const st = this.getOrCreate(origin);
          st.block = { ...block };
        }
      }
    } catch {
      // Ignore corrupt state file
    }
  }

  private persistBlocks(): void {
    if (!this.stateFilePath) return;
    try {
      const out: Record<string, OriginBlockState> = {};
      for (const [origin, st] of this.origins.entries()) {
        if (st.block.blocked) {
          out[origin] = st.block;
        }
      }
      fs.mkdirSync(path.dirname(this.stateFilePath), { recursive: true });
      fs.writeFileSync(this.stateFilePath, JSON.stringify(out, null, 2));
    } catch {
      // Non-fatal persistence failure
    }
  }

  private checkActiveBlock(st: InternalOriginState): void {
    if (!st.block.blocked || !st.block.code) return;
    const currentMs = this.now();
    // Auto-expire only if Retry-After was explicitly provided and has elapsed
    if (st.block.blockedUntilMs !== null && currentMs >= st.block.blockedUntilMs) {
      st.block = {
        blocked: false,
        code: null,
        reason: null,
        retryAfterSec: null,
        blockedAtMs: null,
        blockedUntilMs: null,
      };
      this.persistBlocks();
      return;
    }
    const remainingSec =
      st.block.blockedUntilMs !== null ? Math.max(1, Math.ceil((st.block.blockedUntilMs - currentMs) / 1000)) : null;
    throw new OriginRateLimitError(
      st.block.reason || `Origin đang bị giới hạn truy cập (${st.block.code}).`,
      st.block.code,
      remainingSec ?? st.block.retryAfterSec
    );
  }

  public markBlocked(
    origin: string,
    code: OriginBlockCode,
    reason: string,
    retryAfterSec: number | null = null
  ): void {
    const st = this.getOrCreate(origin);
    const nowMs = this.now();
    // If Retry-After is missing on 429 or WAF challenge, do NOT guess an expiry window (null = persistent until explicit clear)
    const blockedUntilMs =
      code === 'HTTP_429' && typeof retryAfterSec === 'number' && retryAfterSec >= 0
        ? nowMs + retryAfterSec * 1000
        : null;
    st.block = {
      blocked: true,
      code,
      reason,
      retryAfterSec: retryAfterSec ?? null,
      blockedAtMs: nowMs,
      blockedUntilMs,
    };
    this.persistBlocks();
  }

  public clearOriginBlock(origin: string): void {
    const st = this.origins.get(origin);
    if (st) {
      st.block = {
        blocked: false,
        code: null,
        reason: null,
        retryAfterSec: null,
        blockedAtMs: null,
        blockedUntilMs: null,
      };
    }
    this.persistBlocks();
  }

  public getOriginStatus(origin: string): OriginBlockState & { inFlight: number; requestsInWindow: number } {
    const st = this.getOrCreate(origin);
    const cutoff = this.now() - this.windowMs;
    st.timestamps = st.timestamps.filter((t) => t > cutoff);
    return {
      ...st.block,
      inFlight: st.inFlight,
      requestsInWindow: st.timestamps.length,
    };
  }

  public getRecentTimestamps(origin: string): number[] {
    const st = this.getOrCreate(origin);
    return [...st.timestamps];
  }

  public async acquire(origin: string, signal?: AbortSignal): Promise<() => void> {
    const st = this.getOrCreate(origin);
    this.checkActiveBlock(st);

    let releaseQueue!: () => void;
    const prev = st.queue;
    st.queue = new Promise<void>((r) => {
      releaseQueue = r;
    });

    await prev;
    try {
      while (true) {
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        this.checkActiveBlock(st);

        const nowMs = this.now();
        const cutoff = nowMs - this.windowMs;
        st.timestamps = st.timestamps.filter((t) => t > cutoff);

        const concurrencyOk = st.inFlight < this.maxConcurrency;
        const windowOk = st.timestamps.length < this.maxRequestsPerWindow;
        const spacingWaitMs =
          st.lastStartAtMs > 0 && this.minSpacingMs > 0
            ? Math.max(0, st.lastStartAtMs + this.minSpacingMs - nowMs)
            : 0;

        if (concurrencyOk && windowOk && spacingWaitMs === 0) {
          st.timestamps.push(nowMs);
          st.lastStartAtMs = nowMs;
          st.inFlight++;
          let released = false;
          return () => {
            if (!released) {
              released = true;
              st.inFlight = Math.max(0, st.inFlight - 1);
            }
          };
        }

        let waitMs = spacingWaitMs;
        if (!windowOk && st.timestamps.length > 0) {
          waitMs = Math.max(waitMs, st.timestamps[0] + this.windowMs - nowMs + 5);
        }
        if (!concurrencyOk) {
          waitMs = Math.max(waitMs, 25);
        }
        await this.sleep(Math.max(10, waitMs), signal);
      }
    } finally {
      releaseQueue();
    }
  }

  public getCachedRobots(origin: string): { text: string; disallowAll: boolean } | null {
    const entry = this.robotsCache.get(origin);
    if (!entry) return null;
    if (this.now() - entry.fetchedAtMs > this.robotsTtlMs) {
      this.robotsCache.delete(origin);
      return null;
    }
    return { text: entry.text, disallowAll: entry.disallowAll };
  }

  public setCachedRobots(origin: string, text: string): { text: string; disallowAll: boolean } {
    const disallowAll = parseRobotsDisallowAll(text);
    this.robotsCache.set(origin, { text, disallowAll, fetchedAtMs: this.now() });
    return { text, disallowAll };
  }

  public getCachedSitemap(url: string): string | null {
    const entry = this.sitemapCache.get(url);
    if (!entry) return null;
    if (this.now() - entry.fetchedAtMs > this.sitemapTtlMs) {
      this.sitemapCache.delete(url);
      return null;
    }
    return entry.text;
  }

  public setCachedSitemap(url: string, text: string): void {
    if (!text || text.includes('__mbws_challenge')) return;
    this.sitemapCache.set(url, { text, fetchedAtMs: this.now() });
  }

  public resetForTests(): void {
    this.origins.clear();
    this.robotsCache.clear();
    this.sitemapCache.clear();
  }
}

export function parseRobotsDisallowAll(robotsText: string): boolean {
  let inWildcard = false;
  let hasDisallowAll = false;
  let hasAllowAll = false;
  for (const rawLine of robotsText.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const uaMatch = /^user-agent:\s*(.+)$/i.exec(line);
    if (uaMatch) {
      inWildcard = uaMatch[1].trim() === '*';
      continue;
    }
    if (!inWildcard) continue;
    if (/^disallow:\s*\/\s*$/i.test(line)) hasDisallowAll = true;
    if (/^allow:\s*\/\s*$/i.test(line)) hasAllowAll = true;
  }
  return hasDisallowAll && !hasAllowAll;
}

const defaultStatePath = process.env.VITEST
  ? null
  : path.resolve(process.cwd(), 'BE', 'data', '.crawler_origin_state.json');

export const globalOriginRateLimiter = new OriginRateLimiter({
  maxRequestsPerWindow: 40,
  windowMs: 60_000,
  maxConcurrency: 2,
  minSpacingMs: process.env.VITEST ? 0 : 1_600,
  stateFilePath: defaultStatePath,
});
