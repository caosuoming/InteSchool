const PREFIX = "inteschool.resource-cache.v1:";
const INDEX = "inteschool.resource-cache.index.v1";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 24;
const MAX_ENTRY_BYTES = 1024 * 1024;
const MAX_RESOURCE_LIST_BYTES = 2 * 1024 * 1024;
let memoryDirectoryReset: (() => void) | undefined;
/** Shared directory subscribers use the same invalidation boundary as persistent cache. */
export function registerResourceDirectoryReset(reset: () => void): void { memoryDirectoryReset = reset; }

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
const isResourceList = (key: string) => ["examPaper", "lecture", "courseware", "material", "answerSheet", "documents"]
  .some((section) => key.startsWith(`${PREFIX}${section}:`));

function cacheValueForBudget<T>(value: T): T {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  if (Array.isArray(record.items)) return { ...record, items: record.items.slice(0, 20), relatedItems: [] } as T;
  if (Array.isArray(record.lectures) && Array.isArray(record.examPapers)) {
    return { ...record, lectures: record.lectures.slice(0, 20), examPapers: record.examPapers.slice(0, 20),
      coursewares: Array.isArray(record.coursewares) ? record.coursewares.slice(0, 20) : [],
      materials: Array.isArray(record.materials) ? record.materials.slice(0, 20) : [] } as T;
  }
  return value;
}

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
    let serialized = JSON.stringify({ savedAt, value } satisfies CacheEntry<T>);
    const budget = isDirectory(key) || isResourceList(key) ? MAX_RESOURCE_LIST_BYTES : MAX_ENTRY_BYTES;
    if (serialized.length > budget && isResourceList(key)) {
      serialized = JSON.stringify({ savedAt, value: cacheValueForBudget(value) } satisfies CacheEntry<T>);
    }
    if (serialized.length > budget) {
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
      } else if (isDirectory(entry.key) !== isDirectory(key)
        || isResourceList(entry.key) !== isResourceList(key)) {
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
  if (!section || section === "question-directory") memoryDirectoryReset?.();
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
