// ロシアンたこパ — わさび入りを仕込み、「何個食べられるか」を宣言し合うブラフゲーム (3〜6人)
//
// 1. 仕込み: 全員が同時に、たこ焼き3個の皿をこっそり用意する。わさび入りは0個か1個 (どこに置くかも決める)。
// 2. 宣言: 親から順に「◯個食べられる」と数を上げるか、パスする。最後まで残った人が挑戦者。
// 3. 賭け: 挑戦者以外の全員が、同時にこっそり「成功 / 失敗」に賭ける。
// 4. 挑戦: まず自分の皿を食べ、足りないぶんは他の人の皿から1個ずつ食べる。どの皿の、どの1個を食べるかは自由。
//    食べきれば宣言した数が得点。わさびに当たると、宣言した数だけ失点する。
//
// わさびを食べさせた人への加点はない。仕込む得は、相手を失点させることと、「失敗」に賭けて当てること。
// (前は、食べさせた人に「挑戦者がそこまでに食べた数」が入り、皿は手前から順に食べる決まりだった。
//  その形だと、CPU 相手に「いつも手前に入れる」だけで勝率が 3人 91%・4人 85%・6人 47% になった。
//  人どうしでは宣言が3個以上から始まるので、奥に入れて自分が2個食べられる利点もなく、手前に入れるのが常に得だった。)

import { assert, makeResult } from './common.js';
import { randInt } from '../rng.js';

export const meta = {
  id: 'takopa',
  name: 'ロシアンたこパ',
  emoji: '🐙',
  tagline: 'わさび入りはどの皿の、どの1個？ 宣言した数だけ食べきれるか',
  minPlayers: 3,
  maxPlayers: 6,
  time: '10分',
  tags: ['わいわい', 'ブラフ', '読み合い'],
};

export const SLOTS = 3;
// 宣言した数が、そのまま賭け金になる: 成功すれば +宣言した数、失敗すれば −宣言した数。
// 賭け: 「成功」を当てると +3点、「失敗」を当てると宣言した数の半分 (切り上げ)。
// (どちらも +1点だったときは、ほぼ全員が「成功」に賭けて差がつかなかった。)
export const RULES = { betSuccess: 3, betFail: 'half' };
// 親が全員に同じ回数まわるようにする。
export const ROUNDS_BY_PLAYERS = { 3: 6, 4: 8, 5: 5, 6: 6 };

const fill = (n, value) => new Array(n).fill(value);

function startRound(state) {
  state.phase = 'setup'; // setup: 仕込み / bid: 宣言 / bet: 賭け / eat: 挑戦 / result: 結果を見る
  state.choices = fill(state.n, null); // 0 = わさびなし, 1〜3 = わさびを入れる位置
  state.plates = null; // 席ごとの皿。true がわさび入り
  state.bid = null; // { seat, amount }
  state.passed = fill(state.n, false);
  state.calls = []; // 宣言とパスの流れ
  state.turn = -1;
  state.challenger = -1;
  state.need = 0;
  state.bets = fill(state.n, null); // true: 成功 / false: 失敗
  state.eaten = Array.from({ length: state.n }, () => fill(SLOTS, false)); // 皿ごとに、どの1個が食べられたか
  state.log = []; // 食べた順 { plate, slot, wasabi }
  state.outcome = null;
}

export function setup({ n, rng }) {
  const state = {
    n,
    rules: { ...RULES },
    round: 1,
    maxRounds: ROUNDS_BY_PLAYERS[n],
    dealer: randInt(rng, n),
    points: fill(n, 0),
    wins: fill(n, 0), // 挑戦に成功した回数
    traps: fill(n, 0), // わさびを食べさせた回数
    hits: fill(n, 0), // 賭けを当てた回数
    // これまでの仕込み方 (席ごとに [なし, 1番目, 2番目, 3番目] の回数)。ラウンドの終わりに皿が全部ひらくので、全員が知っている。
    habits: Array.from({ length: n }, () => fill(SLOTS + 1, 0)),
    over: false,
    result: null,
  };
  startRound(state);
  return state;
}

