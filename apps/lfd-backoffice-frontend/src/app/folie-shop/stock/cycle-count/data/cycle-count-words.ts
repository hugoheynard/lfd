import type {
  FolieShopCountCadenceView,
  FolieShopCycleCountLineView,
  FolieShopCycleCountListView,
  FolieShopItemClass,
} from '@lfd/backoffice-contracts';

import { expectedDayLabel } from '../../data/incoming-stock';

const MONTHS_PER_YEAR = 12;

/** « Tous les mois », « Tous les 3 mois », « Tous les ans », « Tous les 2 ans ». */
export function everyLabel(months: number): string {
  if (months === 1) {
    return 'Tous les mois';
  }
  if (months === MONTHS_PER_YEAR) {
    return 'Tous les ans';
  }
  return months % MONTHS_PER_YEAR === 0
    ? `Tous les ${String(months / MONTHS_PER_YEAR)} ans`
    : `Tous les ${String(months)} mois`;
}

/** Ce que veut dire la classe d'un article, sans dire « A », « B » ni « C ». */
export function frequencyLabel(
  itemClass: FolieShopItemClass,
  { aMonths, bMonths, cMonths }: FolieShopCountCadenceView,
): string {
  return everyLabel({ A: aMonths, B: bMonths, C: cMonths }[itemClass]);
}

export function lastCountLabel({ lastCountedOn }: FolieShopCycleCountLineView): string {
  return lastCountedOn === null ? 'Jamais compté' : expectedDayLabel(lastCountedOn);
}

function articlesLabel(count: number): string {
  return `${String(count)} ${count > 1 ? 'articles' : 'article'}`;
}

/** Où on en est : ce qu'il reste, et de quoi s'y mettre. */
export function progressLabel({ dueCount, lines }: FolieShopCycleCountListView): {
  readonly title: string;
  readonly text: string;
} {
  const title = `${articlesLabel(dueCount)} à compter`;
  const days = lines.length === 0 ? 0 : Math.ceil(dueCount / lines.length);
  const pace =
    days > 1
      ? `En voici ${String(lines.length)} pour aujourd’hui, les plus pressés : à ce rythme, le tour est fait en ${String(days)} fois.`
      : 'Ils sont tous dans cette liste : après eux, c’est fini.';
  // La liste met les jamais comptés devant les échéances : s'il n'y a qu'eux, on commence.
  const starting = lines.every(({ lastCountedOn }) => lastCountedOn === null);
  return {
    title,
    text: starting
      ? `Ces articles n’ont pas encore été comptés ici : c’est normal au début. ${pace}`
      : pace,
  };
}
