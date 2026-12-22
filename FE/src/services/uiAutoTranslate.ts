import { useEffect, useState } from 'react';
import { buildApiUrl } from '../config/apiConfig';
import type { UiLocale } from './uiLocaleManager';

const STORAGE_KEY = 'grand-expo.translations.v2';

const memCache = new Map<string, string>();
let loadedFromStorage = false;
const inflightByLocale = new Map<UiLocale, Set<string>>();
const timerByLocale = new Map<UiLocale, number>();
const listeners = new Set<() => void>();

function ensureLoaded() {
  if (loadedFromStorage || typeof window === 'undefined') return;
  loadedFromStorage = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string') memCache.set(k, v);
    }
  } catch {
    // ignore storage errors
  }
}

function persistCache() {
  if (typeof window === 'undefined') return;
  try {
    const obj: Record<string, string> = {};
    let count = 0;
    for (const [k, v] of memCache.entries()) {
      obj[k] = v;
      if (++count >= 600) break;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // ignore storage quota
  }
}

function queueTranslation(locale: UiLocale, text: string) {
  if (locale === 'vi') return;
  const clean = text.trim();
  if (!clean) return;
  const key = `${locale}::${clean}`;
  if (memCache.has(key)) return;

  let set = inflightByLocale.get(locale);
  if (!set) {
    set = new Set<string>();
    inflightByLocale.set(locale, set);
  }
  set.add(clean);

  if (timerByLocale.has(locale)) return;
  const t = window.setTimeout(() => {
    timerByLocale.delete(locale);
    const batch = Array.from(inflightByLocale.get(locale) || []).slice(0, 40);
    inflightByLocale.set(locale, new Set<string>());
    if (batch.length === 0) return;

    void fetch(buildApiUrl('/api/v28/translate'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: locale, texts: batch }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { translations?: Record<string, string> } | null) => {
        if (!data?.translations) return;
        let changed = false;
        for (const [orig, translated] of Object.entries(data.translations)) {
          if (translated && translated !== orig) {
            memCache.set(`${locale}::${orig}`, translated);
            changed = true;
          }
        }
        if (changed) {
          persistCache();
          listeners.forEach((fn) => fn());
        }
      })
      .catch(() => {
        // graceful fallback to Vietnamese text
      });
  }, 80);
  timerByLocale.set(locale, t);
}

/**
 * Returns translated dynamic text (product name, description, booth/company name) for EN / ZH.
 * Free & cached permanently in memory + localStorage; returns original Vietnamese instantaneously on VI.
 */
export function useTranslatedText(text: string | null | undefined, locale: UiLocale): string {
  ensureLoaded();
  const clean = (text || '').trim();
  const [, setTick] = useState(0);

  useEffect(() => {
    if (locale === 'vi' || !clean) return;
    const key = `${locale}::${clean}`;
    if (memCache.has(key)) return;
    const listener = () => setTick((n) => n + 1);
    listeners.add(listener);
    queueTranslation(locale, clean);
    return () => {
      listeners.delete(listener);
    };
  }, [clean, locale]);

  if (!clean || locale === 'vi') return clean;
  return memCache.get(`${locale}::${clean}`) || clean;
}
