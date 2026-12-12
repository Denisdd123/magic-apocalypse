// Мета-прогресс оригинала: «Подопытные» (실험체) и «Исследование» (연구). СГЕНЕРИРОВАНО из таблиц оригинала
// (research/apk/tables/*.txt) скриптом-разовым; числа не трогать руками — сверять с таблицами.
// Разбор и раскладка экранов — docs/orig/META_RESEARCH.md.

/** Цена подопытного, алмазы: Dictionary_Class «요구레벨» строк 41–65 (у всех 800); №1 «Чародей» открыт с начала (Array_ExperimentON[1]) */
export const SUBJECT_PRICE = 800;

export interface SubjectDef {
  /** номер подопытного 1…25 (= Game_ApplyExperimentID; спрайт мага AUnit{n}) */
  n: number;
  /** строка Dictionary_Class (40 + n) */
  row: number;
  name: string; en: string;
  /** «요구레벨» — цена в алмазах */
  price: number;
  /** стартовые артефакты выбранного подопытного: «특수값01..05» ≥ 1 → List_ArtifactObtain (V_Ability_Manager.Start_Ability @0x1101460) */
  arts: number[];
  /** «효과ID_NN / 값» — бонус «для всех классов»: действует от КАЖДОГО купленного подопытного (Learn 90041+i) */
  eff: [number, number][];
  /** «효과 설명줄» — строка бонуса (розовая, #FF76DE) */
  text: string;
}
/** Dictionary_Class строки 41–65 (유형 = 실험체) */
export const SUBJECTS: SubjectDef[] = [
  {n: 1, row: 41, name: "Чародей", en: "Wizard", price: 800, arts: [], eff: [[151, 5]], text: "Урон магических пуль +5% (для всех классов)"},
  {n: 2, row: 42, name: "Астроном", en: "Astronomer", price: 800, arts: [113], eff: [[306, 5]], text: "Урон спутников +5% (для всех классов)"},
  {n: 3, row: 43, name: "Криомант", en: "Cryomancer", price: 800, arts: [80], eff: [[371, 5]], text: "Урон ледяных игл +5% (для всех классов)"},
  {n: 4, row: 44, name: "Шаман", en: "Shaman", price: 800, arts: [139], eff: [[211, 5]], text: "Урон молний +5% (для всех классов)"},
  {n: 5, row: 45, name: "Чернокнижник", en: "Warlock", price: 800, arts: [140], eff: [[321, 5]], text: "Урон метеоритов +5% (для всех классов)"},
  {n: 6, row: 46, name: "Арканист", en: "Arcanist", price: 800, arts: [56], eff: [[4, 2]], text: "Атака +2% (для всех классов)"},
  {n: 7, row: 47, name: "Призыватель", en: "Summoner", price: 800, arts: [93], eff: [[271, 5]], text: "Урон духов +5% (для всех классов)"},
  {n: 8, row: 48, name: "Епископ", en: "Bishop", price: 800, arts: [108], eff: [[23, 2]], text: "Получаемый урон -2% (для всех классов)"},
  {n: 9, row: 49, name: "Мистик", en: "Occultist", price: 800, arts: [119], eff: [[531, 5]], text: "Урон таинственных лучей +5% (для всех классов)"},
  {n: 10, row: 50, name: "Друид", en: "Druid", price: 800, arts: [141], eff: [[391, 5]], text: "Урон вихря +5% (для всех классов)"},
  {n: 11, row: 51, name: "Пиромант", en: "Pyromancer", price: 800, arts: [138], eff: [[181, 5]], text: "Урон огненных шаров +5% (для всех классов)"},
  {n: 12, row: 52, name: "Колдун", en: "Sorcerer", price: 800, arts: [142], eff: [[421, 5]], text: "Урон электрического удара +5% (для всех классов)"},
  {n: 13, row: 53, name: "Алхимик", en: "Alchemist", price: 800, arts: [143], eff: [[481, 5]], text: "Урон энергетических пуль +5% (для всех классов)"},
  {n: 14, row: 54, name: "Ученый", en: "Scholar", price: 800, arts: [221], eff: [[38, 2]], text: "Получение маны +2% (для всех классов)"},
  {n: 15, row: 55, name: "Ведьма", en: "Witch", price: 800, arts: [148], eff: [[581, 5]], text: "Урон лавовой области +5% (для всех классов)"},
  {n: 16, row: 56, name: "Электромант", en: "Electromancer", price: 800, arts: [205], eff: [[291, 5]], text: "Урон области электротока +5% (для всех классов)"},
  {n: 17, row: 57, name: "Заклинатель", en: "Arbiter", price: 800, arts: [146], eff: [[251, 5]], text: "Урон цунами +5% (для всех классов)"},
  {n: 18, row: 58, name: "Архимаг", en: "Archmage", price: 800, arts: [99], eff: [[6, 1]], text: "Время перезарядки всех заклинаний -1% (для всех классов)"},
  {n: 19, row: 59, name: "Археолог", en: "Archaeologist", price: 800, arts: [167], eff: [[40, 5]], text: "Радиус сбора предметов +5% (для всех классов)"},
  {n: 20, row: 60, name: "Фокусник", en: "Magician", price: 800, arts: [97], eff: [[14, 1]], text: "Шанс критического удара +1% (для всех классов)"},
  {n: 21, row: 61, name: "Маг", en: "Mage", price: 800, arts: [145], eff: [[511, 5]], text: "Урон метели +5% (для всех классов)"},
  {n: 22, row: 62, name: "Боевой маг", en: "Battlemage", price: 800, arts: [150], eff: [[601, 5]], text: "Урон световых вспышек +5% (для всех классов)"},
  {n: 23, row: 63, name: "Полководец", en: "Warlord", price: 800, arts: [144], eff: [[461, 5]], text: "Урон испепеления +5% (для всех классов)"},
  {n: 24, row: 64, name: "Темный маг", en: "Black Mage", price: 800, arts: [172], eff: [[8, 2]], text: "Размер всех заклинаний +2% (для всех классов)"},
  {n: 25, row: 65, name: "Тыквоголовый Джек", en: "Jack o’ Lantern", price: 800, arts: [92], eff: [[25, 1]], text: "Шанс уклонения +1% (для всех классов)"},
];

