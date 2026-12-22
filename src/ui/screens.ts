import { PASSIVES, SPELLS } from '../game/SpellBook';
import { W } from '../game/World';
import { showBestiary } from './bestiary';
import { clearModals, fmtTime, icon } from './ui';
import { RARITY, SYNERGIES, artifactById } from '../game/Artifacts';
import { artIcon, artifactText, synChip, synergyPopup } from './chest';
import { COMBOS } from '../data/spells_data';
import { CLASS_EN, classIcon } from '../game/Classes';
import { creditRun, recordBestTime, runReward } from '../game/Meta';
import { resetSave } from '../game/AutoSave';
import { ZONE } from '../data/orig/waves';

/** «Ваши артефакты»: сетка карточек 134×238 (рамка по редкости); пусто — бирюзовая подпись по центру панели */
function artifactsHtml() {
  if (!W.artifacts.owned.length) return '<div class="spempty">Собирайте артефакты в игровой зоне</div>';
  return `<div class="spgrid">${W.artifacts.owned.map((id) => {
    const a = artifactById(id);
    return `<button class="spcard art" data-a="${id}" style="--bc:${RARITY[a.rarity].frame}">${artIcon(a, 'spi')}</button>`;
  }).join('')}</div>`;
}

// Экраны паузы, истории боя и смерти.

const root = () => document.getElementById('ui')!;
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
/** проценты; доли процента — с одним знаком (0,3%) */
const pct = (v: number, sign = true) => `${sign && v > 0 ? '+' : ''}${(Math.round(v * 1000) / 10 + 0).toLocaleString('ru-RU')}%`; // + 0: без «-0»
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

function div(cls: string, html = '') {
  const e = document.createElement('div');
  e.className = cls; e.innerHTML = html;
  return e;
}

/**
 * Отдельный чёрный экран поверх паузы (Canvas паузы оригинала, кадры orig_pl_*.png 1080×2340):
 * крестик справа сверху, заголовок, серая рваная панель 866×1812 с содержимым. 1 k = 1 px кадра оригинала.
 */
function subPanel(title: string, sub: string, body: string, cls = '') {
  const s = div(`modal subpanel ${cls}`, `<div class="spc"><button class="close" aria-label="Закрыть"></button><h1>${esc(title)}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}<div class="sppanel"><i class="spbg"></i><div class="spscroll">${body}</div></div></div>`);
  s.querySelector('.close')!.addEventListener('click', () => s.remove());
  root().appendChild(s);
  return s;
}

/** Уровень в точках: 7 (или max) кружков, залитые = уровень; жёлтые, при максимуме зелёные */
function dots(level: number, max: number) {
  let h = '';
  for (let i = 0; i < max; i++) h += `<i${i < level ? ' class="on"' : ''}></i>`;
  return `<span class="spdots${level >= max ? ' full' : ''}">${h}</span>`;
}

/** «Ваши заклинания»: карточка класса, заклинания с точками уровня, слияния (бирюзовая рамка), пассивки */
function spellsHtml() {
  let html = '';
  const cid = W.book.classId;
  if (cid >= 1 && CLASS_EN[cid - 1]) html += `<div class="spcard cls"><img class="spi" src="${classIcon(cid)}" alt=""></div>`;
  for (const def of SPELLS) {
    const sp = W.book.spells.get(def.id);
    if (!sp) continue;
    html += `<div class="spcard" title="${esc(def.name)}"><img class="spi" src="${icon(def.icon, sp.tint)}" alt="">${dots(sp.level, def.maxLevel)}</div>`;
  }
  for (const id of W.book.fusions) {
    const c = COMBOS.find((k) => k.id === id);
    if (!c) continue;
    const key = 'combo_' + String(c.id).padStart(2, '0') + '_' + c.en.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); // как карточка слияния в SpellBook
    html += `<div class="spcard fus" title="${esc(c.name)}"><img class="spi" src="${icon(key)}" alt=""></div>`;
  }
  for (const def of PASSIVES.filter((p) => W.book.passives.get(p.id))) {
    html += `<div class="spcard pas" title="${esc(def.name)}"><img class="spi" src="${icon(def.icon)}" alt="">${dots(W.book.passives.get(def.id)!, def.max)}</div>`;
  }
  return html ? `<div class="spgrid">${html}</div>` : '<div class="spempty">Пока ничего не изучено</div>';
}

