// ロシアンたこパのルールを確かめる。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../shared/games/takopa.js';
import { GameError } from '../shared/games/common.js';
import { mulberry32 } from '../shared/rng.js';

const { SLOTS, RULES, ROUNDS_BY_PLAYERS } = game;

/** 仕込みを終えて、宣言が始まるところまで進める。slots は席ごとのわさびの位置 (0 = なし)。 */
function table(slots, dealer = 0) {
  const rng = mulberry32(3);
  const state = game.setup({ n: slots.length, rng });
  state.dealer = dealer;
  slots.forEach((slot, seat) => game.act(state, seat, { type: 'plate', slot }, rng));
  assert.equal(state.phase, 'bid');
  return { state, rng };
}
const bid = (state, rng, seat, amount) => game.act(state, seat, { type: 'bid', amount }, rng);
const pass = (state, rng, seat) => game.act(state, seat, { type: 'pass' }, rng);
/** 挑戦者が、plate の皿の slot 番目 (0 始まり) を食べる。 */
const eat = (state, rng, plate, slot) => game.act(state, state.challenger, { type: 'eat', plate, slot }, rng);
/** 自分の皿を全部食べる。 */
const eatOwn = (state, rng) => [0, 1, 2].forEach((slot) => eat(state, rng, state.challenger, slot));
/** 席0 が amount で挑戦者になり、ほかの人が bets のとおりに賭けるところまで進める。 */
function challenge(state, rng, amount, bets) {
  bid(state, rng, 0, amount);
  for (let s = 1; s < state.n; s++) pass(state, rng, s);
  assert.equal(state.phase, 'bet');
  bets.forEach((success, i) => game.act(state, i + 1, { type: 'bet', success }, rng));
  assert.equal(state.phase, 'eat');
}

test('takopa: 仕込みは全員がそろうまで伏せておき、皿の中身は本人にしか見えない', () => {
  const rng = mulberry32(1);
  const state = game.setup({ n: 3, rng });
  assert.equal(state.maxRounds, ROUNDS_BY_PLAYERS[3]);
  assert.deepEqual(game.pending(state), [0, 1, 2]);
  assert.throws(() => game.act(state, 0, { type: 'plate', slot: 4 }, rng), GameError);
  assert.throws(() => game.act(state, 0, { type: 'bid', amount: 1 }, rng), GameError, '仕込みの前には宣言できない');
  game.act(state, 0, { type: 'plate', slot: 2 }, rng);
  assert.equal(game.view(state, 0).myChoice, 2);
  for (const seat of [1, 2, -1]) {
    const view = game.view(state, seat);
    assert.equal(view.myChoice, null);
    assert.deepEqual(view.ready, [true, false, false]);
    assert.equal(JSON.stringify(view).includes('choices'), false);
  }
  game.act(state, 0, { type: 'plate', slot: 3 }, rng); // えらび直し
  game.act(state, 1, { type: 'plate', slot: 0 }, rng);
  assert.equal(state.phase, 'setup');
  game.act(state, 2, { type: 'plate', slot: 1 }, rng);
  assert.equal(state.phase, 'bid');
  assert.deepEqual(state.plates, [[false, false, true], [false, false, false], [true, false, false]]);
  assert.deepEqual(game.pending(state), [state.dealer]);

  assert.deepEqual(game.view(state, 0).plates, [['safe', 'safe', 'wasabi'], [null, null, null], [null, null, null]]);
  assert.deepEqual(game.view(state, 2).plates[2], ['wasabi', 'safe', 'safe']);
  assert.deepEqual(game.view(state, -1).plates, [[null, null, null], [null, null, null], [null, null, null]]);
});

test('takopa: 親から順に数を上げるかパス。親は最初の宣言をパスできず、最後まで残った人が挑戦者', () => {
  const { state, rng } = table([0, 0, 0, 0], 1);
  assert.throws(() => pass(state, rng, 1), GameError, '親は言うしかない');
  assert.throws(() => bid(state, rng, 0, 1), GameError, '番ではない');
  assert.throws(() => bid(state, rng, 1, 0), GameError);
  assert.throws(() => bid(state, rng, 1, 13), GameError, '全部で12個しかない');
  bid(state, rng, 1, 2);
  assert.throws(() => bid(state, rng, 2, 2), GameError, '前より多く');
  bid(state, rng, 2, 4);
  pass(state, rng, 3);
  pass(state, rng, 0);
  assert.equal(state.turn, 1, 'パスした人はとばす');
  bid(state, rng, 1, 5);
  pass(state, rng, 2);
  assert.equal(state.phase, 'bet');
  assert.equal(state.challenger, 1);
  assert.equal(state.need, 5);
  assert.deepEqual(game.pending(state), [0, 2, 3]);

  const top = table([0, 0, 0]);
  bid(top.state, top.rng, 0, 9);
  assert.equal(top.state.phase, 'bet', '全部食べると言ったら、そこで打ち切り');
});

