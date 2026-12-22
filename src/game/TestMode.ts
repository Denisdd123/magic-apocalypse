// Режим проверки «30 с на заклинание» (Отзыв №5, П2). Запускается из бестиария: игра с нуля, маг бессмертен,
// уровни растут без экранов, урон идёт, но смерти нет; дано ровно одно: заклинание на макс. уровне, слияние (обе стороны со своими свойствами), артефакт,
// синергия (все её артефакты) или враг (кучкой вокруг мага). Через 30 с — следующий пункт той же вкладки.
import { ultGuideForce } from '../ui/ultbook';
import { W } from './World';
import { ABILITY } from '../data/orig';
import { COMBOS, SPELL_BY_ID } from '../data/spells_data';
import { ART_DATA, SYN_DATA } from '../data/artifacts_data';
import { ARTIFACTS } from './Artifacts';
import { applyClass } from './Classes';
import { typeOf } from './Enemies';
import { ORIG_U } from '../config';
import { MOB_RU, testProps } from '../ui/bestiary';

export const TEST_SEC = 30;

/** Нужен ли классу маг с его стартовыми заклинаниями (для артефактов/синергий/врагов) */
export const testNeedsClass = (key: string) => !key.startsWith('area:') && !key.startsWith('spell:') && !key.startsWith('combo:') && !key.startsWith('ult:');

/** Заклинание (или пассивка 30–39) до макс. уровня; props — свойства, каждое занимает один из уровней */
function give(oid: number, props: number[] = []) {
  const a = ABILITY[oid];
  if (!a) return;
  props = props.filter((p) => p > 0 && p !== oid); // у пассивки «свойство» слияния — она сама (28: Интеллект 31) — все уровни
  W.book.learnClass([[oid, Math.max(1, a.maxLevel - props.length)]]);
  if (!props.length) return;
  const sp = W.book.spells.get(SPELL_BY_ID[oid]?.key ?? '');
  for (const p of props) { W.book.learn.push(p); W.book.dropCopy(oid); sp?.attrs.add(String(p)); } // как pick(): выбор свойства тоже тратит копию из пула (иначе уровень 8 при макс. 7)
  if (sp) { sp.level = W.book.magicLevel(oid); sp.onChange(); }
}

/** Свойства слияния + выбранные в бестиарии свойства остальных уровней-свойств: у настоящего заклинания 7 ур. свойство открыто на КАЖДОМ
 *  уровне-свойстве (levelup.md §5: уровень-свойство без выбора не пройти), условие слияния (availableMerges) требует лишь traitA и макс. уровень. */
function mergeProps(spell: number, mergeProp: number): number[] {
  const out = [mergeProp], d = SPELL_BY_ID[spell];
  if (!d) return out;
  const sel = testProps(spell);
  for (const ps of Object.values(d.props)) {
    if (ps.some((q) => q.id === mergeProp)) continue;   // этот уровень-свойство занят свойством слияния
    const pick = ps.find((q) => sel.includes(q.id));
    if (pick) out.push(pick.id);
  }
  return out;
}

/** Заклинания, упомянутые в тексте артефакта (проверка «Метеор +1» без метеора ничего не покажет) */
const SPELL_WORDS: [RegExp, number][] = [
  [/магическ\S{0,3} пул/, 1], [/огненн\S{0,3} шар/, 2], [/дух/, 3], [/спутник/, 4], [/ледян\S{0,4} игл/, 5], [/молни/, 7],
  [/област\S{0,3} электрот|электрозон/, 8], [/цунами/, 9], [/метеор/, 10], [/маскировк/, 11], [/вихр/, 12], [/электрическ\S{0,4} удар/, 13],
  [/армагеддон/, 14], [/испепелен/, 15], [/энергетическ\S{0,4} пул/, 16], [/метел/, 17], [/луч/, 18], [/магическ\S{0,4} круг/, 19], [/лав/, 20], [/вспыш/, 21],
];
function giveMentioned(nums: number[]) {
  const text = nums.map((n) => ART_DATA.find((a) => a.num === n)?.text.join(' ') ?? '').join(' ').toLowerCase();
  for (const [re, id] of SPELL_WORDS) if (re.test(text) && !W.book.spells.has(SPELL_BY_ID[id]?.key ?? '')) give(id);
}

