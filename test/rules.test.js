// Plays whole hands of Skat with the game's own engine and bots, and checks every deal,
// bid, card and score against a second, independent statement of the rules below.
const { load } = require('./harness'); const assert = require('assert');
// usage: node test/rules.test.js [--rare] [hands] [path to the game's html]
const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const N = +(args.find(a => /^\d+$/.test(a)) || 1500);
const file = args.find(a => !/^\d+$/.test(a)) || require('path').join(__dirname, '..', 'index.html');
// --rare: the bot in the human seat also plays hand games, Null variants and announcements
const COVER = process.argv.includes('--rare');
const BRIEF = true;
const { run, ctx } = load(file);
const SkatGame = run('SkatGame'), RuleBasedBot = run('RuleBasedBot'), BID_VALUES = run('BID_VALUES'), Card = run('Card');

// ----- an independent statement of the rules -----
const JACKS = ['clubs', 'spades', 'hearts', 'diamonds'];
const isNull = g => g.startsWith('null');
const isTrump = (c, g, t) => !isNull(g) && (c.rank === 'J' || (g === 'suit' && c.suit === t));
const suitOf = (c, g, t) => isTrump(c, g, t) ? 'T' : c.suit;
const power = (c, g, t) => { // higher wins within the same suit
  if (isNull(g)) return ['7', '8', '9', '10', 'J', 'Q', 'K', 'A'].indexOf(c.rank);
  if (c.rank === 'J') return 100 - JACKS.indexOf(c.suit);
  return ['7', '8', '9', 'Q', 'K', '10', 'A'].indexOf(c.rank);
};
const legal = (hand, trick, g, t) => { if (!trick.length) return hand; const led = suitOf(trick[0].card, g, t); const f = hand.filter(c => suitOf(c, g, t) === led); return f.length ? f : hand; };
const winnerOf = (trick, g, t) => { let best = trick[0]; const led = suitOf(best.card, g, t); for (const x of trick.slice(1)) { const s = suitOf(x.card, g, t), bs = suitOf(best.card, g, t); if (s === bs ? power(x.card, g, t) > power(best.card, g, t) : s === 'T') best = x; } return best.player; };
const matadors = (cards, g, t) => { const seq = JACKS.map(s => s + '_J').concat(g === 'suit' ? ['A', '10', 'K', 'Q', '9', '8', '7'].map(r => t + '_' + r) : []); const has = id => cards.some(c => c.id === id); const first = has(seq[0]); let n = 0; for (const id of seq) { if (has(id) === first) n++; else break; } return n; };
const BASE = { diamonds: 9, hearts: 10, spades: 11, clubs: 12 };
const NULLV = { null: 23, null_hand: 35, null_ouvert: 46, null_ouvert_hand: 59 };

function makeUI(bot) { // the "human" seat is played by a bot
  return { renderAll() {}, renderStatusBar() {},
    askBid: (pid, cur, isResp) => bot.decideBid(game.players[pid].hand, cur, isResp),
    askBidResponse: async (pid, cur) => (await bot.decideBid(game.players[pid].hand, cur, true)) > 0,
    askFinalBid: async pid => (await bot.decideBid(game.players[pid].hand, 0, false)) >= 18,
    askPickupSkat: (pid) => COVER && Math.random() < 0.3 ? false : bot.decidePickupSkat(game.players[pid].hand),
    askSkatExchange: async (pid, hand, skat) => { const plan = bot.chooseGame([...hand, ...skat], game.highBid); return bot.decideSkatExchange(hand, skat, plan.type, plan.trumpSuit); },
    askDeclareGame: async (pid, hand, isHand) => {
      const d = { ...(await bot.declareGame(hand, { bid: game.highBid, isHand, skat: isHand ? null : game.skat })) };
      if (!COVER) return d;
      const r = Math.random();   // try the rarer declarations a person can make
      if (r < 0.15) return { type: isHand ? (r < 0.07 ? 'null_ouvert_hand' : 'null_hand') : (r < 0.07 ? 'null_ouvert' : 'null'), trumpSuit: null };
      if (isHand && !d.type.startsWith('null') && r < 0.6) { d.schneiderAnnounced = true; if (r < 0.35) d.schwarzAnnounced = true; if (r < 0.25) d.ouvert = true; }
      return d; },
    askPlayCard: (pid, hand, legalMoves, trick, g, t) => bot.playCard(hand, trick, g, t, game.declarer, pid, game.players),
    askKontra: async () => false, askRe: async () => false, showAllPassedDialog: async () => {} };
}
let game;
const tally = { hands: 0, ramsch: 0, suit: 0, grand: 0, null: 0, hand: 0, won: 0, overbid: 0, schneiderAnn: 0, bidTotal: 0, declBySeat: [0, 0, 0], wonBy: { suit: 0, grand: 0, null: 0 }, errors: {} };
const note = (k) => { tally.errors[k] = (tally.errors[k] || 0) + 1; };

