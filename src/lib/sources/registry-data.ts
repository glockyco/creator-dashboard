import type { Identity } from '../identities';
import type { SourceCategory } from '../types/domain';

export type SourceConnector =
  | 'steamGuide'
  | 'steamReviews'
  | 'steamVersions'
  | 'webVersion'
  | 'thunderstoreTeam'
  | 'erenshorVaultMods'
  | 'mediaWikiRecentChanges';

export type SourceRecord = {
  id: string;
  identity: Identity;
  name: string;
  category: SourceCategory;
  cadenceHours: number;
  connector: SourceConnector;
  config: Record<string, unknown>;
};

// To follow another app of the same game, such as the full game after its demo, change only its line here.
export const followedGames = [
  { game: 'Erenshor', appid: '2382520' },
  { game: 'Ancient Kingdoms', appid: '2241380' },
  { game: 'Afallon', appid: '2597810' },
  { game: 'The Bloodline', appid: '1159290' },
  { game: 'Idle Raiders', appid: '5267090' },
  { game: 'Horses of Hoofprint Bay', appid: '3727090' },
  { game: 'Fractured Realms', appid: '3789070' },
  { game: 'Ardenfall Demo', appid: '1837770' }
];

export const idleRaidersWeb = {
  appid: 'idle-raiders-web',
  game: 'Idle Raiders (web)',
  versionUrl: 'https://snobentertainment.com/idle-raiders-second-run/play/version.json',
  patchNotesUrl: 'https://snobentertainment.com/idle-raiders-second-run#changelog',
  newsUrl: 'https://store.steampowered.com/news/app/5267090'
};

export const sourceRecords: SourceRecord[] = [
  {
    id: 'steam-guide-erenshor',
    identity: 'WoW_Much',
    name: 'Steam Guide: Erenshor Maps',
    category: 'platform',
    cadenceHours: 1,
    connector: 'steamGuide',
    config: { publishedfileid: '3500398991' }
  },
  {
    id: 'steam-guide-ak',
    identity: 'WoW_Much',
    name: 'Steam Guide: AK Compendium',
    category: 'platform',
    cadenceHours: 1,
    connector: 'steamGuide',
    config: { publishedfileid: '3616580411' }
  },
  {
    id: 'steam-guide-fractured-realms',
    identity: 'WoW_Much',
    name: 'Steam Guide: Fractured Realms Data Sheet',
    category: 'platform',
    cadenceHours: 1,
    connector: 'steamGuide',
    config: { publishedfileid: '3770721423' }
  },
  {
    id: 'steam-guide-afallon',
    identity: 'WoW_Much',
    name: 'Steam Guide: Afallon Compendium',
    category: 'platform',
    cadenceHours: 1,
    connector: 'steamGuide',
    config: { publishedfileid: '3800843227' }
  },
  {
    id: 'steam-guide-idle-raiders',
    identity: 'WoW_Much',
    name: 'Steam Guide: Idle Raiders Compendium',
    category: 'platform',
    cadenceHours: 1,
    connector: 'steamGuide',
    config: { publishedfileid: '3861174128' }
  },
  {
    id: 'steam-guide-ardenfall',
    identity: 'WoW_Much',
    name: 'Steam Guide: Ardenfall Compendium',
    category: 'platform',
    cadenceHours: 1,
    connector: 'steamGuide',
    config: { publishedfileid: '3865831848' }
  },
  {
    id: 'steam-reviews-erenshor',
    identity: 'WoW_Much',
    name: 'Steam Reviews: Erenshor',
    category: 'event_feed',
    cadenceHours: 1,
    connector: 'steamReviews',
    config: { appid: '2382520' }
  },
  {
    id: 'steam-reviews-ak',
    identity: 'WoW_Much',
    name: 'Steam Reviews: Ancient Kingdoms',
    category: 'event_feed',
    cadenceHours: 1,
    connector: 'steamReviews',
    config: { appid: '2241380' }
  },
  {
    id: 'steam-reviews-afallon',
    identity: 'WoW_Much',
    name: 'Steam Reviews: Afallon',
    category: 'event_feed',
    cadenceHours: 1,
    connector: 'steamReviews',
    config: { appid: '2597810' }
  },
  {
    id: 'steam-reviews-ardenfall',
    identity: 'WoW_Much',
    name: 'Steam Reviews: Ardenfall',
    category: 'event_feed',
    cadenceHours: 1,
    connector: 'steamReviews',
    config: { appid: '1154960' }
  },
  {
    id: 'steam-versions',
    identity: 'WoW_Much',
    name: 'Steam Versions',
    category: 'event_feed',
    cadenceHours: 1,
    connector: 'steamVersions',
    config: { games: followedGames }
  },
  {
    id: 'web-version-idle-raiders',
    identity: 'WoW_Much',
    name: 'Web Version: Idle Raiders',
    category: 'event_feed',
    cadenceHours: 1,
    connector: 'webVersion',
    config: idleRaidersWeb
  },
  {
    id: 'thunderstore-wowmuch',
    identity: 'WoW_Much',
    name: 'Thunderstore: WoW_Much',
    category: 'platform',
    cadenceHours: 1,
    connector: 'thunderstoreTeam',
    config: { namespace: 'WoW_Much', community: 'erenshor' }
  },
  {
    id: 'erenshor-vault-wowmuch',
    identity: 'WoW_Much',
    name: 'Erenshor Vault: WoW_Much Mods',
    category: 'platform',
    cadenceHours: 1,
    connector: 'erenshorVaultMods',
    config: { mods: ['adventure-guide', 'sprint', 'justice-for-f7', 'interactive-map-companion'] }
  },
  {
    id: 'erenshor-wiki-recent',
    identity: 'WoW_Much',
    name: 'Erenshor Wiki: Recent Changes',
    category: 'event_feed',
    cadenceHours: 1,
    connector: 'mediaWikiRecentChanges',
    config: { wiki: 'erenshor.wiki.gg', excludeUsers: ['WoWMuch'] }
  }
];
