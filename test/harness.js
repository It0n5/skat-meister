// Loads the game's script (everything except the page start-up) into a sandbox with a
// stand-in for the page, so the rules can be exercised without a browser.
const fs = require('fs'), vm = require('vm');
function load(file) {
  const html = fs.readFileSync(file, 'utf8');
  let js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  js = js.slice(0, js.indexOf('// ─── MAIN GAME LOOP'));
  const el = () => new Proxy(function () {}, { get: (t, k) => k === 'style' || k === 'classList' || k === 'dataset' ? el() : k === 'children' ? [] : k === Symbol.toPrimitive ? () => '' : el(), set: () => true, apply: () => el() });
  const store = {};
  const ctx = vm.createContext({ console: { log() {}, warn() {}, error: console.error }, setTimeout, clearTimeout, setInterval() {}, clearInterval() {}, Math, JSON, Promise, Date, Number, String, Object, Array, Set, Map, Symbol, Error,
    document: { getElementById: () => el(), querySelector: () => el(), querySelectorAll: () => [], createElement: () => el(), addEventListener: () => {}, removeEventListener: () => {}, body: el(), documentElement: el() },
    window: {}, navigator: { userAgent: 'node' }, location: { protocol: 'file:', hostname: '', origin: 'null', href: 'file:///x' },
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } }, requestAnimationFrame: () => {}, AbortSignal: { timeout: () => undefined }, AbortController: class { constructor() { this.signal = {}; } abort() {} }, fetch: async () => { throw new Error('no network'); },
    MutationObserver: class { observe() {} }, URL, Blob: class {}, FileReader: class {}, Image: class {}, Audio: class { play() { return Promise.resolve(); } } });
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.runInContext(js, ctx, { filename: 'skat-meister.js' });
  vm.runInContext('sleep = () => Promise.resolve();', ctx);
  return { ctx, run: code => vm.runInContext(code, ctx), store };
}
module.exports = { load };