/** Выдать пункт проверки (после startRun). Возвращает подпись для полоски. */
export function applyTest(key: string): string {
  const [kind, s] = key.split(':'), id = Number(s);
  if (kind === 'area') { applyClass(1); return `Смена карты: зона ${s}${key.endsWith(':1') ? ', ур. 1' : ''}`; }
  if (kind === 'spell') {
    const props = testProps(id);
    give(id, props);
    const pn = props.map((p) => ABILITY[p]?.name ?? p).join(', ');
    return `Заклинание №${id}: ${SPELL_BY_ID[id]?.name ?? '?'}${pn ? ' + ' + pn : ''}`;
  }
  if (kind === 'combo') {
    const c = COMBOS.find((x) => x.id === id)!;
    if (id === 60) { // условие 60: «Сверхразум» (26) + ещё одно слияние
      for (const j of [26, 8]) { const p = COMBOS.find((x) => x.id === j)!; give(p.base.spell, mergeProps(p.base.spell, p.base.prop)); give(p.donor.spell, mergeProps(p.donor.spell, p.donor.prop)); W.book.learnMerge(p); }
    }
    if (c.base.spell) give(c.base.spell, mergeProps(c.base.spell, c.base.prop));
    if (c.donor.spell) give(c.donor.spell, mergeProps(c.donor.spell, c.donor.prop));
    W.book.learnMerge(c);
    return `Комбинация №${id}: ${c.name}`;
  }
  if (kind === 'ult') { // проверка экрана ультимейта: слияние + условие выполнено + ур. 99, полоса маны полная
    const c = COMBOS.find((x) => x.id === id)!;
    if (c.base.spell) give(c.base.spell, mergeProps(c.base.spell, c.base.prop));
    if (c.donor.spell) give(c.donor.spell, mergeProps(c.donor.spell, c.donor.prop));
    W.book.learnMerge(c);
    if (!W.book.ultPossible.includes(id)) W.book.ultPossible.push(id);
    W.player.level = 99; W.player.pendingLevels = 1;
    ultGuideForce(); // часть «Д»: подсказки книги ульт на следующем экране выбора
    return `Ультимейт №${id}: ${c.ultimate?.name ?? '?'} (${c.name})`;
  }
  if (kind === 'art') {
    const a = ARTIFACTS.find((x) => x.num === id);
    giveMentioned([id]);
    if (a) W.artifacts.add(a.id);
    return `Артефакт №${id}: ${a?.name ?? '?'}`;
  }
  if (kind === 'syn') {
    const sy = SYN_DATA.find((x) => x.num === id)!;
    giveMentioned(sy.parts);
    for (const n of sy.parts) { const a = ARTIFACTS.find((x) => x.num === n); if (a) W.artifacts.add(a.id); }
    return `Синергия №${id}: ${sy.name}`;
  }
  return `Враг №${id}: ${MOB_RU[id] ?? '?'}`;
}

/** Смена карты: обелиск через 1 с (зона 14 — стартовый обелиск 9), второй конец зачистки — через 20 с */
let areaT = 0, areaStep = 0;
function areaTick(dt: number) {
  areaT += dt;
  const z = W.waves.zone;
  if (z === 2) {   // красный пол босс-волны: зачистка через 1 с, конец — через 20 с
    if (areaStep === 0 && areaT >= 1) { areaStep = 1; W.waves.testClear(); }
    else if (areaStep === 1 && areaT >= 20) { areaStep = 2; W.zone.endRush(); W.zone.endArena(); }
    return;
  }
  if (areaStep === 0 && areaT >= 1) { areaStep = 1; if (z === 14) W.pickups.obelisk(9); else W.waves.testClearEnd(); }
  else if (areaStep === 1 && areaT >= 20) { areaStep = 2; W.waves.testClearEnd(); }
}

