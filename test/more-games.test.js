// あとから追加したゲームのルールを個別に確かめる。
// (どのゲームも CPU 同士で最後まで進むことは games.test.js がまとめて確認している)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../shared/games/index.js';
import { GameError } from '../shared/games/common.js';
import { mulberry32 } from '../shared/rng.js';
import { scoreBox, scoreAll, HAND_SIZE } from '../shared/games/bento.js';
import { pointsOf, categoriesFor, START_COINS, SET_BONUS, SET_KINDS } from '../shared/games/tataki.js';

// ---- つめつめ弁当 ----------------------------------------------------------

/** 3×3 の箱を、行ごとの配列で書けるようにする。 */
function box(rows) {
  return rows.flat();
}
const _ = null;

test('bento: おかずごとの点の入り方', () => {
  // おにぎり: となりのおかず (おにぎり以外) 1つにつき1点
  assert.equal(scoreBox(box([[_, 'tomato', _], ['ebi', 'onigiri', 'onigiri'], [_, 'karaage', _]])).parts.onigiri, 3 + 0);
  // たまごやき: となり合う1組につき5点。L字なら2組、2×2 なら4組
  assert.equal(scoreBox(box([['tamago', _, _], [_, _, _], [_, _, 'tamago']])).parts.tamago, 0);
  assert.equal(scoreBox(box([['tamago', 'tamago', _], ['tamago', _, _], [_, _, _]])).parts.tamago, 10);
  assert.equal(scoreBox(box([['tamago', 'tamago', _], ['tamago', 'tamago', _], [_, _, _]])).parts.tamago, 20);
  // エビフライ: 1本1点、2本4点、3本以上10点
  assert.equal(scoreBox(box([['ebi', _, _], [_, _, _], [_, _, _]])).parts.ebi, 1);
  assert.equal(scoreBox(box([['ebi', _, 'ebi'], [_, _, _], [_, _, _]])).parts.ebi, 4);
  assert.equal(scoreBox(box([['ebi', 'ebi', 'ebi'], ['ebi', _, _], [_, _, _]])).parts.ebi, 10);
  // トマト: まわり8マスにトマトがなければ3点 (ななめもだめ)
  assert.equal(scoreBox(box([['tomato', _, 'tomato'], [_, _, _], ['tomato', _, 'tomato']])).parts.tomato, 12);
  assert.equal(scoreBox(box([['tomato', _, _], [_, 'tomato', _], [_, _, 'tomato']])).parts.tomato, 0);
  // ブロッコリー: となりにあるおかずの種類の数 (ブロッコリー自身は数えない)
  assert.equal(scoreBox(box([[_, 'ebi', _], ['ebi', 'broccoli', 'tomato'], [_, 'broccoli', _]])).parts.broccoli, 2 + 0);
  // うめぼし: まんなかなら6点、ほかは1点
  assert.equal(scoreBox(box([[_, _, _], [_, 'ume', _], [_, _, 'ume']])).parts.ume, 7);
  // ピーマン: 1つ−2点。3つ以上で1つ+2点
  assert.equal(scoreBox(box([['piman', _, _], [_, _, _], [_, _, _]])).parts.piman, -2);
  assert.equal(scoreBox(box([['piman', 'piman', _], [_, _, _], [_, _, _]])).parts.piman, -4);
  assert.equal(scoreBox(box([['piman', 'piman', 'piman'], [_, _, _], [_, _, _]])).parts.piman, 6);
});

test('bento: からあげは多い順に点が入り、同数は山分け', () => {
  const withKaraage = (count) => {
    const b = new Array(9).fill(null);
    for (let i = 0; i < count; i++) b[i] = 'karaage';
    return b;
  };
  const karaage = (...counts) => scoreAll(counts.map(withKaraage)).map((s) => s.parts.karaage);
  assert.deepEqual(karaage(3, 2, 1, 0), [7, 3, 0, 0]);
  assert.deepEqual(karaage(2, 2, 1), [3, 3, 0], '1位が同数なら山分けで、2位の点はなし');
  assert.deepEqual(karaage(3, 1, 1, 1), [7, 1, 1, 1], '2位が同数なら2位の点を山分け');
  assert.deepEqual(karaage(0, 0), [0, 0]);
});

