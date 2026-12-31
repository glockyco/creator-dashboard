export type PerformanceAssetKind = 'guide' | 'mod';

export type PerformanceDimension = {
  key: 'package';
  value: string;
};

export type FinalCountDefinition = {
  platform: string;
  sourceId: string;
  metric: string;
  dimension: { key: string; value: string };
};

export type PerformanceAssetDefinition = {
  id: string;
  name: string;
  platform: 'Steam' | 'Thunderstore';
  kind: PerformanceAssetKind;
  sourceId: string;
  metric: 'views' | 'package_downloads';
  dimension: PerformanceDimension | null;
  /** Downloads on a platform that is gone, kept as the last collected number. */
  finalCount?: FinalCountDefinition;
  cadenceHours: number;
  href: string;
};

export type PerformanceReviewDefinition = {
  id: string;
  name: string;
  sourceId: string;
  cadenceHours: number;
};

export const performanceReviewDefinitions = [
  {
    id: 'steam-reviews-erenshor',
    name: 'Erenshor',
    sourceId: 'steam-reviews-erenshor',
    cadenceHours: 1
  },
  {
    id: 'steam-reviews-ak',
    name: 'Ancient Kingdoms',
    sourceId: 'steam-reviews-ak',
    cadenceHours: 1
  },
  {
    id: 'steam-reviews-afallon',
    name: 'Afallon',
    sourceId: 'steam-reviews-afallon',
    cadenceHours: 1
  },
  {
    id: 'steam-reviews-ardenfall',
    name: 'Ardenfall',
    sourceId: 'steam-reviews-ardenfall',
    cadenceHours: 1
  }
] as const satisfies readonly PerformanceReviewDefinition[];

const erenshorVault = (slug: string): FinalCountDefinition => ({
  platform: 'Erenshor Vault',
  sourceId: 'erenshor-vault-wowmuch',
  metric: 'mod_downloads',
  dimension: { key: 'slug', value: slug }
});

// Platforms may count downloads differently, so a mod's numbers from different platforms are never added up.
export const performanceAssetDefinitions = [
  {
    id: 'steam-guide-erenshor',
    name: 'Erenshor Interactive Maps and Spreadsheets',
    platform: 'Steam',
    kind: 'guide',
    sourceId: 'steam-guide-erenshor',
    metric: 'views',
    dimension: null,
    cadenceHours: 1,
    href: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3500398991'
  },
  {
    id: 'steam-guide-ak',
    name: 'Ancient Kingdoms Compendium',
    platform: 'Steam',
    kind: 'guide',
    sourceId: 'steam-guide-ak',
    metric: 'views',
    dimension: null,
    cadenceHours: 1,
    href: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3616580411'
  },
  {
    id: 'steam-guide-fractured-realms',
    name: 'Fractured Realms: The Complete Data Sheet',
    platform: 'Steam',
    kind: 'guide',
    sourceId: 'steam-guide-fractured-realms',
    metric: 'views',
    dimension: null,
    cadenceHours: 1,
    href: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3770721423'
  },
  {
    id: 'steam-guide-afallon',
    name: 'Afallon Compendium - Interactive Map',
    platform: 'Steam',
    kind: 'guide',
    sourceId: 'steam-guide-afallon',
    metric: 'views',
    dimension: null,
    cadenceHours: 1,
    href: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3800843227'
  },
  {
    id: 'steam-guide-idle-raiders',
    name: 'Idle Raiders Compendium - New Adventures Wiki',
    platform: 'Steam',
    kind: 'guide',
    sourceId: 'steam-guide-idle-raiders',
    metric: 'views',
    dimension: null,
    cadenceHours: 1,
    href: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3861174128'
  },
  {
    id: 'steam-guide-ardenfall',
    name: 'Ardenfall Compendium - Wiki & Interactive Map',
    platform: 'Steam',
    kind: 'guide',
    sourceId: 'steam-guide-ardenfall',
    metric: 'views',
    dimension: null,
    cadenceHours: 1,
    href: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3865831848'
  },
  {
    id: 'thunderstore-adventure-guide',
    name: 'Adventure Guide',
    platform: 'Thunderstore',
    kind: 'mod',
    sourceId: 'thunderstore-wowmuch',
    metric: 'package_downloads',
    dimension: { key: 'package', value: 'AdventureGuide' },
    cadenceHours: 1,
    href: 'https://thunderstore.io/c/erenshor/p/WoW_Much/AdventureGuide/',
    finalCount: erenshorVault('adventure-guide')
  },
  {
    id: 'thunderstore-interactive-map-companion',
    name: 'Interactive Map Companion',
    platform: 'Thunderstore',
    kind: 'mod',
    sourceId: 'thunderstore-wowmuch',
    metric: 'package_downloads',
    dimension: { key: 'package', value: 'InteractiveMapCompanion' },
    cadenceHours: 1,
    href: 'https://thunderstore.io/c/erenshor/p/WoW_Much/InteractiveMapCompanion/',
    finalCount: erenshorVault('interactive-map-companion')
  },
  {
    id: 'thunderstore-sprint',
    name: 'Sprint',
    platform: 'Thunderstore',
    kind: 'mod',
    sourceId: 'thunderstore-wowmuch',
    metric: 'package_downloads',
    dimension: { key: 'package', value: 'Sprint' },
    cadenceHours: 1,
    href: 'https://thunderstore.io/c/erenshor/p/WoW_Much/Sprint/',
    finalCount: erenshorVault('sprint')
  },
  {
    id: 'thunderstore-justice-for-f7',
    name: 'Justice for F7',
    platform: 'Thunderstore',
    kind: 'mod',
    sourceId: 'thunderstore-wowmuch',
    metric: 'package_downloads',
    dimension: { key: 'package', value: 'JusticeForF7' },
    cadenceHours: 1,
    href: 'https://thunderstore.io/c/erenshor/p/WoW_Much/JusticeForF7/',
    finalCount: erenshorVault('justice-for-f7')
  }
] as const satisfies readonly PerformanceAssetDefinition[];
