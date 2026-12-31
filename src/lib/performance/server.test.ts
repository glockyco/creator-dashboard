import { describe, expect, it, vi } from 'vitest';
import { d1Fixture } from '#lib/server/db/test-d1.js';
import { loadFinalCount, loadPerformance, loadPerformanceAsset } from '#lib/server/performance.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = 21 * DAY_MS;

const rows = [
  { selector_id: 'asset:steam-guide-afallon', ts: 7 * DAY_MS, value: 100 },
  { selector_id: 'asset:steam-guide-afallon', ts: 14 * DAY_MS, value: 120 },
  { selector_id: 'asset:steam-guide-afallon', ts: 20 * DAY_MS, value: 145 },
  { selector_id: 'asset:steam-guide-afallon', ts: NOW, value: 150 },
  { selector_id: 'asset:steam-guide-afallon:favorites', ts: 14 * DAY_MS, value: 30 },
  { selector_id: 'asset:steam-guide-afallon:favorites', ts: 20 * DAY_MS, value: 40 },
  { selector_id: 'asset:steam-guide-afallon:favorites', ts: NOW, value: 44 },
  { selector_id: 'asset:steam-guide-afallon:approval', ts: 14 * DAY_MS, value: 0.9 },
  { selector_id: 'asset:steam-guide-afallon:approval', ts: 20 * DAY_MS, value: 0.84 },
  { selector_id: 'asset:steam-guide-afallon:approval', ts: NOW, value: 0.82 },
  { selector_id: 'asset:steam-guide-afallon:votes', ts: 14 * DAY_MS, value: 8 },
  { selector_id: 'asset:steam-guide-afallon:votes', ts: 20 * DAY_MS, value: 10 },
  { selector_id: 'asset:steam-guide-afallon:votes', ts: NOW, value: 12 },
  { selector_id: 'asset:steam-guide-afallon:awards', ts: 14 * DAY_MS, value: 3 },
  { selector_id: 'asset:steam-guide-afallon:awards', ts: 20 * DAY_MS, value: 6 },
  { selector_id: 'asset:steam-guide-afallon:awards', ts: NOW, value: 7 },
  { selector_id: 'asset:thunderstore-adventure-guide', ts: 7 * DAY_MS, value: 1_000 },
  { selector_id: 'asset:thunderstore-adventure-guide', ts: 14 * DAY_MS, value: 1_100 },
  { selector_id: 'asset:thunderstore-adventure-guide', ts: 20 * DAY_MS, value: 1_190 },
  { selector_id: 'asset:thunderstore-adventure-guide', ts: NOW, value: 1_200 },
  { selector_id: 'review:steam-reviews-erenshor:positive', ts: 7 * DAY_MS, value: 100 },
  { selector_id: 'review:steam-reviews-erenshor:positive', ts: 14 * DAY_MS, value: 120 },
  { selector_id: 'review:steam-reviews-erenshor:positive', ts: 20 * DAY_MS, value: 145 },
  { selector_id: 'review:steam-reviews-erenshor:positive', ts: NOW, value: 150 },
  { selector_id: 'review:steam-reviews-erenshor:negative', ts: 7 * DAY_MS, value: 30 },
  { selector_id: 'review:steam-reviews-erenshor:negative', ts: 14 * DAY_MS, value: 35 },
  { selector_id: 'review:steam-reviews-erenshor:negative', ts: 20 * DAY_MS, value: 39 },
  { selector_id: 'review:steam-reviews-erenshor:negative', ts: NOW, value: 40 },
  { selector_id: 'review:steam-reviews-ak:positive', ts: 7 * DAY_MS, value: 10 },
  { selector_id: 'review:steam-reviews-ak:positive', ts: 13 * DAY_MS, value: 12 },
  { selector_id: 'review:steam-reviews-ak:positive', ts: NOW, value: 20 },
  { selector_id: 'review:steam-reviews-afallon:positive', ts: 7 * DAY_MS, value: 50 },
  { selector_id: 'review:steam-reviews-afallon:positive', ts: 14 * DAY_MS, value: 60 },
  { selector_id: 'review:steam-reviews-afallon:positive', ts: 20 * DAY_MS, value: 70 },
  { selector_id: 'review:steam-reviews-afallon:negative', ts: 7 * DAY_MS, value: 10 },
  { selector_id: 'review:steam-reviews-afallon:negative', ts: 14 * DAY_MS, value: 20 },
  { selector_id: 'review:steam-reviews-afallon:negative', ts: 16 * DAY_MS, value: 25 },
  { selector_id: 'review:steam-reviews-afallon:negative', ts: 17 * DAY_MS, value: 2 },
  { selector_id: 'review:steam-reviews-afallon:negative', ts: 20 * DAY_MS, value: 4 },
  { selector_id: 'review:steam-reviews-afallon:negative', ts: NOW, value: 5 }
];

function performanceDb(resultRows = rows) {
  const bind = vi.fn((...bindings: unknown[]) => {
    if (bindings.length > 100) throw new Error('D1: too many SQL variables');
    const selected = new Set(
      bindings.filter(
        (value): value is string =>
          typeof value === 'string' && (value.startsWith('asset:') || value.startsWith('review:'))
      )
    );
    return { all: async () => ({ results: resultRows.filter((row) => selected.has(row.selector_id)) }) };
  });
  const prepare = vi.fn(() => ({ bind }));
  return { db: { prepare } as unknown as D1Database, prepare, bind };
}