/** Враг на проверке: кучка вокруг мага раз в 6 с (боссы — по одному) */
let mobT = 0;
export function testTick(key: string, dt: number) {
  if (key.startsWith('area:')) { areaTick(dt); return; }
  if (key === 'art:55') {   // надпись «Уклонение»: только на проверке шанс 70 %, враги идут к магу сами
    W.stats.evasion = 0.7;
    if ((mobT -= dt) <= 0) { mobT = 6; testCrowd(); }
    return;
  }
  if (!key.startsWith('mob:')) return;
  if ((mobT -= dt) > 0) return;
  const id = Number(key.slice(4));
  mobT = id >= 41 ? 15 : 6;
  if (id >= 41) { W.zone.spawnBosses(id, 1); return; }
  const P = W.player, t = typeOf(id);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + Math.random() * 0.5, r = (4 + Math.random() * 2) * ORIG_U;
    W.enemies.spawn(t, P.x + Math.cos(a) * r, P.y + Math.sin(a) * r);
  }
}
export function testReset() { mobT = 0; areaT = 0; areaStep = 0; }

/** Кнопка «враги к магу»: 12 обычных врагов кольцом в 2.5–3.5 ед. */
export function testCrowd() {
  const P = W.player, t = typeOf(7);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, r = (2.5 + Math.random()) * ORIG_U;
    W.enemies.spawn(t, P.x + Math.cos(a) * r, P.y + Math.sin(a) * r);
  }
}

/** Сначала стартовый класс (если нужен), потом пункт */
export function startTestItem(key: string) {
  testReset();
  if (key.startsWith('ult:')) { // ульта: класс из её условия (궁극기 조건; 25 — только подопытный, класс 1)
    const u = COMBOS.find((x) => x.id === Number(key.slice(4)))?.ultimate;
    applyClass(u && u.classId >= 1 && u.classId <= 24 ? u.classId : 1);
  } else if (testNeedsClass(key)) applyClass(1);
  return applyTest(key);
}

// ---------------- полоска сверху ----------------
const CSS = `
.tst{position:fixed;left:50%;transform:translateX(-50%);top:calc(var(--safe-top) + 64px);z-index:60;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px;
  background:rgba(7,6,7,.86);border:1px solid #d8b46a;border-radius:10px;padding:6px 8px;color:#ebe7df;font-family:var(--font);font-size:13px;width:max-content;max-width:calc(100vw - 16px)}
body:has(#ui .modal) .tst{display:none}
.tst .nm{flex:1 1 100%;text-align:center;font-size:14px;color:#f3efe7}
.tst .bst-mut{color:#8c867d}
.tst .sec{color:#d8b46a;font-variant-numeric:tabular-nums;min-width:28px;text-align:right}
.tst button{width:auto;min-width:0;flex:none;white-space:nowrap;font-family:var(--font);background:#141214;color:#ebe7df;border:1px solid #3a3438;border-radius:6px;padding:5px 8px;font-size:13px}
`;

export interface TestBar { set(sec: number): void; destroy(): void }

export function testBar(name: string, pos: string, h: { again(): void; next(): void; note(): void; exit(): void; crowd(): void }): TestBar {
  if (!document.getElementById('tst-css')) { const st = document.createElement('style'); st.id = 'tst-css'; st.textContent = CSS; document.head.appendChild(st); }
  const d = document.createElement('div');
  d.className = 'tst';
  d.innerHTML = `<span class="nm"></span><span class="bst-mut">${pos}</span><span class="sec"></span>
    <button class="ag" title="Ещё раз">↺</button><button class="cr" title="Враги к магу">👾</button><button class="nt" title="Пометка">✎</button><button class="nx">Дальше ›</button><button class="ex">✕</button>`;
  d.querySelector('.nm')!.textContent = name;
  const stop = (f: () => void) => (ev: Event) => { ev.stopPropagation(); f(); };
  d.querySelector('.ag')!.addEventListener('click', stop(h.again));
  d.querySelector('.nt')!.addEventListener('click', stop(h.note));
  d.querySelector('.cr')!.addEventListener('click', stop(h.crowd));
  d.querySelector('.nx')!.addEventListener('click', stop(h.next));
  d.querySelector('.ex')!.addEventListener('click', stop(h.exit));
  for (const ev of ['pointerdown', 'touchstart', 'mousedown']) d.addEventListener(ev, (e) => e.stopPropagation());
  document.body.appendChild(d);
  const sec = d.querySelector('.sec')!;
  return { set: (s) => { sec.textContent = Math.max(0, Math.ceil(s)) + ' с'; }, destroy: () => d.remove() };
}
