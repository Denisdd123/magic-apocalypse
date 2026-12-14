import Phaser from 'phaser';

/**
 * Ленивая загрузка картинок заклинаний (2026-12-12): всё сразу = ~1080 МБ текстур → Safari на iPhone падал
 * («Возникла проблема»). Группа (список *_LOAD модуля) грузится, когда маг получает заклинание или когда
 * кто-то впервые ставит картинку из группы (артефакты, слияния). Пока файл грузится, объект ждёт и
 * получает картинку сразу после загрузки.
 */
type List = [string, string][];
const groupOf = new Map<string, List>();
const pathOf = new Map<string, string>();
const loaded = new Set<List>();
const waiting = new Map<string, { o: Phaser.GameObjects.Components.Texture; frame?: string | number }[]>();
let scene: Phaser.Scene | null = null;
let patched = false;

const byName = new Map<string, List>();
const tries = new Map<string, number>();
/** группы, загруженные только заранее (карточка выбора), ещё никем не показанные */
const pre = new Set<List>();
export function registerLazy(list: List, name?: string) { for (const [k, p] of list) { groupOf.set(k, list); pathOf.set(k, p); } if (name) byName.set(name, list); }

/** Заранее (отзыв iPhone, пункт 5): группа заклинания грузится, как только оно на карточке или у мага, а не при первом выстреле */
export function preloadSpell(name: string) {
  const L = byName.get(name);
  if (L && !loaded.has(L)) pre.add(L);
  ensureGroup(L);
}
/** Заклинание у мага — группа нужна насовсем */
export function useSpell(name: string) { const L = byName.get(name); if (L) pre.delete(L); ensureGroup(L); }
/** После выбора: картинки заклинаний, которые были только на карточках (не взяты и ни разу не показаны), — выгрузить.
 *  Иначе память iPhone растёт с каждым экраном выбора, и Safari перезапускает страницу (забег пропадает, отзыв 2026-12-14). */
export function releasePreloaded(keep: (name: string) => boolean) {
  if (!scene) return;
  for (const [name, L] of byName) {
    if (!pre.has(L) || keep(name)) continue;
    pre.delete(L); loaded.delete(L);
    for (const [k] of L) if (scene.textures.exists(k) && !waiting.has(k)) scene.textures.remove(k);
  }
}

export function ensureGroup(list: List | undefined) {
  if (!list || loaded.has(list) || !scene) return;
  loaded.add(list);
  const ld = scene.load;
  let n = 0;
  for (const [k, p] of list) if (!scene.textures.exists(k)) { ld.image(k, p); n++; }
  if (n && !ld.isLoading()) ld.start();
}

/** вызвать один раз в create(): перехват setTexture для ещё не загруженных картинок */
export function initLazy(s: Phaser.Scene) {
  scene = s;
  s.load.on(Phaser.Loader.Events.FILE_COMPLETE, (key: string) => {
    const w = waiting.get(key);
    if (!w) return;
    waiting.delete(key);
    for (const { o, frame } of w) { const x = o as unknown as { __want?: string; scene?: Phaser.Scene }; if (x.scene && x.__want === key) o.setTexture(key, frame); }
  });
  // сбой сети (iPhone): файл не загрузился — повтор через 1.5 с, до 4 попыток (раньше эффект пропадал до конца забега)
  s.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
    const k = file.key, p = pathOf.get(k);
    if (!p || !scene) return;
    const n = (tries.get(k) ?? 0) + 1;
    tries.set(k, n);
    if (n > 4) return;
    setTimeout(() => {
      if (!scene || scene.textures.exists(k)) return;
      scene.load.image(k, p);
      if (!scene.load.isLoading()) scene.load.start();
    }, 1500);
  });
  if (patched) return;
  patched = true;
  type P = { setTexture: (this: Phaser.GameObjects.Components.Texture, key: string | Phaser.Textures.Texture, frame?: string | number) => unknown };
  // миксины Phaser скопированы в прототипы классов — патчим их (Image, Sprite)
  for (const C of [Phaser.GameObjects.Image, Phaser.GameObjects.Sprite]) {
    const proto = C.prototype as unknown as P;
    const orig = proto.setTexture;
    proto.setTexture = function (key, frame) {
      const self = this as unknown as { __want?: string };
      if (typeof key === 'string') {
        self.__want = key;
        const gL = groupOf.get(key);
        if (gL) pre.delete(gL); // картинку кто-то показывает — группа нужна
        if (groupOf.has(key) && scene && !scene.textures.exists(key)) {
          ensureGroup(groupOf.get(key));
          const arr = waiting.get(key) ?? [];
          arr.push({ o: this, frame });
          waiting.set(key, arr);
        }
      } else self.__want = undefined;
      return orig.call(this, key, frame);
    };
  }
}
