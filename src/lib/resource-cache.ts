const PREFIX = "inteschool.resource-cache.v1:";
const INDEX = "inteschool.resource-cache.index.v1";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 24;
const MAX_ENTRY_BYTES = 1024 * 1024;

interface CacheEntry<T> {
  savedAt: number;
  value: T;
}
interface IndexEntry {
  key: string;
  size: number;
  savedAt: number;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

const isDirectory = (key: string) => key.startsWith(PREFIX + "question-directory:");

function loadIndex(store: Storage): IndexEntry[] {
  try {
    const raw = store.getItem(INDEX);
    if (raw) {
      const entries: unknown = JSON.parse(raw);
      if (Array.isArray(entries) && entries.every((entry) => entry && typeof entry.key === "string" &&
        entry.key.startsWith(PREFIX) && Number.isFinite(entry.size) && Number.isFinite(entry.savedAt))) return entries;
    }
  } catch { /* Rebuild a missing or corrupt index. */ }
  const entries: IndexEntry[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    const raw = store.getItem(key) || "";
    try {
      const { savedAt } = JSON.parse(raw);
      if (Number.isFinite(savedAt)) entries.push({ key, size: raw.length, savedAt });
    } catch { /* Ignore corrupt entries. */ }
  }
  return entries;
}

function removeEntry(store: Storage, key: string): void {
  store.removeItem(key);
  store.setItem(INDEX, JSON.stringify(loadIndex(store).filter((entry) => entry.key !== key)));
}

export function resourceCacheKey(
  section: string,
  scope: { teacherId: string; schoolId?: string; subject?: string },
  query: unknown,
): string {
  return `${PREFIX}${section}:${JSON.stringify([scope.teacherId, scope.schoolId, scope.subject, query])}`;
}

export function readResourceCache<T>(key: string, maxAgeMs = MAX_AGE_MS): T | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry<T>;
    if (!entry || typeof entry.savedAt !== "number" || !Number.isFinite(entry.savedAt)
      || entry.savedAt > Date.now() || Date.now() - entry.savedAt > Math.min(maxAgeMs, MAX_AGE_MS)
      || entry.value == null) {
      removeEntry(store, key);
      return null;
    }
    return entry.value;
  } catch {
    try { removeEntry(store, key); } catch { /* Storage unavailable */ }
    return null;
  }
}

/** Returns false when the value cannot be persisted (including quota limits). */
export function writeResourceCache<T>(key: string, value: T): boolean {
  const store = storage();
  if (!store) return false;
  try {
    const savedAt = Date.now();
    const serialized = JSON.stringify({ savedAt, value } satisfies CacheEntry<T>);
    const budget = isDirectory(key) ? 2 * 1024 * 1024 : MAX_ENTRY_BYTES;
    if (serialized.length > (isDirectory(key) ? budget : MAX_ENTRY_BYTES)) {
      removeEntry(store, key);
      return false;
    }
    const entries = loadIndex(store).filter((entry) => entry.key !== key);
    const kept: IndexEntry[] = [];
    let total = serialized.length;
    let count = 1;
    for (const entry of entries.sort((a, b) => b.savedAt - a.savedAt)) {
      if (savedAt - entry.savedAt > MAX_AGE_MS) {
        store.removeItem(entry.key);
      } else if (isDirectory(entry.key) !== isDirectory(key)) {
        kept.push(entry);
      } else if (count >= MAX_ENTRIES || total + entry.size > budget) {
        store.removeItem(entry.key);
      } else {
        total += entry.size;
        count++;
        kept.push(entry);
      }
    }
    store.setItem(key, serialized);
    store.setItem(INDEX, JSON.stringify([...kept, { key, size: serialized.length, savedAt }]));
    return true;
  } catch {
    return false;
  }
}

export function clearResourceCache(section?: string): void {
  const store = storage();
  if (!store) return;
  try {
    const prefix = section ? `${PREFIX}${section}:` : PREFIX;
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key?.startsWith(prefix)) keys.push(key);
    }
    keys.forEach((key) => store.removeItem(key));
    store.removeItem(INDEX);
  } catch {
    // Storage may be disabled by browser policy.
  }
}