export const maxBid = (state) => SLOTS * state.n;
export const eatenCount = (state, plate) => state.eaten[plate].filter(Boolean).length;

function nextActive(state, from) {
  for (let step = 1; step <= state.n; step++) {
    const seat = (from + step) % state.n;
    if (!state.passed[seat]) return seat;
  }
  return from;
}

function endBidding(state) {
  state.challenger = state.bid.seat;
  state.need = state.bid.amount;
  state.turn = -1;
  state.phase = 'bet';
}

export function act(state, seat, action) {
  assert(!state.over, 'ゲームは終了しています');
  assert(seat >= 0 && seat < state.n, '観戦中は操作できません');
  assert(action && typeof action.type === 'string', '不明な操作です');

  switch (action.type) {
    case 'next': {
      assert(state.phase === 'result', 'まだ次のラウンドには進めません');
      state.round++;
      state.dealer = (state.dealer + 1) % state.n;
      startRound(state);
      return;
    }
    case 'plate': {
      assert(state.phase === 'setup', 'いまは仕込めません');
      const { slot } = action;
      assert(Number.isInteger(slot) && slot >= 0 && slot <= SLOTS, 'わさびを入れる場所を選んでください');
      // 全員がそろうまでは選び直せる。
      state.choices[seat] = slot;
      if (state.choices.every((choice) => choice !== null)) {
        state.plates = state.choices.map((choice) => Array.from({ length: SLOTS }, (_, k) => choice === k + 1));
        state.phase = 'bid';
        state.turn = state.dealer;
      }
      return;
    }
    case 'bid': {
      assert(state.phase === 'bid', 'いまは宣言できません');
      assert(seat === state.turn, 'あなたの番ではありません');
      const { amount } = action;
      const lowest = (state.bid?.amount ?? 0) + 1;
      assert(Number.isInteger(amount) && amount >= lowest && amount <= maxBid(state), 'いまの宣言より多い数を言ってください');
      state.bid = { seat, amount };
      state.calls.push({ seat, amount });
      const next = nextActive(state, seat);
      // 全部食べると言ったら、それ以上はないので打ち切る。
      if (amount === maxBid(state) || next === seat) endBidding(state);
      else state.turn = next;
      return;
    }
    case 'pass': {
      assert(state.phase === 'bid', 'いまはパスできません');
      assert(seat === state.turn, 'あなたの番ではありません');
      assert(state.bid !== null, '親は最初の宣言をしなければなりません');
      state.passed[seat] = true;
      state.calls.push({ seat, pass: true });
      const active = state.passed.filter((out) => !out).length;
      if (active === 1) endBidding(state);
      else state.turn = nextActive(state, seat);
      return;
    }
    case 'bet': {
      assert(state.phase === 'bet', 'いまは賭けられません');
      assert(seat !== state.challenger, '挑戦する人は賭けません');
      assert(typeof action.success === 'boolean', '「成功」か「失敗」を選んでください');
      // 全員がそろうまでは選び直せる。
      state.bets[seat] = action.success;
      const waiting = state.bets.some((bet, s) => s !== state.challenger && bet === null);
      if (!waiting) state.phase = 'eat';
      return;
    }
    case 'eat': {
      assert(state.phase === 'eat', 'いまは食べられません');
      assert(seat === state.challenger, '挑戦しているのは別の人です');
      const { plate, slot } = action;
      assert(Number.isInteger(plate) && plate >= 0 && plate < state.n, 'どの皿から食べるかを選んでください');
      assert(Number.isInteger(slot) && slot >= 0 && slot < SLOTS, 'どの1個を食べるかを選んでください');
      // まず自分の皿。宣言が3個以上なら、自分の皿は全部食べることになる。
      if (eatenCount(state, seat) < Math.min(SLOTS, state.need)) assert(plate === seat, 'まず自分の皿から食べます');
      else assert(plate !== seat, '自分の皿は、もう食べ終わりました');
      assert(!state.eaten[plate][slot], 'それはもう食べました');
      const wasabi = state.plates[plate][slot];
      state.eaten[plate][slot] = true;
      state.log.push({ plate, slot, wasabi });
      if (wasabi) settle(state, false, plate);
      else if (state.log.length === state.need) settle(state, true, -1);
      return;
    }
    default:
      assert(false, '不明な操作です');
  }
}

