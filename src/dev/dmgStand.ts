/**
 * Стенд урона (DEV). Сам гоняет бой и считает урон и попадания по источникам и типам целей.
 *
 *   await dmgStand({ key: 'spell:6', sec: 30, cat: 1 })         // огненный шар по элиткам
 *   await dmgStand({ key: 'combo:33', cls: 13, cat: 0, n: 12 })   // Аватар у Фокусника по обычным
 *   await dmgStand({ keys: ['spell:1','spell:2'], cat: 4 })       // несколько заклинаний сразу, по боссу
 *
 * Цели: cat 0 обычный, 1 элитка, 2 элитка UP, 4 босс (mob — номер врага; для босса 41–46).
 * HP целей огромное (не умирают) — меряем чистый урон/с; still: true — цели стоят на месте.
 * Маг бессмертен, волны и события зоны выключены. Возвращает таблицу и печатает её в консоль.
 */
import { W } from '../game/World';
import { typeOf, type Enemy } from '../game/Enemies';
import { applyTest } from '../game/TestMode';
import { applyClass } from '../game/Classes';
import { ORIG_UNIT as ORIG_U } from '../game/Enemies';

interface StandOpts {
  key?: string; keys?: string[]; cls?: number; sec?: number;
  cat?: 0 | 1 | 2 | 4; mob?: number; n?: number; dist?: number; hp?: number; still?: boolean; level?: number;
  /** номер слияния: сразу взять его ультимейт (Button_Ultimate_Decision) */
  ult?: number;
}
interface Row { src: string; dmg: number; hits: number; dps: number; perHit: number; targets: number }

export async function dmgStand(o: StandOpts) {
  const sc = (window as any).GAME.scene.scenes[0];
  const sec = o.sec ?? 30, cat = o.cat ?? 0, n = o.n ?? (cat === 4 ? 1 : 6);
  const mob = o.mob ?? (cat === 4 ? 41 : 7), dist = (o.dist ?? 4) * ORIG_U, hp = o.hp ?? 1e12;
  const keys = o.keys ?? [o.key ?? 'spell:1'];

  // забег теста (как runTest, но без счётчика 30 с)
  sc.testQ = []; sc.startRun(keys[0]);
  if (o.cls) applyClass(o.cls);
  for (const k of keys) applyTest(k);
  if (o.ult) W.book.learnUlt(o.ult);
  if (o.level) W.player.level = o.level;
  W.enemies.updateSpawner = () => {};
  W.zone.update = () => {};
  for (const e of [...W.enemies.list]) W.enemies.remove(e);

  // цели
  const spots: { x: number; y: number; e: Enemy | null }[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    spots.push({ x: W.player.x + Math.cos(a) * dist, y: W.player.y + Math.sin(a) * dist, e: null });
  }
  const place = () => {
    for (const s of spots) {
      if (!s.e || !s.e.alive) s.e = W.enemies.spawn(typeOf(mob), s.x, s.y, cat, hp);
      else if (o.still) { s.e.x = s.x; s.e.y = s.y; s.e.kx = 0; s.e.ky = 0; }
    }
  };

  // перехват урона
  const rec = new Map<string, { dmg: number; hits: number; ids: Set<number> }>();
  const orig = W.enemies.damage.bind(W.enemies);
  W.enemies.damage = (e: Enemy, amount: number, kx = 0, ky = 0, src = '') => {
    const before = e.hp, wasAlive = e.alive && e.bornT <= 0;
    const r = orig(e, amount, kx, ky, src);
    if (wasAlive && spots.some((s) => s.e === e)) {
      const k = src || '(без подписи)';
      const v = rec.get(k) ?? { dmg: 0, hits: 0, ids: new Set<number>() };
      v.dmg += before - Math.max(e.hp, 0); v.hits++; v.ids.add(e.id);
      rec.set(k, v);
    }
    return r;
  };

  // бой: 60 кадров/с, без окон
  const dt = 1000 / 60, steps = Math.round(sec * 60);
  let now = performance.now();
  for (let i = 0; i < steps; i++) {
    document.querySelectorAll('#ui .modal').forEach((m) => m.remove());
    sc.inModal = false; sc.paused = false; sc.zoneQ = []; sc.chestQ = []; sc.testT = 1e9;
    W.player.hp = W.stats.maxHp; W.player.invulnT = 1;
    place();
    sc.update((now += dt), dt);
    if (i % 120 === 119) await new Promise((r) => setTimeout(r, 0));
  }
  W.enemies.damage = orig;

  const rows: Row[] = [...rec.entries()].map(([src, v]) => ({
    src, dmg: Math.round(v.dmg), hits: v.hits, dps: Math.round(v.dmg / sec),
    perHit: Math.round(v.dmg / Math.max(1, v.hits)), targets: v.ids.size,
  })).sort((a, b) => b.dmg - a.dmg);
  const total = rows.reduce((s, r) => s + r.dmg, 0);
  const head = `${keys.join('+')}${o.cls ? ' класс ' + o.cls : ''} | цели: ${n}× враг ${mob} cat ${cat}${o.still ? ' (стоят)' : ''} | ${sec} с | всего ${Math.round(total)} (${Math.round(total / sec)}/с)`;
  console.log(head); console.table(rows);
  return { head, total: Math.round(total), dps: Math.round(total / sec), rows };
}

(window as any).dmgStand = dmgStand;