test('bento: 全員が選ぶと箱に入り、残りの手札がとなりへまわる', () => {
  const game = GAMES.bento;
  const rng = mulberry32(4);
  const state = game.setup({ n: 3, rng });
  assert.ok(state.hands.every((h) => h.length === HAND_SIZE));
  const before = state.hands.map((h) => h.slice());

  // 自分の手札だけが見える。
  assert.deepEqual(game.view(state, 1).hand, before[1]);
  assert.deepEqual(game.view(state, -1).hand, []);

  game.act(state, 0, { type: 'pack', tile: 0, cell: 4 }, rng);
  game.act(state, 1, { type: 'pack', tile: 2, cell: 0 }, rng);
  assert.equal(state.turn, 1, '全員がそろうまで進まない');
  assert.equal(game.view(state, 2).myChoice, null);
  assert.deepEqual(game.view(state, 2).submitted, [true, true, false]);
  // 選び直しもできる。
  game.act(state, 1, { type: 'pack', tile: 1, cell: 8 }, rng);
  game.act(state, 2, { type: 'pack', tile: 0, cell: 0 }, rng);

  assert.equal(state.turn, 2);
  assert.equal(state.boxes[0][4], before[0][0]);
  assert.equal(state.boxes[1][8], before[1][1]);
  assert.equal(state.boxes[1][0], null);
  // 席0 の残りは席1へ、席2 の残りは席0へ。
  assert.deepEqual(state.hands[1], before[0].slice(1));
  assert.deepEqual(state.hands[0], before[2].slice(1));

  assert.throws(() => game.act(state, 0, { type: 'pack', tile: 0, cell: 4 }, rng), GameError, 'うまったマスには置けない');
  assert.throws(() => game.act(state, 0, { type: 'pack', tile: 99, cell: 0 }, rng), GameError);
});

// ---- たたき売り！ ----------------------------------------------------------

test('tataki: 値段は時計で下がり、最初に買った人のものになる', () => {
  const game = GAMES.tataki;
  const rng = mulberry32(12);
  const state = game.setup({ n: 3, rng });
  state.items[0] = { cat: 'tsubo', value: 3, lucky: false };
  state.price = 10;
  state.fav = ['tsubo', 'e', 'gakki'];

  assert.equal(state.phase, 'intro');
  assert.deepEqual(game.pending(state), [], 'リアルタイムなので、だれの番でもない');
  assert.throws(() => game.act(state, 0, { type: 'buy', lot: 0 }, rng), GameError, 'お披露目中は買えない');

  game.tick(state, rng);
  assert.equal(state.phase, 'falling');
  assert.equal(game.timer(state).key, 'fall:0:10');
  game.tick(state, rng);
  game.tick(state, rng);
  assert.equal(state.price, 8);
  assert.notEqual(game.timer(state).key, 'fall:0:10', '値段が変わるたびに時計の区切りも変わる');

  assert.throws(() => game.act(state, 1, { type: 'buy', lot: 1 }, rng), GameError, '見ていた品物と違えば買えない');
  game.act(state, 1, { type: 'buy', lot: 0 }, rng);
  assert.equal(state.phase, 'sold');
  assert.equal(state.coins[1], START_COINS - 8);
  assert.equal(state.lastSale.seat, 1);
  assert.throws(() => game.act(state, 0, { type: 'buy', lot: 0 }, rng), GameError, '売れたあとは買えない');

  game.tick(state, rng);
  assert.equal(state.lot, 1);
  assert.equal(state.phase, 'intro');
});

test('tataki: だれも買わなければ売れ残り、コインが足りなければ買えない', () => {
  const game = GAMES.tataki;
  const rng = mulberry32(13);
  const state = game.setup({ n: 2, rng });
  state.items[0] = { cat: 'e', value: 1, lucky: false };
  state.price = 3;
  game.tick(state, rng); // 値下がり開始
  state.coins[0] = 2;
  assert.throws(() => game.act(state, 0, { type: 'buy', lot: 0 }, rng), GameError);
  game.tick(state, rng); // 2
  game.tick(state, rng); // 1
  assert.equal(state.price, 1);
  game.tick(state, rng); // 売れ残り
  assert.equal(state.phase, 'sold');
  assert.equal(state.lastSale.seat, -1);
  assert.deepEqual(state.bought, [[], []]);
});