describe('loadPerformance', () => {
  it('summarizes guide engagement, platform mods, and review sentiment', async () => {
    const { db } = performanceDb();

    const result = await loadPerformance(db, '7d', NOW);

    expect(result.guides).toHaveLength(6);
    expect(result.guides.find((asset) => asset.id === 'steam-guide-idle-raiders')).toMatchObject({
      href: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3861174128'
    });
    expect(result.guides.find((asset) => asset.id === 'steam-guide-ardenfall')).toMatchObject({
      href: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3865831848'
    });
    expect(result.mods).toHaveLength(4);
    expect(result.guides.find((asset) => asset.id === 'steam-guide-afallon')).toMatchObject({
      name: 'Afallon Compendium - Interactive Map',
      platform: 'Steam',
      total: 150,
      dayGain: 5,
      periodGain: 30,
      guideMetrics: {
        favorites: { total: 44, dayGain: 4, periodGain: 14 },
        approval: { total: 0.82 },
        votes: { total: 12, dayGain: 2, periodGain: 4 },
        awards: { total: 7, dayGain: 1, periodGain: 4 }
      }
    });
    const approval = result.guides.find((asset) => asset.id === 'steam-guide-afallon')?.guideMetrics?.approval;
    expect(approval?.dayGain).toBeCloseTo(-0.02);
    expect(approval?.periodGain).toBeCloseTo(-0.08);
    expect(result.mods.find((asset) => asset.id === 'thunderstore-adventure-guide')).toMatchObject({
      platform: 'Thunderstore',
      total: 1_200,
      periodGain: 100,
      guideMetrics: null
    });
    expect(result.reviews.map(({ id, name }) => ({ id, name }))).toEqual([
      { id: 'steam-reviews-erenshor', name: 'Erenshor' },
      { id: 'steam-reviews-ak', name: 'Ancient Kingdoms' },
      { id: 'steam-reviews-afallon', name: 'Afallon' },
      { id: 'steam-reviews-ardenfall', name: 'Ardenfall' }
    ]);
    expect(result.reviews[0]).toMatchObject({
      positive: {
        total: 150,
        dayGain: 5,
        periodGain: 30
      },
      negative: {
        total: 40,
        dayGain: 1,
        periodGain: 5
      }
    });
    expect(result.reviews[1]).toMatchObject({
      positive: {
        total: 20,
        dayGain: null,
        periodGain: null
      },
      negative: {
        total: null,
        dayGain: null,
        periodGain: null
      }
    });
    expect(result.reviews[2]).toMatchObject({
      positive: {
        total: 70,
        dayGain: null,
        periodGain: null
      },
      negative: {
        total: 5,
        dayGain: 1,
        periodGain: -15
      }
    });
  });

  it('keeps totals and changes unavailable when captures are missing', async () => {
    const { db } = performanceDb([]);

    const result = await loadPerformance(db, '30d', NOW);
    const guide = result.guides.find((asset) => asset.id === 'steam-guide-erenshor');
    const mod = result.mods.find((asset) => asset.id === 'thunderstore-sprint');

    expect(guide).toMatchObject({
      total: null,
      dayGain: null,
      periodGain: null,
      points: [],
      lastCapturedAt: null,
      guideMetrics: {
        favorites: { total: null, dayGain: null, periodGain: null },
        approval: { total: null, dayGain: null, periodGain: null },
        votes: { total: null, dayGain: null, periodGain: null },
        awards: { total: null, dayGain: null, periodGain: null }
      }
    });
    expect(mod).toMatchObject({
      total: null,
      dayGain: null,
      periodGain: null,
      points: [],
      lastCapturedAt: null,
      guideMetrics: null
    });
    expect(result.reviews).toHaveLength(4);
    expect(result.reviews[0]).toMatchObject({
      positive: {
        total: null,
        dayGain: null,
        periodGain: null,
        points: [],
        lastCapturedAt: null
      },
      negative: {
        total: null,
        dayGain: null,
        periodGain: null,
        points: [],
        lastCapturedAt: null
      }
    });
  });
});

describe('loadPerformanceAsset', () => {
  it('does not query for an unknown asset', async () => {
    const { db, prepare } = performanceDb();

    await expect(loadPerformanceAsset(db, 'unknown', '7d', NOW)).resolves.toBeNull();
    expect(prepare).not.toHaveBeenCalled();
  });
});

describe('loadFinalCount', () => {
  it('returns the last number collected from the retired platform', async () => {
    const { sqlite, d1 } = d1Fixture();
    sqlite.exec(`
      INSERT INTO metric_points VALUES ('erenshor-vault-wowmuch', 'mod_downloads', 1, 40, '{"mod":"Sprint","slug":"sprint"}');
      INSERT INTO metric_points VALUES ('erenshor-vault-wowmuch', 'mod_downloads', 2, 42, '{"mod":"Sprint","slug":"sprint"}');
      INSERT INTO metric_points VALUES ('erenshor-vault-wowmuch', 'mod_downloads', 3, 90, '{"mod":"Other","slug":"other"}');
    `);

    await expect(loadFinalCount(d1, 'thunderstore-sprint')).resolves.toEqual({
      platform: 'Erenshor Vault',
      total: 42,
      lastCapturedAt: 2
    });
    await expect(loadFinalCount(d1, 'thunderstore-adventure-guide')).resolves.toBeNull();
    await expect(loadFinalCount(d1, 'steam-guide-ak')).resolves.toBeNull();
  });
});