export interface ResearchDef {
  /** номер кнопки Button_ResearchNN (1…22) = индекс Array_Research_Level */
  n: number;
  /** строка Dictionary_Ability (260 + n) */
  id: number;
  name: string; en: string;
  /** «최대레벨» */
  max: number;
  /** [ID эффекта, значение 1-го уровня, шаг за уровень («특수값0K» для K-го эффекта)]: AbilityStatApply (V_Ability_Manager.c:74184) —
   *  для 유형 = 연구 к значению K-го эффекта прибавляется 특수값0K за каждый уровень сверх 1-го */
  eff: [number, number, number][];
  /** значение и шаг первого эффекта (для текста «□»); у 282 — стартовая мана-валюта 50 за уровень */
  base: number; step: number;
  /** «효과 설명줄» с цветом */
  lines: { color: string; text: string }[];
}
/** Dictionary_Ability строки 261–282 (유형 = 연구); сетка 5-5-4-4-4 (Button_Research01..22) */
export const RESEARCH: ResearchDef[] = [
  {"n": 1, "id": 261, "name": "Интеллект", "en": "Intelligence", "max": 6, "eff": [[4, 5, 5]], "base": 5, "step": 5, "lines": [{"color": "#E1FFAF", "text": "Атака +□%"}]},
  {"n": 2, "id": 262, "name": "Живучесть", "en": "Vitality", "max": 6, "eff": [[20, 20, 10], [36, 10, 5]], "base": 20, "step": 10, "lines": [{"color": "#E1FFAF", "text": "Максимальное здоровье +□%"}, {"color": "#E1FFAF", "text": "Исцеление от крупицы жизни +□%"}]},
  {"n": 3, "id": 263, "name": "Очистка маны", "en": "Mana Refining", "max": 6, "eff": [[38, 5, 3]], "base": 5, "step": 3, "lines": [{"color": "#E1FFAF", "text": "Получение маны +□%"}]},
  {"n": 4, "id": 264, "name": "Быстрый запуск", "en": "Fast Casting", "max": 6, "eff": [[6, 2, 2]], "base": 2, "step": 2, "lines": [{"color": "#E1FFAF", "text": "Время перезарядки всех заклинаний -□%"}]},
  {"n": 5, "id": 265, "name": "Меткость", "en": "Snipe", "max": 6, "eff": [[14, 1, 1]], "base": 1, "step": 1, "lines": [{"color": "#E1FFAF", "text": "Шанс критического удара +□%"}]},
  {"n": 6, "id": 266, "name": "Сопротивляемость", "en": "Resistance", "max": 4, "eff": [[23, 5, 5]], "base": 5, "step": 5, "lines": [{"color": "#E1FFAF", "text": "Получаемый урон -□%"}]},
  {"n": 7, "id": 267, "name": "Ловкость", "en": "Agility", "max": 4, "eff": [[25, 5, 5]], "base": 5, "step": 5, "lines": [{"color": "#E1FFAF", "text": "Шанс уклонения +□%"}]},
  {"n": 8, "id": 268, "name": "Ускорение", "en": "Haste", "max": 4, "eff": [[30, 5, 5]], "base": 5, "step": 5, "lines": [{"color": "#E1FFAF", "text": "Скорость передвижения +□%"}]},
  {"n": 9, "id": 269, "name": "Оживление", "en": "Regeneration", "max": 4, "eff": [[24, 5, 5]], "base": 5, "step": 5, "lines": [{"color": "#E1FFAF", "text": "Доля восстановления здоровья в сек. +□□□%"}]},
  {"n": 10, "id": 270, "name": "Поиск", "en": "Explorer", "max": 4, "eff": [[40, 20, 10]], "base": 20, "step": 10, "lines": [{"color": "#E1FFAF", "text": "Радиус сбора предметов +□%"}]},
  {"n": 11, "id": 271, "name": "Рассеивание", "en": "Arcane Effuse", "max": 4, "eff": [[8, 3, 3]], "base": 3, "step": 3, "lines": [{"color": "#E1FFAF", "text": "Размер всех заклинаний +□%"}]},
  {"n": 12, "id": 272, "name": "Концентрация", "en": "Concentration", "max": 4, "eff": [[10, 5, 5]], "base": 5, "step": 5, "lines": [{"color": "#E1FFAF", "text": "Длительность всех заклинаний +□%"}]},
  {"n": 13, "id": 273, "name": "Переработка", "en": "Recycle", "max": 4, "eff": [[61, 10, 5]], "base": 10, "step": 5, "lines": [{"color": "#E1FFAF", "text": "Опция возврата маны возвращает на 〈□%〉 больше"}]},
  {"n": 14, "id": 274, "name": "Анализ", "en": "Analysis", "max": 5, "eff": [[58, 5, 5]], "base": 5, "step": 5, "lines": [{"color": "#EBEBEB", "text": "Шанс того, что заклинаний на выбор станет [4], возрастает на 〈□%〉."}]},
  {"n": 15, "id": 275, "name": "Благословение", "en": "Blessing", "max": 3, "eff": [[135, 10, 10]], "base": 10, "step": 10, "lines": [{"color": "#E1FFAF", "text": "Время действия [рун] увеличивается на 〈□%〉."}]},
  {"n": 16, "id": 276, "name": "Пробуждение", "en": "Awakening", "max": 5, "eff": [[60, 5, 5], [86, 1, 0]], "base": 5, "step": 5, "lines": [{"color": "#EBEBEB", "text": "При [повышении уровня] рядом с персонажем происходит [взрыв] и восстанавливается 〈□%〉 [здоровья]."}]},
  {"n": 17, "id": 277, "name": "Развитие", "en": "Growth", "max": 4, "eff": [[125, 2, 1]], "base": 2, "step": 1, "lines": [{"color": "#EBEBEB", "text": "При каждом [20-м] повышении уровня [атака] и [максимальное здоровье] повышаются на 〈□%〉."}]},
  {"n": 18, "id": 278, "name": "Поддержка", "en": "Support", "max": 6, "eff": [[132, 10, 10]], "base": 10, "step": 10, "lines": [{"color": "#EBEBEB", "text": "В начале игры рядом с персонажем появляется на 〈□%〉 больше [крупиц маны]."}]},
  {"n": 19, "id": 279, "name": "Удача", "en": "Luck", "max": 5, "eff": [[71, 10, 5]], "base": 10, "step": 5, "lines": [{"color": "#EBEBEB", "text": "Предметы появляются на поле на 〈□%〉 чаще."}]},
  {"n": 20, "id": 280, "name": "Добыча", "en": "Loot", "max": 6, "eff": [[127, -5, -3]], "base": -5, "step": -3, "lines": [{"color": "#EBEBEB", "text": "Частота появления [сундуков с сокровищами] увеличивается на 〈□%〉"}]},
  {"n": 21, "id": 281, "name": "Торг", "en": "Bargain", "max": 5, "eff": [[26, -1, -1]], "base": -1, "step": -1, "lines": [{"color": "#EBEBEB", "text": "Все товары у [Торговца] продаются со скидкой 〈+□%〉"}]},
  {"n": 22, "id": 282, "name": "Поддержка", "en": "Support", "max": 6, "eff": [], "base": 50, "step": 50, "lines": [{"color": "#EBEBEB", "text": "В начале игры вы получаете 〈□〉 《Ресурса Сфера маны》."}]},
];

