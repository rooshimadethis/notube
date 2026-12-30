export const MAX_SAVED_ARTICLES = 200;

export const isSafeHttpUrl = (raw) => {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const parseSavedAt = (value, fallbackIso = new Date(0).toISOString()) => {
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    if (!Number.isNaN(ms)) return new Date(ms).toISOString();
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (value && typeof value.toDate === 'function') {
    const date = value.toDate();
    if (date instanceof Date && !Number.isNaN(date.getTime())) {
      return date.toISOString();
    }
  }
  return fallbackIso;
};

const compareBySavedAtDesc = (a, b) => {
  const byDate = Date.parse(b.savedAt) - Date.parse(a.savedAt);
  return byDate !== 0 ? byDate : a.url.localeCompare(b.url);
};

export const normalizeSavedArticle = (data, { defaultSavedAt } = {}) => {
  if (!data || typeof data.url !== 'string') return null;
  const url = data.url.trim();
  if (!isSafeHttpUrl(url)) return null;

  let fallbackSource = 'Saved';
  try {
    fallbackSource = new URL(url).hostname.replace(/^www\./, '') || 'Saved';
  } catch {
    // Keep default fallback
  }

  const title = typeof data.title === 'string' && data.title.trim()
    ? data.title.trim()
    : url;
  const description = typeof data.description === 'string'
    ? data.description.trim().slice(0, 280)
    : '';
  const source = typeof data.source === 'string' && data.source.trim()
    ? data.source.trim()
    : fallbackSource;
  const rawImage = typeof data.imageUrl === 'string' ? data.imageUrl.trim() : '';
  const imageUrl = rawImage && isSafeHttpUrl(rawImage) ? rawImage : null;

  return {
    url,
    title,
    description,
    source,
    imageUrl,
    savedAt: parseSavedAt(data.savedAt, defaultSavedAt),
    read: Boolean(data.read),
  };
};

export const parseSavedArticles = (raw) => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const items = [];
  for (const entry of raw) {
    const parsed = normalizeSavedArticle(entry);
    if (parsed && !seen.has(parsed.url)) {
      seen.add(parsed.url);
      items.push(parsed);
    }
  }
  items.sort(compareBySavedAtDesc);
  return items;
};

export const capSavedArticles = (list) => {
  const unread = [];
  const read = [];
  for (const item of list) {
    if (item.read) {
      read.push(item);
    } else {
      unread.push(item);
    }
  }
  // Only read articles may be pruned; keep the newest read entries that fit.
  read.sort(compareBySavedAtDesc);
  const remainingSlots = Math.max(0, MAX_SAVED_ARTICLES - unread.length);
  const trimmed = [...unread, ...read.slice(0, remainingSlots)];
  trimmed.sort(compareBySavedAtDesc);
  return trimmed;
};

export const formatSavedDate = (isoString, nowMs = Date.now()) => {
  if (typeof isoString !== 'string' || !isoString) return '';
  const ms = Date.parse(isoString);
  if (Number.isNaN(ms) || ms <= 0) return '';

  const diffMs = nowMs - ms;
  if (diffMs < 60_000) return 'Just now';

  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMs / 3_600_000);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffMs / 86_400_000);
  if (diffDays < 7) return `${diffDays}d ago`;

  const date = new Date(ms);
  const now = new Date(nowMs);
  const sameYear = date.getUTCFullYear() === now.getUTCFullYear();
  return new Intl.DateTimeFormat(
    undefined,
    sameYear
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' }
  ).format(date);
};