/** История боя («Combat Record»): иконка, имя, урон (у лидера жёлтый), зелёная полоса от лидера */
export function showHistory() {
  const rows = [...W.dmgBy.entries()].sort((a, b) => b[1] - a[1]);
  const max = rows.length ? rows[0][1] : 1;
  let html = '';
  for (const [id, v] of rows) {
    const def = SPELLS.find((s) => s.id === id);
    if (!def) continue;
    const sp = W.book.spells.get(id);
    const tinted = sp && sp.tint !== 0xffffff ? ` style="color:${hex(sp.tint)}"` : '';
    html += `<div class="hist"><img src="${icon(def.icon, sp?.tint)}" alt=""><div class="hb"><div class="hn"><span${tinted}>${esc(def.name)}</span><b${v === max ? ' class="top"' : ''}>${Math.round(v).toLocaleString('ru-RU')}</b></div><div class="bar"><div style="width:${((v / max) * 100).toFixed(1)}%"></div></div></div></div>`;
  }
  subPanel('История боя', `Разлом <i>:</i> <b>${esc(ZONE[W.waves?.zone ?? 1]?.name ?? '')}</b>`, html || '<div class="spempty">Урона пока нет</div>', 'sp-hist');
}

function statsHtml() {
  const s = W.stats, P = W.player;
  type Row = [string, string, string]; // значок StatusIcon_* оригинала, название, значение
  const L: Row[] = [
    ['HpMax', 'Здоровье', `${Math.ceil(P.hp)} / ${Math.round(s.maxHp)}`],
    ['HpRegen', 'Исцеление в сек', pct(s.regen, false)],
    ['HpOrbRecovery', 'Исцеление от сферы', String(Math.round(s.maxHp * 0.2 * (1 + s.lifeOrbHeal)))],
    ['HitDmg', 'Получаемый урон', pct(-s.dmgTaken)],
    ['Evasion', 'Уклонение', pct(s.evasion, false)],
    ['MoveSpeed', 'Скорость движения', String(Math.round(100 * (1 + s.speed)))],   // как в оригинале: (100+U)·(100−D)/100 без «%» (C_Battle_AllyUnit.c:48373)
    ['CriRan', 'Шанс крит. удара', pct(s.crit, false)],
    ['CriMul', 'Усиление крит. удара', pct(s.critMult, false)],
  ];
  const R: Row[] = [
    ['Attack', 'Сила атаки', String(s.atk)],   // Display_BattleStatus: UnitApply_Attack как есть (база 100), C_Battle_AllyUnit.c:48546
    ['AttackAmp', 'Приумножение атаки', pct(s.ampTotal)],
    ['MagicDmg', 'Весь магический урон', pct(s.magicDmg)],
    ['MagicArea', 'Размер заклинаний', pct((1 + s.size) * s.sizeK - 1)],
    ['MagicDuration', 'Длительность заклинаний', pct(s.duration)],
    ['MagicCooldown', 'Перезарядка заклинаний', pct(-s.cdr)],
    ['EnemyHP', 'Макс. HP врагов', pct(-s.enemyHpRed)],
    ['EnemyHP', 'Макс. HP элитных', pct(s.eliteHpRatio - 1)],
    ['EnemyHP', 'Макс. HP боссов', pct(s.largeHpU / 100)],
    ['MoveSpeed', 'Скорость врагов', pct(-s.enemySlow)],
    ['ManaObtain', 'Получение маны', pct(s.xpGain)],
    ['ItemObtainArea', 'Радиус сбора', pct(s.pickup)],
  ];
  const col = (rows: Row[]) => rows.map(([ic, n, v]) => {
    const dim = v === '+0%' || v === '0%' ? 'dim' : '';
    return `<div class="st"><img src="art/ui/si_${ic}.webp" alt=""><span>${n}</span><b class="${dim}">${v}</b></div>`;
  }).join('');
  return `<div class="stgrid"><div>${col(L)}</div><div>${col(R)}</div></div>`;
}

