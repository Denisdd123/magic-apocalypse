/**
 * Проверка «крестики нажимаются» (2026-12-14: крестики раз за разом оказывались под заголовками).
 * Только в dev: window.checkClose() открывает окна по очереди и проверяет, что нажатие в центр и углы
 * каждой видимой кнопки «закрыть/назад» попадает в саму кнопку. Запускать перед каждой выкладкой
 * в размерах 390×844 и 375×667. Возвращает список проблем (пустой — всё хорошо).
 */
import { W } from '../game/World';

const SEL = '.close, .obno, .mt-x, .clx, .cd-back, .mt-sback, .mt-bback, .en-out, .ult-in, .ult-pick, .ub-out, .ud-x, .cl-back, .as-ok, .as-no';
const sl = (ms: number) => new Promise((r) => setTimeout(r, ms));

function probe(where: string, bad: string[]) {
  const btns = [...document.querySelectorAll<HTMLElement>(SEL)].filter((b) => {
    const r = b.getBoundingClientRect(), cs = getComputedStyle(b);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !b.hidden;
  });
  // только кнопки верхнего окна (последнего в #ui)
  const top = [...document.querySelectorAll('#ui .modal, #ui .obconfirm')].pop();   // подтверждение обмена обелиска лежит внутри окна сундука
  for (const b of btns) {
    if (top && !top.contains(b)) continue;
    const r = b.getBoundingClientRect();
    for (const [fx, fy] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.8], [0.2, 0.8], [0.8, 0.2]]) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      const e = document.elementFromPoint(x, y);
      if (!e || !(e === b || b.contains(e))) {
        bad.push(`${where}: ${b.className} (${Math.round(x)},${Math.round(y)}) перекрыт ${e ? e.tagName + '.' + e.className : 'ничем/вне экрана'}`);
        break;
      }
    }
    if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) bad.push(`${where}: ${b.className} за краем экрана`);
  }
  if (!btns.some((b) => !top || top.contains(b))) bad.push(`${where}: нет видимой кнопки закрытия`);
}

const click = (q: string) => (document.querySelector<HTMLElement>(q))?.click();

export async function checkClose(): Promise<string[]> {
  const bad: string[] = [];
  const clear = () => document.querySelectorAll('#ui .modal').forEach((m) => { if (!m.classList.contains('mainmenu')) m.remove(); });
  // меню: Исследование, покупка очка, Подопытные, выбор зоны, выбор класса
  clear();
  click('.mt-ico.res'); await sl(400); probe('Исследование', bad);
  click('.mt-res .mt-rb'); await sl(200); probe('Исследование (выбрано)', bad);
  click('.mt-res .mt-pts'); await sl(400); probe('Покупка очка', bad);
  clear(); click('.mt-ico.subj'); await sl(500); click('.mt-subj [data-n]'); await sl(300); probe('Подопытные', bad);
  clear(); if (document.querySelector('.mt-ico.ubk')) {
    click('.mt-ico.ubk'); await sl(400); probe('Книга ульт (меню)', bad);
    click('.ub-card'); await sl(300); probe('Книга ульт → подробности', bad);
  }
  // плата (до выбора зоны: clear() иначе снимет окно выбора класса, нужное для забега ниже)
  // за вход в зоны 6 / 14
  const zs = await import('../ui/zoneSelect');
  for (const n of [6, 14]) { clear(); zs.showZoneFee(n, () => {}, () => {}); await sl(300); probe(`Вход в зону ${n}`, bad); }
  // автосохранение: «Восстановление» и «Возврат золота»
  const as = await import('../ui/autosave');
  clear(); as.showRestore(() => {}, () => {}); await sl(300); probe('Восстановление', bad);
  clear(); as.showGoldRefund(228500, () => {}); await sl(300); probe('Возврат золота', bad);
  clear(); click('button.play'); await sl(600); probe('Выбор зоны', bad);
  click('.zonesel button.go'); await sl(600); probe('Выбор класса', bad);
  // бой: пауза и списки (нужен забег)
  if (!W.book) {
    click('button.clitem'); await sl(300); click('button.go');
    for (let i = 0; i < 60 && !(W.book && W.player); i++) await sl(250); // фоновая вкладка стартует медленно
    if (!(W.book && W.player)) { bad.push('Забег не запустился — пауза/сундук не проверены'); clear(); return bad; }
  }
  if (W.player) W.player.hurt = () => {};
  const s = await import('../ui/screens');
  for (const k of ['magic', 'art', 'syn']) {
    clear(); s.showPause(() => {}, () => {}); await sl(300);
    click(`.rb[data-k="${k}"]`); await sl(300); probe(`Пауза → ${k}`, bad);
    click('.subpanel .spcard, .subpanel .chip'); await sl(300);
    if (document.querySelectorAll('#ui .modal').length > 2) probe(`Пауза → ${k} → окно`, bad);
  }
  // сундук, торговец, очарование
  const A = await import('../game/Artifacts');
  const ch = await import('../ui/chest');
  const z = await import('../ui/zone');
  const arts = A.ARTIFACTS.slice(0, 8);
  clear(); ch.showChest(arts.slice(0, 3), () => {}, { type: 5, keys: 0, onDiscard: () => {} }); await sl(400); probe('Сундук', bad);
  clear(); ch.showChest(arts.slice(0, 3), () => {}, { type: 9, keys: 0, ob: { gold: false, cost: 50, left: 999, can: true, onYes: () => {} }, onDiscard: () => {} }); await sl(400); probe('Обелиск (обмен)', bad);
  click('.obx'); await sl(300); probe('Обелиск → подтверждение обмена', bad);
  clear(); z.showShop(arts.map((a) => ({ a, price: 100, sold: false })), () => {}, () => {}); await sl(400); probe('Торговец', bad);
  clear(); z.showEnhance(() => {}, false, () => {}); await sl(400); probe('Очарование', bad);
  // экран ультимейта: вход, затем поле с двумя ультимейтами (стрелка, «Выбрать»)
  const U = await import('../ui/ui'), D = await import('../data/spells_data');
  clear(); U.showUltimate(D.COMBOS.filter((c) => c.id === 33 || c.id === 7), () => {}); await sl(800); probe('Ультимейт (вход)', bad);
  click('.ult-in'); await sl(300); probe('Ультимейт', bad);
  // список комбинаций → книга ульт (кнопка при зоне ≥ 12)
  clear(); U.showComboList(() => {}); await sl(300); probe('Список комбинаций', bad);
  if (document.querySelector('.ubbtn')) {
    click('.ubbtn'); await sl(400); probe('Книга ульт (бой)', bad);
    click('.ub-card'); await sl(300); probe('Книга ульт (бой) → подробности', bad);
  }
  clear();
  return bad;
}

if (import.meta.env.DEV) (window as unknown as { checkClose: typeof checkClose }).checkClose = checkClose;