test('tataki: お目当ては2倍、4種類そろえるとボーナス、福袋の中身は売れるまで見えない', () => {
  const game = GAMES.tataki;
  const rng = mulberry32(14);
  const state = game.setup({ n: 2, rng });
  state.fav = ['tsubo', 'e'];
  state.bought[0] = [
    { cat: 'tsubo', value: 4 },
    { cat: 'e', value: 2 },
  ];
  assert.equal(pointsOf(state, 0), 8 + 2);
  state.bought[0].push({ cat: 'yubiwa', value: 1 }, { cat: 'gakki', value: 3 });
  assert.equal(pointsOf(state, 0), 8 + 2 + 1 + 3 + SET_BONUS);

  state.items[0] = { cat: 'gakki', value: 6, lucky: true };
  state.items[1] = { cat: 'e', value: 5, lucky: true };
  let view = game.view(state, 0);
  assert.deepEqual(view.item, { lucky: true });
  assert.deepEqual(view.upcoming[0], { lucky: true });
  assert.equal(JSON.stringify(view).includes('"value":6'), false);

  game.tick(state, rng);
  game.act(state, 1, { type: 'buy', lot: 0 }, rng);
  view = game.view(state, 0);
  assert.equal(view.item.value, 6, '買われたら中身がわかる');
  assert.equal(view.lastSale.item.cat, 'gakki');
});

test('tataki: お目当ては全員ちがう種類。そのために、品物の種類を人数に合わせる', () => {
  const game = GAMES.tataki;
  assert.equal(SET_KINDS, 4);
  for (let n = 2; n <= 6; n++) {
    for (let seed = 1; seed <= 30; seed++) {
      const state = game.setup({ n, rng: mulberry32(seed * 13 + n) });
      // 4人までは4種類、5人なら5種類、6人なら6種類。
      assert.equal(state.cats.length, Math.max(4, n));
      assert.deepEqual(state.cats, categoriesFor(n));
      assert.equal(new Set(state.fav).size, n, 'お目当てがかぶる人はいない');
      assert.ok(state.fav.every((cat) => state.cats.includes(cat)));
      // 品物の数は、3人までは12個、それより多ければ 1人につき4個 (福袋をふくむ)。
      assert.equal(state.items.length, n <= 3 ? 12 : n * 4);
      assert.ok(state.items.every((item) => state.cats.includes(item.cat)));
      assert.deepEqual(game.view(state, 0).cats, state.cats);
    }
  }
  // 6種類あっても、ボーナスは4種類そろえたとき。5種類目からは増えない。
  const state = game.setup({ n: 6, rng: mulberry32(3) });
  state.fav[0] = 'boushi';
  state.bought[0] = ['tsubo', 'e', 'tokei'].map((cat) => ({ cat, value: 1 }));
  assert.equal(pointsOf(state, 0), 3);
  state.bought[0].push({ cat: 'boushi', value: 2 });
  assert.equal(pointsOf(state, 0), 3 + 4 + SET_BONUS, 'お目当ては2倍、4種類目でボーナス');
  state.bought[0].push({ cat: 'gakki', value: 1 });
  assert.equal(pointsOf(state, 0), 3 + 4 + 1 + SET_BONUS);
});

// ---- はたけパズル ----------------------------------------------------------

