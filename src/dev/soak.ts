/**
 * Машинный прогон на сбои (только DEV):
 *   await soakItems(['spell:1','combo:5'], 10)   // каждый пункт N секунд: исключения, NaN, ошибки консоли, урон
 *   await soakRun({ zone: 1, cls: 1, min: 12 })  // целый забег: случайные карточки/сундуки/торговец, маг бессмертен
 * Сохранения не трогает: запись в localStorage на время прогона отключена.
 */
import { W } from '../game/World';
import { ORIG_U } from '../config';
import { typeOf } from '../game/Enemies';
import { COMBOS, SPELL_BY_ID } from '../data/spells_data';
import { ART_DATA, SYN_DATA } from '../data/artifacts_data';

const scene = () => (window as any).GAME.scene.scenes[0];
const chan = new MessageChannel(); let wake: (() => void) | null = null;
chan.port1.onmessage = () => { const w = wake; wake = null; w?.(); };
const yieldNow = () => new Promise<void>((r) => { wake = r; chan.port2.postMessage(0); });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function guarded<T>(errs: string[], f: () => Promise<T>): Promise<T> {
  const set = Storage.prototype.setItem, rem = Storage.prototype.removeItem, ce = console.error;
  Storage.prototype.setItem = () => {}; Storage.prototype.removeItem = () => {};
  console.error = (...a: unknown[]) => { errs.push('console: ' + a.map(String).join(' ').slice(0, 200)); };
  const sc = scene(), upd = Object.getPrototypeOf(sc).update;
  sc.update = () => {};   // кадры самой игры стоят — двигаем только мы
  try { return await f(); } finally {
    delete sc.update; void upd;
    Storage.prototype.setItem = set; Storage.prototype.removeItem = rem; console.error = ce;
  }
}
const step = (dt: number, now: { t: number }) => { const sc = scene(); now.t += dt * 1000; Object.getPrototypeOf(sc).update.call(sc, now.t, dt * 1000); sc.events.emit('update', now.t, dt * 1000); };

function badNumbers(): string[] {
  const out: string[] = [], P = W.player;
  for (const [k, v] of Object.entries({ hp: P.hp, x: P.x, y: P.y, xp: P.xp, mana: W.mana })) if (!Number.isFinite(v)) out.push(`маг.${k}=${v}`);
  for (const [k, v] of Object.entries(W.stats)) if (typeof v === 'number' && !Number.isFinite(v)) out.push(`stats.${k}=${v}`);
  for (const e of W.enemies.list) if (e.alive && !(Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.maxHp) && !Number.isNaN(e.hp))) { out.push(`враг ${e.type.uid}: ${e.x},${e.y},${e.hp}`); break; }
  for (const o of scene().children.list) {
    if (!o.visible) continue;
    if (![o.x, o.y, o.scaleX, o.scaleY, o.alpha, o.rotation].every((v: number) => v === undefined || Number.isFinite(v))) { out.push(`картинка ${o.texture?.key ?? o.type}: ${o.x},${o.y},${o.scaleX},${o.alpha}`); break; }
    if (o.texture?.key === '__MISSING') { out.push('нет картинки: ' + o.type + ' ' + o.x); break; }
  }
  return out;
}