/** 「失敗」に賭けて当てたときの得点。 */
export function failPrize(state) {
  return state.rules.betFail === 'half' ? Math.ceil(state.need / 2) : state.rules.betFail;
}

function settle(state, success, hit) {
  const c = state.challenger;
  const gains = fill(state.n, 0);
  if (success) {
    gains[c] += state.need;
    state.wins[c]++;
  } else {
    gains[c] -= state.need;
    // 食べさせた人への加点はない (回数だけ数えておく)。
    if (hit !== c) state.traps[hit]++;
  }
  const right = state.bets.map((bet, s) => s !== c && bet === success);
  const prize = success ? state.rules.betSuccess : failPrize(state);
  for (let s = 0; s < state.n; s++) {
    if (right[s]) {
      gains[s] += prize;
      state.hits[s]++;
    }
  }
  for (let s = 0; s < state.n; s++) {
    state.points[s] += gains[s];
    state.habits[s][state.choices[s]]++;
  }
  state.outcome = { success, hit, gains };

  if (state.round < state.maxRounds) {
    state.phase = 'result';
    return;
  }
  state.phase = 'over';
  state.over = true;
  // 同点なら、挑戦に成功した回数が多い人を上にする。
  state.result = makeResult(state.points.slice(), {
    unit: '点',
    detail: { wins: state.wins.slice(), traps: state.traps.slice(), hits: state.hits.slice() },
    tiebreak: state.wins.slice(),
  });
}

export function view(state, seat) {
  const mine = seat >= 0 && seat < state.n;
  const open = state.phase === 'result' || state.over;
  return {
    n: state.n,
    slots: SLOTS,
    maxBid: maxBid(state),
    rules: state.rules,
    failPrize: state.need > 0 ? failPrize(state) : 0,
    round: state.round,
    maxRounds: state.maxRounds,
    dealer: state.dealer,
    phase: state.phase,
    ready: state.choices.map((choice) => choice !== null),
    myChoice: mine ? state.choices[seat] : null,
    // 皿の中身は、食べられた分と自分の皿だけが見える。結果の場面では全部ひらく。
    plates: state.plates
      ? state.plates.map((plate, s) => plate.map((wasabi, k) => (open || s === seat || state.eaten[s][k] ? (wasabi ? 'wasabi' : 'safe') : null)))
      : null,
    bid: state.bid,
    passed: state.passed,
    calls: state.calls,
    turn: state.turn,
    challenger: state.challenger,
    need: state.need,
    // だれが賭け終えたかだけを見せる。中身は結果まで本人にしか見せない。
    betDone: state.bets.map((bet) => bet !== null),
    myBet: mine ? state.bets[seat] : null,
    bets: open ? state.bets : null,
    eaten: state.eaten,
    log: state.log,
    outcome: state.outcome,
    points: state.points,
    wins: state.wins,
    traps: state.traps,
    hits: state.hits,
    habits: state.habits,
    over: state.over,
    result: state.result,
  };
}

export function pending(state) {
  if (state.over) return [];
  const everyone = Array.from({ length: state.n }, (_, s) => s);
  if (state.phase === 'setup') return everyone.filter((s) => state.choices[s] === null);
  if (state.phase === 'bid') return [state.turn];
  if (state.phase === 'bet') return everyone.filter((s) => s !== state.challenger && state.bets[s] === null);
  if (state.phase === 'eat') return [state.challenger];
  return everyone;
}

// ---- CPU -------------------------------------------------------------------
//
// ほかの人の皿について「どの1個がわさびでありそうか」を、宣言のしかた・これまでの仕込み方・
// すでに食べられた分から見積もる。

// わさびを入れた人は、自分の皿を2個までしか安全に食べられない。
const SAFE_WITH_WASABI = SLOTS - 1;
// わさびを入れた人が、それでも3個以上を宣言している (はったり) 見込み。
const BLUFF = 0.5;
// わさびを入れる人の割合の、最初の見込み。その人のこれまでの仕込み方で、少しずつ直す。
const PLANT_PRIOR = 0.4;
const PRIOR_WEIGHT = 3;
const HABIT_WEIGHT = 1.5; // 前に置いた場所を、どのくらい疑うか