/** Нажатие на артефакт в списке: название, редкость, текст (чёрное окно поверх списка) */
function artifactPopup(a: ReturnType<typeof artifactById>) {
  const p = div('modal subpanel apop', `<div class="spc"><button class="close" aria-label="Закрыть"></button>
    <div class="apic" style="--bc:${RARITY[a.rarity].frame}">${artIcon(a, 'spi')}</div>
    <div class="apname">${esc(a.name)}</div><div class="aprar" style="color:${RARITY[a.rarity].color}">${RARITY[a.rarity].name}</div>
    <div class="aptext">${artifactText(a)}</div></div>`);
  p.querySelector('.close')!.addEventListener('click', () => p.remove());
  p.addEventListener('click', (e) => { if (e.target === p) p.remove(); });
  root().appendChild(p);
}

// ---------------- Пауза ----------------
export function showPause(onResume: () => void, onQuit: () => void) {
  clearModals();
  const m = div('modal pause', `
    <button class="histbtn" aria-label="История боя"><span></span><span></span><span></span></button>
    <button class="bestbtn-p">Бестиарий</button>
    <h1 class="ptitle">Пауза</h1>
    <div class="pinfo"><div class="g">Текущий уровень : ${W.player.level}</div><div class="o">Время жизни ${fmtTime(W.time)}</div><div class="o">Уничтожено врагов : ${W.kills}</div></div>
    ${statsHtml()}
    <button class="resume">Продолжить игру</button>
    <div class="roundbtns">
      <button class="rb" data-k="magic"><img src="art/ui/pause_magic.webp"></button>
      <button class="rb" data-k="art"><img src="art/ui/pause_art.webp"></button>
      <button class="rb" data-k="syn"><img src="art/ui/pause_syn.webp"></button>
      <button class="rb quit" data-k="quit"><span>✕</span></button>
    </div>`);
  m.querySelector('.histbtn')!.addEventListener('click', showHistory);
  m.querySelector('.bestbtn-p')!.addEventListener('click', () => showBestiary());
  m.querySelector('.resume')!.addEventListener('click', () => { clearModals(); onResume(); });
  m.querySelectorAll<HTMLButtonElement>('.rb').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.k;
    if (k === 'magic') subPanel('Ваши заклинания', '', spellsHtml(), 'sp-spells');
    if (k === 'art') {
      const panel = subPanel('Ваши артефакты', '', artifactsHtml(), 'sp-arts');
      panel.querySelectorAll<HTMLElement>('.spcard.art').forEach((el) => el.addEventListener('click', () => artifactPopup(artifactById(el.dataset.a!))));
    }
    if (k === 'syn') {
      // Е11+Е12: все синергии значками с кольцом прогресса, 5 колонок; нажатие — то же окно, что из сундука
      const panel = subPanel('Синергии', '', `<div class="syngrid">${SYNERGIES.map((s) => `<div class="syncell">${synChip(s, 0)}</div>`).join('')}</div>`, 'sp-syn');
      panel.querySelectorAll('.chip').forEach((el, i) => el.addEventListener('click', () => synergyPopup(SYNERGIES[i], [])));
    }
    if (k === 'quit') {
      const c = div('modal confirm', '<h1>Завершить забег?</h1><div class="btns"><button class="y">Да</button><button class="n">Нет</button></div>');
      c.querySelector('.y')!.addEventListener('click', () => { clearModals(); onQuit(); });
      c.querySelector('.n')!.addEventListener('click', () => c.remove());
      root().appendChild(c);
    }
  }));
  root().appendChild(m);
}