export async function soakItems(keys: string[], sec = 10, props: Record<string, number[]> = {}) {
  const errs: string[] = [], rows: { key: string; dmg: number; objs: number; ms: number; err: string[] }[] = [];
  await guarded(errs, async () => {
    const TM = await import('../game/TestMode');
    for (const key of keys) {
      const sc = scene(), my: string[] = []; errs.length = 0;
      let dmg = 0, worst = 0;
      try {
        sc.testQ = []; sc.startRun(key.split('+')[0]);
        TM.startTestItem(key.split('+')[0]);
        for (const p of props[key] ?? []) { // свойство заклинания, как при выборе карточки
          const oid = Number(key.split('+')[0].split(':')[1]), sp = W.book.spells.get(SPELL_BY_ID[oid]?.key ?? '');
          if (sp) { sp.attrs.add(String(p)); sp.onChange(); }
        }
        W.zone.update = key.startsWith('area:') ? W.zone.update : () => {};
        const od = W.enemies.damage.bind(W.enemies);
        W.enemies.damage = ((e: any, a: number, ...r: any[]) => { if (Number.isNaN(a)) my.push('урон NaN от ' + r[2]); const h = e.hp; const q = (od as any)(e, a, ...r); if (Number.isFinite(h) && h > e.hp) dmg += h - Math.max(0, e.hp); return q; }) as any;
        const now = { t: performance.now() };
        for (let i = 0; i < sec * 60; i++) {
          sc.inModal = false; sc.paused = false; sc.zoneQ = []; sc.chestQ = []; sc.testT = 1e9;
          if (key.startsWith('ult:') && W.book.ultPossible.length && i === 5) W.book.learnUlt(Number(key.slice(4)));
          document.querySelectorAll('#ui .modal').forEach((m) => m.remove());
          W.player.hp = W.stats.maxHp; W.player.pendingLevels = 0;
          if (i % 180 === 0 && !key.startsWith('mob:')) for (let k = 0; k < 14; k++) { const a = k / 14 * 6.28, r = (1.5 + k % 4) * ORIG_U; W.enemies.spawn(typeOf(7), W.player.x + Math.cos(a) * r, W.player.y + Math.sin(a) * r, k === 0 ? 1 : 0); }
          const a = performance.now(); step(1 / 60, now); worst = Math.max(worst, performance.now() - a);
          if (i % 30 === 0) for (const b of badNumbers()) if (!my.includes(b) && my.length < 5) my.push(b);
          if (i % 120 === 119) await yieldNow();
        }
      } catch (e: any) { my.push('ПАДЕНИЕ: ' + String(e?.stack ?? e).split('\n').slice(0, 4).join(' | ')); }
      rows.push({ key, dmg: Math.round(dmg), objs: sc.children.list.length, ms: +worst.toFixed(1), err: [...my, ...new Set(errs)] });
    }
  });
  return rows;
}