/** その人がこのラウンドで宣言した、いちばん大きい数。 */
function claimOf(state, seat) {
  let best = 0;
  for (const call of state.calls) if (call.seat === seat && !call.pass) best = Math.max(best, call.amount);
  return best;
}

/** viewer から見た、皿ごとの「その1個がわさびである見込み」[1番目, 2番目, 3番目]。食べられた1個は 0。 */
function beliefs(state, viewer) {
  return state.plates.map((plate, j) => {
    if (j === viewer) return plate.map((wasabi, k) => (wasabi && !state.eaten[j][k] ? 1 : 0));
    const habit = state.habits[j];
    const rounds = habit.reduce((a, b) => a + b, 0);
    const plant = (PLANT_PRIOR * PRIOR_WEIGHT + rounds - habit[0]) / (PRIOR_WEIGHT + rounds);
    const claim = claimOf(state, j);
    // 自分の皿の分だけで宣言できるのに、すぐパスした人は少しあやしい。
    const shy = state.passed[j] && claim < SLOTS;
    const none = (1 - plant) * (shy ? 0.6 : 1);
    const some = plant * (claim > SAFE_WITH_WASABI ? BLUFF : 1);
    const spots = plate.map((_, k) => 1 + HABIT_WEIGHT * habit[k + 1]);
    const total = spots.reduce((a, b) => a + b, 0);
    // 食べられて安全だった1個は、候補から外す。
    const odds = spots.map((weight, k) => (state.eaten[j][k] ? 0 : (some * weight) / total));
    const all = none + odds.reduce((a, b) => a + b, 0);
    return odds.map((value) => value / (all || 1));
  });
}

/** plate の皿から、あやしくない順に depth 個食べたときに、わさびに当たる見込み。 */
function badness(state, belief, plate, depth) {
  const open = belief[plate].filter((_, k) => !state.eaten[plate][k]).sort((a, b) => a - b);
  let bad = 0;
  for (let i = 0; i < Math.min(depth, open.length); i++) bad += open[i];
  return bad;
}

/** seat が、ほかの人の皿からあと extra 個食べるときの、いちばん安全な食べ方の成功率。 */
function bestOdds(state, seat, belief, extra) {
  const others = Array.from({ length: state.n }, (_, s) => s).filter((s) => s !== seat);
  const room = others.reduce((sum, s) => sum + SLOTS - eatenCount(state, s), 0);
  if (extra > room) return 0;
  let best = 0;
  const walk = (index, left, safe) => {
    if (safe <= best) return;
    if (index === others.length) {
      if (left === 0) best = safe;
      return;
    }
    const plate = others[index];
    for (let depth = Math.min(SLOTS - eatenCount(state, plate), left); depth >= 0; depth--) {
      walk(index + 1, left - depth, safe * (1 - badness(state, belief, plate, depth)));
    }
  };
  walk(0, extra, 1);
  return best;
}

function botPlate(state, seat, rng) {
  // 親は最初に宣言しなければならないので、仕込むのはひかえめにする。置く場所は、読まれないようにでたらめ。
  if (rng() > (seat === state.dealer ? 0.25 : 0.42)) return { type: 'plate', slot: 0 };
  return { type: 'plate', slot: 1 + randInt(rng, SLOTS) };
}

