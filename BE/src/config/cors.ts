export type CorsOriginConfig =
  | string
  | string[]
  | ((origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => void);

export function buildCorsOriginChecker(rawCors: string = '*'): CorsOriginConfig {
  const trimmed = rawCors.trim();
  const isProd = process.env.NODE_ENV === 'production';

  if (!trimmed || trimmed === '*') {
    if (!isProd) {
      return '*';
    }
    // Fail closed in production when CORS_ORIGIN is not explicitly configured: allow only HTTPS mbws.vn origins
    return (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalized = origin.replace(/\/+$/, '');
      const isAllowed = /^https:\/\/([a-z0-9-]+\.)*mbws\.vn$/i.test(normalized);
      callback(null, isAllowed);
    };
  }

  const allowedList = trimmed
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    if (!origin) {
      callback(null, true);
      return;
    }
    const normalized = origin.replace(/\/+$/, '');
    const prodNow = process.env.NODE_ENV === 'production';
    const hasExplicitAllowlist = allowedList.length > 0 && !allowedList.includes('*');
    const mbwsPattern = prodNow
      ? /^https:\/\/([a-z0-9-]+\.)*mbws\.vn$/i
      : /^https?:\/\/([a-z0-9-]+\.)*mbws\.vn$/i;
    // V28-AUDIT-035B: Enforce strict CORS allowlist in production; no wildcard *.vercel.app bypass
    const isAllowed =
      allowedList.includes('*') ||
      allowedList.includes(normalized) ||
      (!prodNow && !hasExplicitAllowlist && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized)) ||
      mbwsPattern.test(normalized);

    callback(null, isAllowed);
  };
}