/** Dictionary_AllStat «연구포인트 적용»: цена N-го купленного очка исследования (золото), индекс = N (0 — пусто). Не зависит от пункта. */
export const RESEARCH_COST: number[] = [0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 6000, 7000, 8000, 9000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 33000, 36000, 39000, 42000, 45000, 50000, 55000, 60000, 65000, 70000, 80000, 90000, 100000, 110000, 120000, 130000, 140000, 150000, 160000, 170000, 180000, 190000, 200000, 220000, 240000, 260000, 280000, 300000, 320000, 340000, 360000, 380000, 400000, 450000, 500000, 550000, 600000, 650000, 700000, 750000, 800000, 850000, 900000, 950000, 1000000, 1100000, 1200000, 1300000, 1400000, 1500000, 1600000, 1700000, 1800000, 1900000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000, 2000000];

/** Dictionary_Explain: «구역 골드 보상 배율» (BounsPointRate, %), «구역 보석 보상 일반» (в End_Battle не читается — только для справки),
 *  «구역 보석 보상 무한01..05» — алмазы за время в End_Battle (C_Battle_Manager.c:28146+, ветка зон ≠ 12, 13, 14) */
export const ZONE_REWARD: Record<number, { gold: number; gemNormal: number; gemInf: number[] }> = {"1": {"gold": 120, "gemNormal": 15, "gemInf": [8, 8, 8, 7, 3]}, "2": {"gold": 150, "gemNormal": 18, "gemInf": [10, 10, 10, 9, 4]}, "3": {"gold": 180, "gemNormal": 21, "gemInf": [12, 11, 10, 9, 5]}, "4": {"gold": 210, "gemNormal": 23, "gemInf": [13, 12, 11, 10, 5]}, "5": {"gold": 240, "gemNormal": 24, "gemInf": [13, 12, 11, 10, 6]}, "6": {"gold": 270, "gemNormal": 25, "gemInf": [14, 13, 12, 11, 6]}, "7": {"gold": 300, "gemNormal": 27, "gemInf": [15, 14, 13, 12, 7]}, "8": {"gold": 330, "gemNormal": 29, "gemInf": [16, 15, 14, 13, 7]}, "9": {"gold": 360, "gemNormal": 30, "gemInf": [17, 16, 15, 14, 8]}, "10": {"gold": 380, "gemNormal": 31, "gemInf": [17, 16, 15, 14, 8]}, "11": {"gold": 400, "gemNormal": 32, "gemInf": [18, 17, 16, 15, 8]}, "12": {"gold": 500, "gemNormal": 0, "gemInf": [10, 12, 15, 18, 20]}, "13": {"gold": 400, "gemNormal": 0, "gemInf": [12, 0, 0, 0, 0]}, "14": {"gold": 400, "gemNormal": 0, "gemInf": [20, 0, 0, 0, 0]}, "15": {"gold": 0, "gemNormal": 0, "gemInf": [0, 0, 0, 0, 0]}};