// ---------------- Жизнь или смерть (Field_Revive) ----------------
export function showRevive(onRevive: () => void, onDie: () => void) {
  clearModals();
  const m = div('modal revive', `
    <div class="rcv">
      <i class="rv-ground"></i><i class="rv-ankh"></i>
      <h1 class="rv-title">RISE AGAIN?</h1>
      <button class="rv-btn rv-yes"><i style="background-image:url('art/ui/rev_select.webp')"></i>Возродиться</button>
      <button class="rv-btn rv-no"><i style="background-image:url('art/ui/rev_cancel.webp')"></i>Умереть</button>
    </div>`);
  m.querySelector('.rv-yes')!.addEventListener('click', () => { clearModals(); onRevive(); });
  m.querySelector('.rv-no')!.addEventListener('click', () => { clearModals(); onDie(); });
  root().appendChild(m);
}

// ---------------- Результат забега (Field_Result): смерть и «зона пройдена» — один экран ----------------
interface ResultOpts { title: string; win?: boolean; onOk: () => void; extra?: { text: string; fn: () => void } }
function showResult(o: ResultOpts) {
  clearModals();
  // End_Battle: награды забега — плашки Obj_ResultRewardSheet01 (золото) / 02 (алмазы), только если > 0; x по их числу N (шаг 145)
  if (!W.test) recordBestTime(); // End_Battle: Array_AreaBestScoreNum[зона] = Game_SurvivalTime, если больше прежнего
  const rw = W.test ? null : runReward(W.waves.won);
  // End_Battle зачисляет и сохраняет сразу, не по кнопке (C_Battle_Manager.c:28148…32255): закрытое приложение награду не теряет
  const undo = rw ? creditRun(rw) : null;
  if (rw) resetSave(); // End_Battle: AutoSaveLocalData_SaveReset (c:32259)
  const sheets = rw ? ([['gold', rw.gold], ['gem', rw.gems]] as [string, number][]).filter(([, v]) => v > 0) : [];
  const sheetsHtml = sheets.map(([k, v], i) => `<div class="dsheet ${k}" style="--x:${(i - (sheets.length - 1) / 2) * 145}"><i></i><b>${v}</b></div>`).join('');
  const m = div(`modal dead dres${o.win ? ' win' : ''}`, `
    <div class="dcv">
      <button class="dstat" aria-label="О персонаже"></button>
      <button class="ddmg" aria-label="История боя"></button>
      <h1 class="dtitle">${esc(o.title)}</h1>
      <i class="dline"></i>
      <div class="darea">Разлом · ${esc(ZONE[W.waves?.zone ?? 1]?.name ?? '')}</div>
      <i class="dico dtime"></i><b class="dnum dtn">${fmtTime(W.time)}</b>
      <i class="dico dkill"></i><b class="dnum dkn">${W.kills}</b>
      ${sheetsHtml}
      ${o.extra ? `<button class="dextra">${esc(o.extra.text)}</button>` : ''}
      <button class="dok">OK</button>
    </div>`);
  m.querySelector('.ddmg')!.addEventListener('click', showHistory);
  m.querySelector('.dstat')!.addEventListener('click', () => subPanel('О персонаже', `Уровень персонажа : ${W.player.level}`, statsHtml(), 'sp-stat'));
  m.querySelector('.dextra')?.addEventListener('click', () => { undo?.(); clearModals(); o.extra!.fn(); });
  m.querySelector('.dok')!.addEventListener('click', () => { clearModals(); o.onOk(); });
  root().appendChild(m);
}

export function showDeath(onRetry: () => void, onMenu: () => void) {
  void onRetry; // у оригинала на экране результата только «OK» (Button_ResultSceneMove) — в главное меню
  showResult({ title: 'THE ABYSS CLAIMS YOU', onOk: onMenu });
}

/** Зона пройдена: тот же экран, заголовок белый «Эксперимент удался» (Text_ResultTitle, строка 2; решения Дениса нет) */
export function showVictory(onMenu: () => void, onContinue?: () => void) {
  showResult({ title: 'Эксперимент удался', win: true, onOk: onMenu, extra: onContinue ? { text: 'Бесконечный режим', fn: onContinue } : undefined });
}
