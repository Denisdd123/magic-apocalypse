/** Ультимейты: какие уже сделаны (ветка в заклинании, ULTIMATES.md «В»), портрет оригинала */
export const ULT_DONE = new Set([5, 35, 10, 14, 16, 24, 34, 51]);
/** Resources/spritedata/sprite_ability/Ultimate{N}Portrait (512², lossless) */
export const ultPortrait = (j: number) => `${import.meta.env.BASE_URL}art/ult/Ultimate${j}Portrait.webp`;
