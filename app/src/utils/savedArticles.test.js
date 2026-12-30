import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SAVED_ARTICLES,
  isSafeHttpUrl,
  normalizeSavedArticle,
  parseSavedArticles,
  capSavedArticles,
  formatSavedDate,
} from './savedArticles.js';

test('isSafeHttpUrl accepts http/https and rejects unsafe or malformed URLs', () => {
  assert.equal(isSafeHttpUrl('https://example.com/post'), true);
  assert.equal(isSafeHttpUrl('http://example.com/post?a=1'), true);
  assert.equal(isSafeHttpUrl('  https://example.com  '), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('ftp://example.com/file'), false);
  assert.equal(isSafeHttpUrl('not a url'), false);
  assert.equal(isSafeHttpUrl(''), false);
  assert.equal(isSafeHttpUrl(null), false);
});

test('normalizeSavedArticle trims fields, drops unsafe imageUrl, and handles savedAt defaults', () => {
  const epoch = new Date(0).toISOString();
  const normalized = normalizeSavedArticle({
    url: '  https://www.example.com/article  ',
    title: '  Great Read  ',
    description: `  ${'a'.repeat(300)}  `,
    source: '   ',
    imageUrl: 'javascript:alert(1)',
    read: 1,
  });

  assert.deepEqual(normalized, {
    url: 'https://www.example.com/article',
    title: 'Great Read',
    description: 'a'.repeat(280),
    source: 'example.com',
    imageUrl: null,
    savedAt: epoch,
    read: true,
  });

  const explicitDefault = '2026-05-01T12:00:00.000Z';
  const withDefault = normalizeSavedArticle(
    { url: 'https://example.com/new', imageUrl: 'https://example.com/img.png' },
    { defaultSavedAt: explicitDefault }
  );
  assert.equal(withDefault.savedAt, explicitDefault);
  assert.equal(withDefault.title, 'https://example.com/new');
  assert.equal(withDefault.imageUrl, 'https://example.com/img.png');
  assert.equal(withDefault.read, false);

  assert.equal(normalizeSavedArticle({ url: 'javascript:void(0)', title: 'Bad' }), null);
  assert.equal(normalizeSavedArticle({ title: 'Missing URL' }), null);
});

test('parseSavedArticles deduplicates, filters invalid entries, and sorts newest first with url tie-break', () => {
  const raw = [
    { url: 'https://b.example.com', title: 'B', savedAt: '2026-05-02T10:00:00.000Z' },
    { url: 'javascript:bad', title: 'Bad', savedAt: '2026-05-05T10:00:00.000Z' },
    { url: 'https://a.example.com', title: 'A', savedAt: '2026-05-02T10:00:00.000Z' },
    { url: 'https://b.example.com', title: 'B duplicate', savedAt: '2026-05-09T10:00:00.000Z' },
    { url: 'https://c.example.com', title: 'C', savedAt: '2026-05-03T10:00:00.000Z' },
    { url: 'https://corrupt.example.com', title: 'Corrupt date', savedAt: 'not-a-date' },
  ];

  const parsed = parseSavedArticles(raw);
  assert.deepEqual(
    parsed.map((item) => [item.url, item.title]),
    [
      ['https://c.example.com', 'C'],
      ['https://a.example.com', 'A'],
      ['https://b.example.com', 'B'],
      ['https://corrupt.example.com', 'Corrupt date'],
    ]
  );
  assert.deepEqual(parseSavedArticles(null), []);
});

test('capSavedArticles preserves all unread items beyond cap and trims oldest read items', () => {
  const unreadMany = Array.from({ length: MAX_SAVED_ARTICLES + 5 }, (_, i) => ({
    url: `https://unread.example.com/${i}`,
    title: `Unread ${i}`,
    description: '',
    source: 'unread.example.com',
    imageUrl: null,
    savedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
    read: false,
  }));
  const readExtra = [
    {
      url: 'https://read.example.com/1',
      title: 'Read 1',
      description: '',
      source: 'read.example.com',
      imageUrl: null,
      savedAt: new Date(Date.UTC(2026, 1, 1)).toISOString(),
      read: true,
    },
  ];
  const cappedOverflow = capSavedArticles([...unreadMany, ...readExtra]);
  assert.equal(cappedOverflow.length, MAX_SAVED_ARTICLES + 5);
  assert.equal(cappedOverflow.every((item) => !item.read), true);

  const unreadFew = Array.from({ length: 198 }, (_, i) => ({
    url: `https://u.example.com/${i}`,
    title: `U ${i}`,
    description: '',
    source: 'u.example.com',
    imageUrl: null,
    savedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
    read: false,
  }));
  const readItems = [1, 2, 3, 4].map((day) => ({
    url: `https://r.example.com/${day}`,
    title: `R ${day}`,
    description: '',
    source: 'r.example.com',
    imageUrl: null,
    savedAt: new Date(Date.UTC(2026, 2, day)).toISOString(),
    read: true,
  }));
  const cappedMixed = capSavedArticles([...readItems, ...unreadFew]);
  assert.equal(cappedMixed.length, MAX_SAVED_ARTICLES);
  assert.deepEqual(
    cappedMixed.filter((item) => item.read).map((item) => item.url),
    ['https://r.example.com/4', 'https://r.example.com/3']
  );
});

test('formatSavedDate formats relative times, older dates, and empty/invalid inputs', () => {
  const now = Date.UTC(2026, 11, 30, 12, 0, 0);
  assert.equal(formatSavedDate(new Date(now - 20_000).toISOString(), now), 'Just now');
  assert.equal(formatSavedDate(new Date(now - 12 * 60_000).toISOString(), now), '12m ago');
  assert.equal(formatSavedDate(new Date(now - 3 * 3_600_000).toISOString(), now), '3h ago');
  assert.equal(formatSavedDate(new Date(now - 2 * 86_400_000).toISOString(), now), '2d ago');

  const earlierSameYear = formatSavedDate(new Date(Date.UTC(2026, 5, 15, 12, 0, 0)).toISOString(), now);
  assert.match(earlierSameYear, /Jun/);
  assert.match(earlierSameYear, /15/);

  const priorYear = formatSavedDate(new Date(Date.UTC(2025, 5, 15, 12, 0, 0)).toISOString(), now);
  assert.match(priorYear, /2025/);

  assert.equal(formatSavedDate(new Date(0).toISOString(), now), '');
  assert.equal(formatSavedDate('invalid-date', now), '');
  assert.equal(formatSavedDate('', now), '');
});