test('hatake: 形はまわしても裏返しても同じ形として認められる', async () => {
  const hatake = await import('../shared/games/hatake.js');
  const { SIZE, orientations, matchesShape, transform, SHAPES } = hatake;
  const at = (r, c) => r * SIZE + c;

  // 向きの数: 正方形は1、まっすぐは2、L字 (4マス) は裏返しを入れて8。
  assert.equal(orientations('kabocha').length, 1);
  assert.equal(orientations('kyuri').length, 2);
  assert.equal(orientations('hakusai').length, 8);
  assert.equal(orientations('mame').length, 4);

  // まわすと、たて3マスがよこ3マスになる。
  assert.deepEqual(transform(SHAPES.morokoshi.cells, 1), [[0, 0], [1, 0], [2, 0]]);

  // 畑のどこに置いても、向きが合っていれば OK。
  assert.ok(matchesShape('morokoshi', [at(2, 1), at(2, 2), at(2, 3)]));
  assert.ok(matchesShape('morokoshi', [at(3, 5), at(4, 5), at(5, 5)]));
  assert.ok(!matchesShape('morokoshi', [at(2, 1), at(2, 2), at(3, 2)]), '曲がっていたら別の形');
  assert.ok(matchesShape('nasu', [at(0, 0), at(0, 1), at(1, 1)]));
  assert.ok(matchesShape('mame', [at(0, 0), at(0, 1), at(1, 1), at(1, 2)]), '裏返したえだまめ');
  assert.ok(!matchesShape('mame', [at(0, 0), at(0, 1), at(1, 0), at(1, 1)]));
  // 端をまたいで次の行にはみ出した並びは、形として認めない。
  assert.ok(!matchesShape('morokoshi', [at(0, 4), at(0, 5), at(1, 0)]));
});

test('hatake: 植えたマス・そろった列・ふかふかの土で点が入る', async () => {
  const { SIZE, scoreField, LINE_POINTS, SOIL_POINTS } = await import('../shared/games/hatake.js');
  const field = new Array(SIZE * SIZE).fill(null);
  for (let c = 0; c < SIZE; c++) field[c] = 'kyuri'; // 1行目をすべて埋める
  field[2] = 'rock'; // 岩も「埋まっている」として列に数えるが、植えたマスには数えない
  field[SIZE] = 'seed';
  const score = scoreField(field, [0, SIZE, 20]);
  assert.equal(score.planted, 6);
  assert.equal(score.lines, 1);
  assert.equal(score.soil, 2);
  assert.equal(score.total, 6 + LINE_POINTS + 2 * SOIL_POINTS);
});

test('hatake: 全員が決めるまで置いた場所は見えず、そろうと同時に植わる', async () => {
  const { SIZE, SEEDS, placements } = await import('../shared/games/hatake.js');
  const game = GAMES.hatake;
  const rng = mulberry32(31);
  const state = game.setup({ n: 2, rng });
  const shape = state.deck[0];
  const spots = placements(state.fields[0], shape);
  assert.ok(spots.length > 0);

  game.act(state, 0, { type: 'plant', cells: spots[0] }, rng);
  assert.ok(state.fields[0].every((v) => v === null || v === 'rock'), 'まだ植わっていない');
  assert.deepEqual(game.view(state, 0).myChoice, { kind: 'plant', cells: spots[0] });
  assert.equal(game.view(state, 1).myChoice, null);
  assert.equal(JSON.stringify(game.view(state, 1)).includes('"choice"'), false);
  assert.deepEqual(game.view(state, 1).submitted, [true, false]);

  // 形のちがう置き方、重なる置き方、岩の上は拒否される。
  assert.throws(() => game.act(state, 1, { type: 'plant', cells: [0, 7, 14] }, rng), GameError);
  assert.throws(() => game.act(state, 1, { type: 'plant', cells: [spots[0][0], spots[0][0]] }, rng), GameError);
  assert.throws(() => game.act(state, 1, { type: 'seed', cell: state.rocks[0] }, rng), GameError);

  const free = state.fields[1].findIndex((v) => v === null);
  game.act(state, 1, { type: 'seed', cell: free }, rng);
  assert.equal(state.round, 2);
  for (const cell of spots[0]) assert.equal(state.fields[0][cell], shape);
  assert.equal(state.fields[1][free], 'seed');
  assert.equal(state.seeds[1], SEEDS - 1);
  assert.deepEqual(state.last[1], [free]);

  // ひとつぶだねは使い切ったらもう使えない。見送りはいつでもできる。
  state.seeds[1] = 0;
  const another = state.fields[1].findIndex((v) => v === null);
  assert.throws(() => game.act(state, 1, { type: 'seed', cell: another }, rng), GameError);
  game.act(state, 1, { type: 'skip' }, rng);
  assert.deepEqual(game.view(state, 1).myChoice, { kind: 'skip' });
  assert.equal(SIZE, 6);
});

