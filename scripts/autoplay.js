// Долгий автопрогон (Б9). Только dev. В консоли страницы:
//   await import('/scripts/autoplay.js'); window.B.run({ runs: 2, maxMin: 32 })
// Бот сам жмёт все окна, маг ходит кругами и не умирает. Итог — в window.B (errs, samples, modals, shops).
const g = window.__game;
const B = (window.B = { errs: [], samples: [], modals: {}, shops: [], runs: [], stop: false, done: false, run: null });
const log = (m, e) => {
  const k = m + ' | ' + String((e && e.stack) || e).split('\n').slice(0, 5).join(' / ').slice(0, 700);
  const f = B.errs.find((x) => x.k === k);
  if (f) f.n++; else B.errs.push({ k, n: 1, t: Math.round(window.W?.time || 0), run: B.runs.length });
};
addEventListener('error', (e) => log('error', e.error || e.message));
addEventListener('unhandledrejection', (e) => log('reject', e.reason));
const ce = console.error;
console.error = (...a) => { log('console', a.map(String).join(' ')); ce(...a); };

const ch = new MessageChannel(); let res;
ch.port1.onmessage = () => res();
const yieldNow = () => new Promise((r) => { res = r; ch.port2.postMessage(0); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
const rnd = (a) => a[(Math.random() * a.length) | 0];
const sc = () => g.scene.getScene('game');

async function handle() {
  const ms = qa('#ui .modal'); if (!ms.length) return false;
  const m = ms[ms.length - 1], key = m.className;
  B.modals[key] = (B.modals[key] || 0) + 1;
  if (key.includes('shop') || q('.scard', m)) B.shops.push(+(window.W.time / 60).toFixed(2));
  await wait(320);
  const click = (s) => { const e = rnd(qa(s, m).filter((x) => !x.disabled)); if (e) { e.click(); return true; } return false; };
  if (click('.play') || click('.cd-back')) return true;
  if (q('.clgrid', m)) { rnd(qa('.clgrid > *', m))?.click(); click('.go'); return true; }
  if (click('.rv-yes') || click('.dok') || click('.cont') || click('.resume')) return true;
  if (m.classList.contains('attrpick')) { click('.opt'); click('.ap-learn'); return true; }
  if (m.classList.contains('combos')) { click('.learn'); return true; }
  if (m.classList.contains('levelup')) {
    if (click('.mergebtn:not(.list)') || click('.card')) return true;
  }
  // сундук / торговец / очарование / связь
  const had = click('.ccard, .scard:not(.sold), .ecard:not(.used), .bonditem');
  if (m.isConnected) click('.take:not(.reroll), .buy');
  if (m.isConnected) click('.close');
  if (m.isConnected) {
    log('stuck', key + ' had=' + had + ' ' + m.innerText.slice(0, 200));
    m.remove(); const s = sc(); s.inModal = false; s.paused = false;
  }
  return true;
}

function sample() {
  const s = sc(), W = window.W, types = {};
  for (const o of s.children.list) { const k = o.type + (o.visible ? ':v' : ':h'); types[k] = (types[k] || 0) + 1; }
  const sizes = {};
  for (const n of ['enemies', 'projectiles', 'fx', 'orbs', 'pickups', 'book', 'artifacts']) {
    for (const [k, v] of Object.entries(W[n] || {})) {
      const l = Array.isArray(v) ? v.length : v instanceof Map || v instanceof Set ? v.size : 0;
      if (l > 30) sizes[n + '.' + k] = l;
    }
  }
  for (const [id, sp] of W.book.spells) {
    for (const [k, v] of Object.entries(sp)) {
      const l = Array.isArray(v) ? v.length : v instanceof Map || v instanceof Set ? v.size : 0;
      if (l > 100) sizes[id + '.' + k] = l;
    }
  }
  B.samples.push({
    run: B.runs.length, min: +(W.time / 60).toFixed(1), lvl: W.player.level, kills: W.kills, obj: s.children.length, types,
    tw: s.tweens.getTweens().length, tex: Object.keys(s.textures.list).length, dom: document.getElementsByTagName('*').length,
    heapMB: Math.round(performance.memory?.usedJSHeapSize / 1e6), arts: W.artifacts.owned?.size ?? W.artifacts.owned?.length,
    spells: W.book.spells.size, loop: !!W.waves.loopOn, sizes,
  });
}

// dmgMul — урон ×N, чтобы волны-зачистки в бесконечном режиме не тянулись часами
B.run = async ({ runs = 1, maxMin = 32, dmgMul = 15 } = {}) => {
  B.stop = B.done = false;
  g.loop.stop();
  let now = performance.now(), a = 0, i = 0, next = 0;
  const t0 = performance.now();
  let stepT = 0, steps = 0;
  while (!B.stop && B.runs.length < runs) {
    try {
      await handle();
      const s = sc();
      for (let k = 0; k < 10 && !q('#ui .modal'); k++) {
        const W = window.W;
        if (s.running && W) {
          const E = W.enemies;
          if (!E.__bot) { E.__bot = 1; const d = E.damage.bind(E); E.damage = (e, dmg, ...r) => d(e, dmg * dmgMul, ...r); }
          W.player.hp = W.stats.maxHp;
          W.player.invulnT = Math.max(W.player.invulnT, 0.2);
          a += 0.0012;
          if (s.joy) { s.joy.x = Math.cos(a); s.joy.y = Math.sin(a); }
          if (W.time >= next) { sample(); next = W.time + 120; }
          if (W.time > maxMin * 60) {
            sample();
            B.runs.push({ min: +(W.time / 60).toFixed(1), kills: W.kills, lvl: W.player.level, avgStepMs: +(stepT / steps).toFixed(2) });
            next = 0; stepT = steps = 0;
            if (B.runs.length < runs) s.startRun(); else break;
          }
        }
        now += 50;
        const t = performance.now();
        try { g.step(now, 50); } catch (e) { log('step', e); }
        stepT += performance.now() - t; steps++;
      }
    } catch (e) { log('bot', e); await wait(50); }
    if (++i % 5 === 0) await yieldNow();
  }
  B.done = true; B.wall = Math.round((performance.now() - t0) / 1000);
};