function botBid(state, seat, rng) {
  const current = state.bid?.amount ?? 0;
  const planted = state.plates[seat].includes(true);
  const belief = beliefs(state, seat);
  const rivals = state.passed.filter((out, s) => !out && s !== seat).length;

  // 本当に食べきれそうな、いちばん大きい数。
  let honest = planted ? SAFE_WITH_WASABI : SLOTS;
  if (!planted) {
    const nerve = 0.68 + rng() * 0.2; // 失敗すると同じだけ失うので、五分より分がよくないと上げない
    for (let target = SLOTS + 1; target <= maxBid(state); target++) {
      const odds = bestOdds(state, seat, belief, target - SLOTS);
      if (odds < nerve) break;
      honest = target;
    }
  }
  if (current < honest) {
    // たいていは1つずつ上げる。ときどき思いきって飛ばす。
    const amount = rng() < 0.7 ? current + 1 : current + 1 + randInt(rng, honest - current);
    return { type: 'bid', amount };
  }
  if (state.bid === null) return { type: 'bid', amount: 1 }; // 親は言うしかない
  // はったり: わさびを入れているのに、平気な顔で上げる。競っている人が多いほど、押しつけやすい。
  // 自分の皿の分 (3個) までは、入れていない人と同じように言っておかないと、すぐにばれる。
  if (planted) {
    const crowd = Math.min(3, rivals);
    let nerve = 0;
    if (current + 1 <= SLOTS) nerve = [0, 0.25, 0.55, 0.6][crowd];
    else if (current + 1 <= SLOTS + 2) nerve = [0, 0.05, 0.25, 0.3][crowd];
    if (rng() < nerve) return { type: 'bid', amount: current + 1 };
  }
  return { type: 'pass' };
}

function botBet(state, seat, rng) {
  const c = state.challenger;
  const belief = beliefs(state, seat);
  // 挑戦者が自分の皿で自滅する見込み (3個以上の宣言なら、自分の皿は全部食べる)。
  let odds = state.need >= SLOTS ? 1 - belief[c].reduce((a, b) => a + b, 0) : 1;
  const extra = state.need - SLOTS;
  if (extra > 0) {
    const mine = state.plates[seat].includes(true); // 自分がわさびを入れているか
    const others = Array.from({ length: state.n }, (_, s) => s).filter((s) => s !== c && !(mine && s === seat));
    if (others.length > 0) {
      const density = others.reduce((sum, s) => sum + belief[s].reduce((a, b) => a + b, 0), 0) / (others.length * SLOTS);
      // 挑戦者は読んで選ぶので、でたらめに食べるよりは当たりにくい。
      odds *= (1 - density * 0.5) ** extra;
    }
    if (mine) {
      // 自分の皿から食べられる数の見込みから、わさびに当たる見込みを出す。早くパスして疑われていそうなら、避けられやすい。
      const fromMine = Math.min(SLOTS, extra / (state.n - 1));
      const trusted = claimOf(state, seat) > SAFE_WITH_WASABI ? 1 : 0.55;
      odds *= 1 - Math.min(0.95, fromMine / SLOTS + 0.1) * trusted;
    }
  }
  // 当てたときの得点がちがうなら、見込みの低い方でも賭ける値うちがある。
  const guess = Math.min(1, Math.max(0, odds + (rng() - 0.5) * 0.2));
  return { type: 'bet', success: guess * state.rules.betSuccess >= (1 - guess) * failPrize(state) };
}

function botEat(state, seat, rng) {
  if (eatenCount(state, seat) < Math.min(SLOTS, state.need)) {
    // 自分の皿は、安全な1個から。残りがわさびだけなら、食べるしかない。
    const open = [0, 1, 2].filter((k) => !state.eaten[seat][k]);
    return { type: 'eat', plate: seat, slot: open.find((k) => !state.plates[seat][k]) ?? open[0] };
  }
  const belief = beliefs(state, seat);
  let best = null;
  let bestRisk = Infinity;
  for (let plate = 0; plate < state.n; plate++) {
    if (plate === seat) continue;
    for (let slot = 0; slot < SLOTS; slot++) {
      if (state.eaten[plate][slot]) continue;
      const risk = belief[plate][slot] + rng() * 0.03;
      if (risk < bestRisk) {
        bestRisk = risk;
        best = { type: 'eat', plate, slot };
      }
    }
  }
  return best;
}

export function bot(state, seat, rng) {
  if (state.phase === 'result') return { type: 'next' };
  if (state.phase === 'setup') return botPlate(state, seat, rng);
  if (state.phase === 'bid') return botBid(state, seat, rng);
  if (state.phase === 'bet') return botBet(state, seat, rng);
  if (state.phase === 'eat') return botEat(state, seat, rng);
  return null;
}
