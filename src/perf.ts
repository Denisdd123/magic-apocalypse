import Phaser from 'phaser';

/**
 * Скорость на телефоне (отзыв с iPhone 2026-12-13, пункт 4).
 * 1) Счётчик: касание таймера в бою включает/выключает строку «FPS · JS мс · ×dpr» (запоминается).
 *    JS — время шага игры + подготовки кадра на процессоре; если FPS низкий, а JS мал — упираемся в видеочип.
 * 2) Авто-чёткость: если 3 с подряд меньше 45 кадров/с — плотность пикселей холста ступенькой вниз
 *    (2 → 1.75 → 1.5 → 1.25), меньше пикселей = меньше работы видеочипу. Обратно не поднимается до перезагрузки.
 */
const KEY = 'ma_fps';
const STEPS = [2, 1.75, 1.5, 1.25];

export function initPerf(game: Phaser.Game, setDprCap: (v: number) => void, startCap: number) {
  let step = Math.max(0, STEPS.findIndex((s) => s <= startCap));
  let t0 = 0, js = 0, jsN = 0, frames = 0, winT = performance.now(), slow = 0, lastFps = 60, lastJs = 0;
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 44px);z-index:60;pointer-events:none;'
    + 'font:12px/1.2 system-ui,sans-serif;color:#9f9;background:#000a;padding:2px 6px;border-radius:4px;white-space:nowrap';
  el.hidden = localStorage.getItem(KEY) !== '1';
  document.body.appendChild(el);

  game.events.on(Phaser.Core.Events.PRE_STEP, () => { t0 = performance.now(); });
  game.events.on(Phaser.Core.Events.POST_RENDER, () => {
    js += performance.now() - t0; jsN++; frames++;
    const now = performance.now(), dt = now - winT;
    if (dt < 1000) return;
    lastFps = (frames * 1000) / dt; lastJs = js / Math.max(1, jsN);
    frames = 0; js = 0; jsN = 0; winT = now;
    const inBattle = !document.querySelector('#ui .modal') && !document.hidden;
    if (inBattle && lastFps < 45) slow++; else slow = 0;
    if (slow >= 3 && step < STEPS.length - 1) { step++; slow = 0; setDprCap(STEPS[step]); }
    el.style.visibility = inBattle ? '' : 'hidden'; // над окнами (пауза, сундук…) не показываем — закрывал заголовки
    if (!el.hidden) el.textContent = `FPS ${Math.round(lastFps)} · JS ${lastJs.toFixed(1)} мс · ×${Math.min(devicePixelRatio || 1, STEPS[step])}`;
  });

  // касание таймера (он под pointer-events:none, поэтому проверяем попадание сами)
  window.addEventListener('pointerdown', (e) => {
    const t = document.querySelector('.topline .timer');
    if (!t) return;
    const r = t.getBoundingClientRect();
    if (e.clientX < r.left - 10 || e.clientX > r.right + 10 || e.clientY < r.top - 10 || e.clientY > r.bottom + 10) return;
    el.hidden = !el.hidden;
    localStorage.setItem(KEY, el.hidden ? '0' : '1');
  }, true);
}
