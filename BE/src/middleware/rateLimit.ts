import type { Request, Response, NextFunction } from 'express';

export interface SlidingWindowRateLimiter {
  check(key: string): boolean;
  middleware(errorMessage?: string): (req: Request, res: Response, next: NextFunction) => void;
  clear(): void;
}

export function createSlidingWindowRateLimiter(options: {
  maxRequests: number;
  windowMs: number;
  maxBuckets?: number;
  keyFn?: (req: Request) => string;
}): SlidingWindowRateLimiter {
  const { maxRequests, windowMs, maxBuckets = 2000, keyFn } = options;
  const buckets = new Map<string, number[]>();

  const check = (key: string): boolean => {
    const now = Date.now();
    if (buckets.size > maxBuckets) {
      for (const [k, list] of buckets.entries()) {
        const fresh = list.filter((ts) => now - ts < windowMs);
        if (fresh.length === 0) buckets.delete(k);
        else buckets.set(k, fresh);
      }
    }
    const recent = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      buckets.set(key, recent);
      return false;
    }
    recent.push(now);
    buckets.set(key, recent);
    return true;
  };

  const middleware =
    (errorMessage = 'Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ít phút.') =>
    (req: Request, res: Response, next: NextFunction): void => {
      if (process.env.VITEST && process.env.VITEST_ENFORCE_RATE_LIMIT !== 'true') {
        next();
        return;
      }
      const key = keyFn ? keyFn(req) : req.ip || req.socket.remoteAddress || 'anon';
      if (!check(key)) {
        res.status(429).json({ error: errorMessage });
        return;
      }
      next();
    };

  return {
    check,
    middleware,
    clear: () => buckets.clear(),
  };
}
