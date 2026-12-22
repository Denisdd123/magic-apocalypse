/**
 * Экраны автосохранения (A_MainMenu.unity): Field_AutoSave «Восстановление» и Field_AutoSaveRestore «Возврат золота».
 * Координаты холста 720×1280 от центра (y вверх) — в стилях .asave (style.css). Ставятся поверх меню.
 */
const root = () => document.getElementById('ui')!;

function sheet(cls: string, html: string): HTMLElement {
  document.querySelectorAll('#ui .asave').forEach((m) => m.remove());
  const m = document.createElement('div');
  m.className = `modal asave ${cls}`;
  m.innerHTML = `<i class="as-bg"></i>${html}`;
  root().appendChild(m);
  return m;
}
const on = (m: HTMLElement, q: string, fn: () => void) =>
  m.querySelector(q)!.addEventListener('click', () => { if (!m.isConnected) return; m.remove(); fn(); });

/** «Продолжить прерванную игру?»: ОК — тот же забег, Отмена — сейв стирается (золото не возвращается, как в оригинале) */
export function showRestore(onOk: () => void, onCancel: () => void) {
  const m = sheet('comeback', `<img class="as-pic" src="art/ui/as_portrait.webp" alt=""><h2>Восстановление</h2><i class="as-line"></i>
    <p>Продолжить прерванную игру?</p><button class="as-ok">ОК</button><button class="as-no">Отмена</button>`);
  on(m, '.as-ok', onOk); on(m, '.as-no', onCancel);
}

/** Маг погиб, а игру закрыли до экрана результата — отдать заработанное золото */
export function showGoldRefund(gold: number, onOk: () => void) {
  const m = sheet('goldback', `<h2>Возврат золота</h2><i class="as-line"></i>
    <p>Предыдущая игра была завершена некорректно.<br>Получите заработанное золото.</p>
    <div class="as-gold"><img src="art/meta/gold.webp" alt=""><b>${gold}</b></div><button class="as-ok">ОК</button>`);
  on(m, '.as-ok', onOk);
}
