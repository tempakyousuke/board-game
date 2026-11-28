// ゲームごとの画面部品の一覧。ルールなどの情報は shared/games 側の meta を使う。

import { GAMES } from '/shared/games/index.js';
import toudai from './toudai.js';
import gottsunko from './gottsunko.js';
import dokan from './dokan.js';
import korokoro from './korokoro.js';
import bento from './bento.js';
import tataki from './tataki.js';
import ninja from './ninja.js';
import hatake from './hatake.js';
import docchi from './docchi.js';
import ohajiki from './ohajiki.js';
import dauto from './dauto.js';
import tobiishi from './tobiishi.js';
import fukikobore from './fukikobore.js';
import takopa from './takopa.js';
import bidama from './bidama.js';
import kottou from './kottou.js';
import hakoniwa from './hakoniwa.js';

const SCREENS = { toudai, gottsunko, dokan, korokoro, bento, tataki, ninja, hatake, docchi, ohajiki, dauto, tobiishi, fukikobore, takopa, bidama, kottou, hakoniwa };

export const GAME_UI = Object.fromEntries(
  Object.keys(GAMES).map((id) => [id, { meta: GAMES[id].meta, ...SCREENS[id] }]),
);
export const GAME_METAS = Object.values(GAME_UI).map((g) => g.meta);