(async () => {
  game = new SkatGame();
  const me = new RuleBasedBot(0, 'Me', 'hard', 'bruno'); const ui = makeUI(me);
  let bids = [], plays = [];
  game.bus.on('bid_made', e => bids.push(e.value));
  game.bus.on('awaiting_play', e => { plays.push({ player: e.player, hand: game.players[e.player].hand.slice(), trick: game.currentTrick.slice(), legalIds: e.legalMoves }); });
  for (let h = 0; h < N; h++) {
    bids = []; plays = [];
    game.startNewHand();
    const all = [...game.players.flatMap(p => p.hand), ...game.skat];
    assert.strictEqual(new Set(all.map(c => c.id)).size, 32); assert.strictEqual(game.players.map(p => p.hand.length).join(), '10,10,10');
    const dealt = game.players.map(p => p.hand.slice()), skat0 = game.skat.slice();
    if (me.tracker) me.tracker.reset();
    await game.runBidding(ui);
    for (let i = 0; i < bids.length; i++) { if (!BID_VALUES.includes(bids[i])) note('bid not a valid value: ' + bids[i]); if (i && bids[i] <= bids[i - 1]) note('bid did not increase'); }
    if (!game.isRamsch) { if (game.highBid < 18) note('declarer with bid under 18'); if (bids.length && game.highBid !== Math.max(...bids)) note('high bid is not the last bid'); }
    await game.handleSkatAndDeclare(ui);
    const g = game.gameType, t = game.trumpSuit;
    if (!game.isRamsch) {
      const d = game.players[game.declarer];
      assert.strictEqual(d.hand.length, 10, 'declarer hand size'); assert.strictEqual(game.skat.length, 2);
      const after = [...game.players.flatMap(p => p.hand), ...game.skat]; assert.strictEqual(new Set(after.map(c => c.id)).size, 32, 'cards after exchange');
      if (!['suit', 'grand', 'null', 'null_hand', 'null_ouvert', 'null_ouvert_hand'].includes(g)) note('unknown game type ' + g);
      if (g === 'suit' && !BASE[t]) note('suit game without a trump suit');
      if (game.isHand && (d.hand.some(c => !dealt[game.declarer].includes(c)))) note('hand game but cards changed');
      if ((g === 'null_hand' || g === 'null_ouvert_hand') !== (isNull(g) && game.isHand)) note('null hand flag mismatch: ' + g + ' isHand=' + game.isHand);
      if ((game.schneiderAnnounced || game.schwarzAnnounced) && !game.isHand) note('announcement without a hand game');
      if (game.schwarzAnnounced && !game.schneiderAnnounced) note('schwarz announced without schneider');
      if (game.ouvert && !isNull(g) && !(game.isHand && game.schwarzAnnounced)) note('ouvert without hand and schwarz announced');
    }
    const declCards = game.isRamsch ? [] : [...game.players[game.declarer].hand, ...game.skat];
    await game.playAllTricks(ui);
    // every play was legal and every trick went to the right player
    for (const pl of plays) { const want = legal(pl.hand, pl.trick, g, t).map(c => c.id).sort().join(); if (want !== pl.legalIds.slice().sort().join()) note('legal move list differs'); }
    let tricks = 0, pts = 0;
    for (const p of game.players) for (const tr of p.tricksWon) { tricks++; if (winnerOf(tr, g, t) !== p.id) note('trick awarded to the wrong player'); pts += tr.reduce((s, x) => s + x.card.points, 0); const pos = plays.filter(q => q.trick.length === 0); }
    for (const p of game.players) for (const tr of p.tricksWon) for (let i = 0; i < 3; i++) { const pl = plays.find(q => q.player === tr[i].player && q.hand.some(c => c.id === tr[i].card.id) && q.trick.length === i && q.trick.every((x, k) => x.card.id === tr[k].card.id)); if (!pl) note('could not match a play'); else if (!pl.legalIds.includes(tr[i].card.id)) note('illegal card played'); }
    const before = game.players.map(p => p.score);
    const res = game.scoreHand();
    tally.hands++;
    if (game.isRamsch) { tally.ramsch++; if (tricks !== 10) note('ramsch not played out'); continue; }
    const d = game.players[game.declarer]; tally.declBySeat[game.declarer]++; tally.bidTotal += game.highBid;
    tally[isNull(g) ? 'null' : g]++; if (game.isHand) tally.hand++; if (game.schneiderAnnounced) tally.schneiderAnn++;
    // score it again from scratch
    const dTricks = d.tricksWon.length, skatPts = game.skat.reduce((s, c) => s + c.points, 0);
    const dPts = d.tricksWon.flat().reduce((s, x) => s + x.card.points, 0) + (isNull(g) ? 0 : skatPts);
    let value, won;
    if (isNull(g)) { value = NULLV[g]; won = dTricks === 0; if (tricks !== 10 && won) note('null stopped early without the declarer taking a trick'); }
    else {
      if (tricks !== 10) note('game not played out'); if (pts + skatPts !== 120) note('card points do not add up to 120');
      const schneider = dPts >= 90 || dPts <= 30 || game.schneiderAnnounced, schwarz = dTricks === 10 || dTricks === 0 || game.schwarzAnnounced;
      const mult = matadors(declCards, g, t) + 1 + (game.isHand ? 1 : 0) + (schneider || schwarz ? 1 : 0) + (game.schneiderAnnounced ? 1 : 0) + (schwarz ? 1 : 0) + (game.schwarzAnnounced ? 1 : 0) + (game.ouvert ? 1 : 0);
      value = (g === 'grand' ? 24 : BASE[t]) * mult;
      won = dPts >= 61 && (!game.schneiderAnnounced || dPts >= 90) && (!game.schwarzAnnounced || dTricks === 10);
    }
    let overbid = value < game.highBid; if (overbid) { won = false; if (!isNull(g)) { const b = g === 'grand' ? 24 : BASE[t]; value = b * Math.ceil(game.highBid / b); } }
    const want = won ? value : -2 * value;
    if (res.declarerPoints !== dPts && !isNull(g)) note('declarer points differ');
    if (res.won !== won) note(`won flag differs (${g}, ann=${game.schneiderAnnounced})`);
    if (d.score - before[game.declarer] !== want) note(`score differs: got ${d.score - before[game.declarer]}, expected ${want} (${g} hand=${game.isHand} ann=${game.schneiderAnnounced}/${game.schwarzAnnounced} tricks=${dTricks} pts=${dPts} bid=${game.highBid})`);
    if (won) { tally.won++; tally.wonBy[isNull(g) ? 'null' : g]++; } if (overbid) tally.overbid++;
  }
  const played = tally.hands - tally.ramsch;
  if (BRIEF) console.log(`suit>=${run('BOT_THRESHOLDS.suit')} grand>=${run('BOT_THRESHOLDS.grand')}  played ${played}/${tally.hands} (ramsch ${tally.ramsch})  suit ${tally.suit} grand ${tally.grand} null ${tally.null} hand ${tally.hand}  declarer wins ${(tally.won / played * 100).toFixed(1)}%  [suit ${(tally.wonBy.suit / tally.suit * 100).toFixed(0)}% grand ${(tally.wonBy.grand / Math.max(1, tally.grand) * 100).toFixed(0)}% null ${(tally.wonBy.null / Math.max(1, tally.null) * 100).toFixed(0)}%]  overbid ${tally.overbid}  seats ${tally.declBySeat}  errors ${JSON.stringify(tally.errors)}`);
  else console.log(JSON.stringify({ ...tally, declarerWinRate: (tally.won / played * 100).toFixed(1) + '%', avgBid: (tally.bidTotal / played).toFixed(1) }, null, 1));
  assert.deepStrictEqual(tally.errors, {}, 'the game and the independent rules disagree');
  if (!COVER) {
    const rate = tally.won / played;
    assert(played / tally.hands > 0.5, 'bots should bid on most deals');
    assert(rate > 0.62 && rate < 0.92, 'declarers should win most of their games but not all: ' + rate);
    assert(tally.overbid / played < 0.02, 'bots should almost never overbid');
  } else assert(tally.null > 10 && tally.schneiderAnn > 5, 'rare declarations were exercised');
  console.log('skat ok');
})().catch(e => { console.error('FAIL', e.stack.split('\n').slice(0, 4).join('\n')); process.exit(1); });