test('hatake: 1人でも最後まで遊べて、称号がつく', () => {
  const game = GAMES.hatake;
  const rng = mulberry32(32);
  const state = game.setup({ n: 1, rng });
  while (!state.over) game.act(state, 0, game.bot(state, 0, rng), rng);
  assert.equal(state.result.scores.length, 1);
  assert.match(state.result.headline, /^\d+点 — /);
});

// ---- どっち派？あてっこ ----------------------------------------------------

test('docchi: 当てた人と当ててもらえた人の両方に点が入り、答えは答え合わせまで見えない', () => {
  const game = GAMES.docchi;
  const rng = mulberry32(41);
  const state = game.setup({ n: 3, rng });
  assert.equal(new Set(state.questions).size, state.maxRounds, 'お題はかぶらない');

  // 席0: 自分は A。席1 は A、席2 は B と予想。
  game.act(state, 0, { type: 'answer', own: 0, guesses: [null, 0, 1] }, rng);
  assert.deepEqual(game.view(state, 0).myAnswer, { own: 0, guesses: [null, 0, 1] });
  assert.equal(game.view(state, 1).myAnswer, null, '他人の答えは見えない');
  assert.equal(game.view(state, 1).reveal, null);
  assert.deepEqual(game.view(state, 1).submitted, [true, false, false]);

  // 自分以外の全員ぶんを予想していないと出せない。
  assert.throws(() => game.act(state, 1, { type: 'answer', own: 0, guesses: [1, null, null] }, rng), GameError);
  assert.throws(() => game.act(state, 1, { type: 'answer', own: 2, guesses: [1, null, 0] }, rng), GameError);

  game.act(state, 1, { type: 'answer', own: 0, guesses: [1, null, 1] }, rng); // 席0=B (はずれ), 席2=B (あたり)
  game.act(state, 2, { type: 'answer', own: 1, guesses: [0, 1, null] }, rng); // 席0=A (あたり), 席1=B (はずれ)
  assert.equal(state.phase, 'reveal');
  // あたり: 0→1, 0→2, 1→2, 2→0 の4組。点は当てた側と当てられた側の両方に入る。
  assert.deepEqual(state.reveal.gained, [2 + 1, 0 + 1 + 1, 1 + 2]);
  assert.deepEqual(state.points, [3, 2, 3]);
  assert.equal(state.hits[0][1], 1);
  assert.equal(state.hits[1][0], 0);
  assert.deepEqual(game.view(state, -1).reveal.own, [0, 0, 1], '答え合わせは全員に見える');

  assert.throws(() => game.act(state, 0, { type: 'answer', own: 0, guesses: [null, 0, 1] }, rng), GameError);
  game.act(state, 2, { type: 'next' }, rng);
  assert.equal(state.round, 2);
  assert.equal(state.phase, 'answer');
  assert.deepEqual(game.pending(state), [0, 1, 2]);
});

test('docchi: 最後に、いちばん通じ合っていた2人がわかる', () => {
  const game = GAMES.docchi;
  const rng = mulberry32(42);
  const state = game.setup({ n: 3, rng });
  // 席0 と席1 はいつもおたがいを当て、席2 のことは外す。
  for (let round = 0; round < state.maxRounds; round++) {
    game.act(state, 0, { type: 'answer', own: 0, guesses: [null, 0, 0] }, rng);
    game.act(state, 1, { type: 'answer', own: 0, guesses: [0, null, 0] }, rng);
    game.act(state, 2, { type: 'answer', own: 1, guesses: [1, 1, null] }, rng);
    game.act(state, 0, { type: 'next' }, rng);
  }
  assert.equal(state.over, true);
  assert.deepEqual(state.result.detail.bestPair.pair, [0, 1]);
  assert.equal(state.result.detail.bestPair.total, state.maxRounds * 2);
  assert.deepEqual(state.result.winners, [0, 1]);
});
