// ゲームの一覧。新しいゲームを足すときは、ここに登録して
// public/js/games/index.js に画面を追加する。

import * as toudai from './toudai.js';
import * as gottsunko from './gottsunko.js';
import * as dokan from './dokan.js';
import * as korokoro from './korokoro.js';
import * as bento from './bento.js';
import * as tataki from './tataki.js';
import * as ninja from './ninja.js';
import * as hatake from './hatake.js';
import * as docchi from './docchi.js';
import * as ohajiki from './ohajiki.js';
import * as dauto from './dauto.js';
import * as tobiishi from './tobiishi.js';
import * as fukikobore from './fukikobore.js';
import * as takopa from './takopa.js';
import * as bidama from './bidama.js';
import * as kottou from './kottou.js';
import * as hakoniwa from './hakoniwa.js';

export const GAMES = { toudai, gottsunko, dokan, korokoro, bento, tataki, ninja, hatake, docchi, ohajiki, dauto, tobiishi, fukikobore, takopa, bidama, kottou, hakoniwa };
export const GAME_LIST = Object.values(GAMES).map((g) => g.meta);