export async function soakRun(o: { zone?: number; cls?: number; min?: number; seed?: number; loop?: boolean } = {}) {
  const errs: string[] = [], my: string[] = [], log: unknown[] = [];
  const picks: string[] = [];
  await guarded(errs, async () => {
    const sc = scene(), now = { t: performance.now() }, dt = 1 / 30;
    sc.zoneId = o.zone ?? 1; sc.classId = o.cls ?? 1; sc.loopMode = !!o.loop;
    let slow = 0, frames = 0, ended = '';
    const tm = sc.textures, miss = new Set<string>();
    tm.get = function (k: any) { if (typeof k === 'string' && !tm.exists(k)) miss.add(k); return Object.getPrototypeOf(tm).get.call(tm, k); };
    try {
      sc.startRun(null);
      const steps = Math.round((o.min ?? 5) * 60 / dt);
      let ang = 0;
      for (let i = 0; i < steps; i++) {
        let guard = 0;
        while (sc.inModal && guard++ < 120) {
          const top = [...document.querySelectorAll<HTMLElement>('#ui .modal')].pop();
          if (!top) { await sleep(30); continue; }
          if (top.classList.contains('combolist')) { const q = [...top.querySelectorAll<HTMLElement>('button')].find((x) => /назад|✕/i.test(x.textContent ?? '')); if (q) { q.click(); await sleep(20); continue; } }
          const btns = [...top.querySelectorAll<HTMLElement>('button, .card, .ecard, [role=button], .bonditem, .item')].filter((b) => b.offsetParent && !(b as HTMLButtonElement).disabled && !b.closest('.hud'));
          const det = document.querySelector<HTMLElement>('#ui .cdetail');
          if (det) { det.click(); det.querySelector<HTMLElement>('button')?.click(); await sleep(60); if (document.querySelector('#ui .cdetail')) { det.remove(); my.push('карточка слияния не закрылась'); } continue; }
          const b = btns[Math.floor(Math.random() * btns.length)];
          const txt = (b?.textContent ?? '').trim().slice(0, 40);
          // пауза — сразу продолжить; «Завершить забег?» — нет
          const go = top.classList.contains('confirm') ? top.querySelector<HTMLElement>('.n') : top.classList.contains('pause') ? btns.find((x) => /продолжить/i.test(x.textContent ?? '')) : null;
          if (go) go.click();
          else if (b && !/меню|сдат|выйти|заново|умереть|бестиарий/i.test(txt)) { picks.push(txt); b.click(); }
          await sleep(guard < 8 ? 15 : 80);
          if (!sc.running) { ended = 'вышел в меню: ' + txt; break; }
        }
        if (guard >= 120) { my.push(`окно не закрывается @${W.time.toFixed(0)}: ${document.querySelector('#ui .modal')?.className} | ${(document.querySelector('#ui .modal') as HTMLElement)?.innerText?.slice(0, 120)}`); document.querySelectorAll('#ui .modal').forEach((m) => m.remove()); sc.inModal = false; sc.paused = false; }
        if (ended) break;
        ang += (Math.random() - 0.5) * 0.3;
        if (sc.joy) Object.defineProperty(sc.joy, 'vector', { configurable: true, get: () => ({ x: Math.cos(ang), y: Math.sin(ang) }) });
        // обелиск: часы забега стоят, пока его не взяли — идём к нему
        const ob = W.pickups.items.find((it) => it.kind === 'chest' && it.chest! >= 9);
        if (ob) ang = Math.atan2(ob.y - W.player.y, ob.x - W.player.x);
        W.player.hp = W.stats.maxHp; W.player.invulnT = 1;
        if (i % 30 === 0) W.player.manaGain(W.player.xpNeed * 0.16);
        const a = performance.now(); step(dt, now); const d = performance.now() - a; if (d > 25) slow++; frames++;
        if (i % 30 === 0) for (const b of badNumbers()) if (!b.startsWith('нет картинки') && !my.includes(b) && my.length < 12) my.push(b + ` @${W.time.toFixed(0)}`);
        if (i % 1800 === 0) log.push({ t: Math.round(W.time), lvl: W.player.level, objs: sc.children.list.length, upd: sc.events.listenerCount('update'), en: W.enemies.list.filter((e) => e.alive).length, kills: W.kills });
        if (i % 60 === 59) await yieldNow();
      }
    } catch (e: any) { my.push(`ПАДЕНИЕ @${W.time.toFixed(0)}: ` + String(e?.stack ?? e).split('\n').slice(0, 5).join(' | ')); }
    delete tm.get; await sleep(3000);
    const never = [...miss].filter((k) => !tm.exists(k));
    if (never.length) my.push('картинки так и не загрузились: ' + never.slice(0, 15).join(', '));
    log.push({ end: Math.round(W.time), ended, lvl: W.player.level, slow, frames, objs: sc.children.list.length, upd: sc.events.listenerCount('update'), combos: [...(W.book as any).combos ?? []] });
  });
  return { zone: o.zone, cls: o.cls, err: [...my, ...new Set(errs)], log, picks: picks.slice(-12) };
}

export const soakLists = () => ({
  spells: Object.keys(SPELL_BY_ID).map((i) => 'spell:' + i),
  combos: COMBOS.map((c) => 'combo:' + c.id),
  ults: COMBOS.filter((c) => c.ultimate).map((c) => 'ult:' + c.id),
props: Object.values(SPELL_BY_ID).flatMap((x) => Object.values(x.props).flat().map((p) => [x.id, p.id] as const)),
  arts: ART_DATA.map((a) => 'art:' + a.num), syns: SYN_DATA.map((a) => 'syn:' + a.num),
});
Object.assign(window as any, { soakItems, soakRun, soakLists });