test('takopa: 賭けは全員がそろうまで本人にしか見えず、えらび直せる', () => {
  const { state, rng } = table([0, 0, 0]);
  bid(state, rng, 0, 4);
  pass(state, rng, 1);
  pass(state, rng, 2);
  assert.throws(() => game.act(state, 0, { type: 'bet', success: true }, rng), GameError, '挑戦者は賭けない');
  assert.throws(() => game.act(state, 1, { type: 'bet', success: 'yes' }, rng), GameError);
  game.act(state, 1, { type: 'bet', success: true }, rng);
  assert.equal(game.view(state, 1).myBet, true);
  assert.equal(game.view(state, 2).myBet, null);
  assert.deepEqual(game.view(state, 2).betDone, [false, true, false]);
  assert.equal(game.view(state, 2).bets, null);
  game.act(state, 1, { type: 'bet', success: false }, rng);
  assert.equal(state.phase, 'bet');
  game.act(state, 2, { type: 'bet', success: true }, rng);
  assert.equal(state.phase, 'eat');
  assert.deepEqual(game.pending(state), [0]);
});

test('takopa: まず自分の皿を食べ、ほかの人の皿は好きな1個を選んで食べる', () => {
  const { state, rng } = table([0, 1, 3]);
  challenge(state, rng, 6, [true, true]);
  assert.throws(() => eat(state, rng, 1, 2), GameError, 'まず自分の皿');
  assert.throws(() => game.act(state, 1, { type: 'eat', plate: 0, slot: 0 }, rng), GameError, '食べるのは挑戦者');
  assert.throws(() => eat(state, rng, 0, 3), GameError);
  eat(state, rng, 0, 2); // 自分の皿も、どの順でもよい
  eat(state, rng, 0, 0);
  assert.throws(() => eat(state, rng, 0, 0), GameError, 'もう食べた');
  eat(state, rng, 0, 1);
  assert.throws(() => eat(state, rng, 0, 0), GameError, '自分の皿は食べ終わった');
  // 席1 の皿は左がわさび。まんなかや右から食べれば当たらない。
  eat(state, rng, 1, 2);
  eat(state, rng, 1, 1);
  assert.deepEqual(state.eaten[1], [false, true, true]);
  assert.equal(game.eatenCount(state, 1), 2);
  // 食べられた分だけが、全員に見える。
  assert.deepEqual(game.view(state, 2).plates[1], [null, 'safe', 'safe']);
  assert.deepEqual(game.view(state, -1).plates[2], [null, null, null]);
  assert.throws(() => eat(state, rng, 1, 1), GameError);
  eat(state, rng, 2, 0);
  assert.equal(state.phase, 'result');
  assert.equal(state.outcome.success, true);
  assert.deepEqual(state.log.map((e) => [e.plate, e.slot]), [[0, 2], [0, 0], [0, 1], [1, 2], [1, 1], [2, 0]]);
  // 結果の場面では、全部の皿がひらく。
  assert.deepEqual(game.view(state, -1).plates[1], ['wasabi', 'safe', 'safe']);
});

test('takopa: 食べきれば宣言した数が得点。賭けは「成功」+3点', () => {
  const { state, rng } = table([0, 2, 0]);
  challenge(state, rng, 4, [true, false]);
  eatOwn(state, rng);
  eat(state, rng, 1, 0);
  assert.deepEqual(state.outcome, { success: true, hit: -1, gains: [4, RULES.betSuccess, 0] });
  assert.deepEqual(state.points, [4, 3, 0]);
  assert.deepEqual(state.wins, [1, 0, 0]);
  assert.deepEqual(state.hits, [0, 1, 0]);
});

test('takopa: わさびに当たると宣言した数だけ失点。食べさせた人への加点はなく、「失敗」の賭けは宣言の半分', () => {
  const { state, rng } = table([0, 2, 0]);
  challenge(state, rng, 5, [false, true]);
  assert.equal(game.view(state, 0).failPrize, 3);
  eatOwn(state, rng);
  eat(state, rng, 1, 1);
  assert.equal(state.phase, 'result');
  assert.deepEqual(state.outcome, { success: false, hit: 1, gains: [-5, 3, 0] }, '席1 に入るのは、賭けを当てた3点だけ');
  assert.deepEqual(state.traps, [0, 1, 0], '食べさせた回数は数えておく');

  // 賭けを外していれば、食べさせても0点。
  const none = table([0, 2, 0]);
  challenge(none.state, none.rng, 5, [true, true]);
  eatOwn(none.state, none.rng);
  eat(none.state, none.rng, 1, 1);
  assert.deepEqual(none.state.outcome.gains, [-5, 0, 0]);
});

