import type { Identity } from '../identities';
import type { SourceCategory } from '../types/domain';

export type SourceConnector =
  'steamGuide' | 'steamReviews' | 'steamVersions' | 'webVersion' | 'thunderstoreTeam' | 'mediaWikiRecentChanges';

export type SourceRecord = {
  id: string;
  identity: Identity;
  name: string;
  category: SourceCategory;
  cadenceHours: number;
  connector: SourceConnector;
  config: Record<string, unknown>;
};

type FollowedGame = {
  game: string;
  appid: string;
  /** The game may still have no version. Its release is announced. The mark can stay after the release. */
  unreleased?: true;
  /** Followed only until the app with this ID is out, such as a demo until the full game. */
  until?: string;
  /** What to do first in the game's repository. The Discord message shows it. */
  nextStep?: string;
};

// One collector asks for all of them, so an outage of Steam opens one issue instead of one for each game.
export const followedGames: FollowedGame[] = [
  { game: 'Erenshor', appid: '2382520', nextStep: 'Run the skill refreshing-game-data.' },
  { game: 'Ancient Kingdoms', appid: '2241380', nextStep: 'Run the skill update-game-version.' },
  { game: 'Afallon', appid: '2597810', nextStep: 'Run the skill game-update.' },
  { game: 'The Bloodline', appid: '1159290', nextStep: 'Follow "After a game update" in README.md.' },
  {
    game: 'Idle Raiders',
    appid: '5267090',
    nextStep: 'Follow "Reviewing a Steam patch" in docs/maintenance.md.'
  },
  { game: 'Horses of Hoofprint Bay', appid: '3727090', nextStep: 'Follow "After a game update" in README.md.' },
  {
    game: 'Fractured Realms',
    appid: '3789070',
    nextStep: 'Close the game, then run fractured-companion refresh, doctor and launch.'
  },
  {
    game: 'Ardenfall',
    appid: '1154960',
    unreleased: true,
    nextStep: 'Run game:keep, then the skill snapshot-update.'
  },
  { game: 'Ardenfall Demo', appid: '1837770', until: '1154960' }
];

// The web version can change days after Steam, so it has its own collector and its own messages.
export const idleRaidersWeb = {
  appid: 'idle-raiders-web',
  game: 'Idle Raiders (web)',
  versionUrl: 'https://snobentertainment.com/idle-raiders-second-run/play/version.json',
  patchNotesUrl: 'https://snobentertainment.com/idle-raiders-second-run#changelog',
  newsUrl: 'https://store.steampowered.com/news/app/5267090',
  nextStep: 'Follow "Reviewing a Steam patch" in docs/maintenance.md.'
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
    id: 'erenshor-wiki-recent',
    identity: 'WoW_Much',
    name: 'Erenshor Wiki: Recent Changes',
    category: 'event_feed',
    cadenceHours: 1,
    connector: 'mediaWikiRecentChanges',
    config: { wiki: 'erenshor.wiki.gg', excludeUsers: ['WoWMuch'] }
  }
];