/** Дневник (Dictionary_Explain ID002): зона, условие (время, с), открывает зону, награда алмазами — End_Battle при победе (+0x1d4 == 1) */
export const JOURNAL: { id: number; zone: number; cond: number; unlock: number; gems: number }[] = [{"id": 1, "zone": 1, "cond": 720, "unlock": 2, "gems": 200}, {"id": 2, "zone": 2, "cond": 720, "unlock": 3, "gems": 300}, {"id": 3, "zone": 3, "cond": 900, "unlock": 4, "gems": 300}, {"id": 4, "zone": 4, "cond": 900, "unlock": 5, "gems": 300}, {"id": 5, "zone": 5, "cond": 900, "unlock": 6, "gems": 300}, {"id": 6, "zone": 6, "cond": 900, "unlock": 7, "gems": 300}, {"id": 7, "zone": 7, "cond": 1080, "unlock": 8, "gems": 400}, {"id": 8, "zone": 8, "cond": 1080, "unlock": 9, "gems": 400}, {"id": 9, "zone": 9, "cond": 1080, "unlock": 10, "gems": 400}, {"id": 10, "zone": 10, "cond": 1080, "unlock": 11, "gems": 400}, {"id": 11, "zone": 11, "cond": 1080, "unlock": 12, "gems": 400}, {"id": 12, "zone": 12, "cond": 1800, "unlock": 13, "gems": 500}, {"id": 13, "zone": 13, "cond": 1500, "unlock": 14, "gems": 500}, {"id": 14, "zone": 14, "cond": 1500, "unlock": 15, "gems": 500}, {"id": 15, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 16, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 17, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 18, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 19, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 20, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 21, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 22, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 23, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 24, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 25, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 26, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 27, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 28, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 29, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 30, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 31, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 32, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 33, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 34, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 35, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 36, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 37, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 38, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 39, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 40, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 41, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 42, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 43, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 44, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 45, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 46, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 47, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 48, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 49, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 50, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 51, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 52, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 53, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 54, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 55, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 56, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 57, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 58, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 59, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 60, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 61, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 62, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 63, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 64, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 65, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 66, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 67, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 68, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 69, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 70, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 71, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 72, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 73, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 74, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 75, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 76, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 77, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 78, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 79, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 80, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 81, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 82, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 83, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 84, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 85, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 86, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 87, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 88, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 89, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 90, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 91, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 92, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 93, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 94, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 95, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 96, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 97, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 98, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 99, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 100, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 101, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 102, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 103, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 104, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 105, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 106, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 107, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 108, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 109, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 110, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 111, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 112, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 113, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 114, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 115, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 116, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 117, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}, {"id": 118, "zone": 0, "cond": 0, "unlock": 0, "gems": 0}];