test('takopa: 宣言が3個以上なら自分の皿は全部食べるので、自分のわさびで自滅する', () => {
  const { state, rng } = table([3, 0, 0]);
  challenge(state, rng, 3, [false, true]);
  eat(state, rng, 0, 0);
  eat(state, rng, 0, 1);
  eat(state, rng, 0, 2);
  assert.deepEqual(state.outcome, { success: false, hit: 0, gains: [-3, 2, 0] });
  assert.deepEqual(state.traps, [0, 0, 0]);

  // 2個までなら、わさびをよけて食べきれる。
  const two = table([1, 0, 0]);
  challenge(two.state, two.rng, 2, [true, true]);
  eat(two.state, two.rng, 0, 1);
  eat(two.state, two.rng, 0, 2);
  assert.equal(two.state.outcome.success, true);
});

test('takopa: 親が順にまわり、決めたラウンド数で終わる。仕込み方の記録は全員に見える', () => {
  const { state, rng } = table([0, 2, 0], 2);
  const round = () => {
    const c = state.dealer;
    bid(state, rng, c, 1);
    for (let k = 1; k < 3; k++) pass(state, rng, (c + k) % 3);
    for (let k = 1; k < 3; k++) game.act(state, (c + k) % 3, { type: 'bet', success: true }, rng);
    eat(state, rng, c, state.plates[c].indexOf(false));
  };
  round();
  assert.equal(state.phase, 'result');
  assert.deepEqual(game.view(state, -1).habits, [[1, 0, 0, 0], [0, 0, 1, 0], [1, 0, 0, 0]]);
  assert.deepEqual(game.pending(state), [0, 1, 2]);
  game.act(state, 1, { type: 'next' }, rng);
  assert.equal(state.round, 2);
  assert.equal(state.dealer, 0);
  assert.equal(state.phase, 'setup');
  assert.equal(state.plates, null);
  for (let r = 2; r <= ROUNDS_BY_PLAYERS[3]; r++) {
    for (let s = 0; s < 3; s++) game.act(state, s, { type: 'plate', slot: 0 }, rng);
    round();
    if (r < ROUNDS_BY_PLAYERS[3]) game.act(state, 0, { type: 'next' }, rng);
  }
  assert.equal(state.over, true);
  assert.equal(state.result.unit, '点');
  assert.deepEqual(state.result.scores, state.points);
  assert.throws(() => game.act(state, 0, { type: 'next' }, rng), GameError);
});

test('takopa: CPU は、いつもわさびを入れる人の皿を避け、いつも入れない人の皿から食べる', () => {
  let fromPlanter = 0;
  let fromClean = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const { state, rng } = table([0, 0, 0]);
    state.habits = [[2, 0, 0, 0], [0, 2, 1, 2], [5, 0, 0, 0]]; // 席1 はいつも入れる。席2 はいつも入れない。
    challenge(state, rng, 4, [true, true]);
    eatOwn(state, rng);
    const action = game.bot(state, 0, mulberry32(seed));
    if (action.plate === 1) fromPlanter++;
    else fromClean++;
  }
  assert.equal(fromPlanter, 0);
  assert.equal(fromClean, 200);

  // 同じ皿の中でも、前によく置いていた場所は避ける。
  const spots = [0, 0, 0];
  for (let seed = 1; seed <= 300; seed++) {
    const { state, rng } = table([0, 0, 0]);
    state.habits = [[2, 0, 0, 0], [0, 6, 0, 0], [0, 6, 0, 0]]; // どちらも、いつも左に入れる
    challenge(state, rng, 4, [true, true]);
    eatOwn(state, rng);
    spots[game.bot(state, 0, mulberry32(seed)).slot]++;
  }
  assert.equal(spots[0], 0, `左は選ばない: ${spots}`);
});

test('takopa: CPU 同士で最後まで進み、宣言はいつもルールどおり', () => {
  for (const n of [3, 4, 5, 6]) {
    for (let g = 0; g < 30; g++) {
      const rng = mulberry32(g * 7 + n);
      const state = game.setup({ n, rng });
      let guard = 0;
      while (!state.over) {
        assert.ok(++guard < 5000);
        const seat = game.pending(state)[0];
        game.act(state, seat, game.bot(state, seat, rng), rng);
      }
      assert.equal(state.round, ROUNDS_BY_PLAYERS[n]);
      assert.equal(state.result.scores.length, n);
      assert.ok(state.log.length <= SLOTS * n);
    }
  }
});
