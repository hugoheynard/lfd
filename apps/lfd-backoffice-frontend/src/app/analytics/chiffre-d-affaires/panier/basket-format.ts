import {
  BASKET_CLIENTELES,
  BASKET_GRAINS,
  BASKET_TIERS,
  type BasketClientele,
  type BasketFamily,
  type BasketGrain,
  type BasketTier,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import type { FoldViewToggleOption } from 'fold-ng';

/** La valeur de « Tous » dans le sélecteur ; jamais envoyée au serveur. */
export const ALL_CLIENTELES = 'all';

const CLIENTELE_WORDS: Readonly<Record<BasketClientele, string>> = {
  pro: 'Pros',
  public: 'Particuliers',
};

export const BASKET_CLIENTELE_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: ALL_CLIENTELES, label: 'Tous' },
  ...BASKET_CLIENTELES.map((value) => ({ value, label: CLIENTELE_WORDS[value] })),
];

/** `null` : tous, y compris pour une valeur inconnue. */
export function basketClienteleOf(value: string): BasketClientele | null {
  return BASKET_CLIENTELES.find((clientele) => clientele === value) ?? null;
}

const GRAIN_WORDS: Readonly<Record<BasketGrain, string>> = { week: 'Semaines', month: 'Mois' };

export const BASKET_GRAIN_OPTIONS: readonly FoldViewToggleOption[] = BASKET_GRAINS.map((value) => ({
  value,
  label: GRAIN_WORDS[value],
}));

export function basketGrainOf(value: string): BasketGrain | null {
  return BASKET_GRAINS.find((grain) => grain === value) ?? null;
}

export const TIER_LABELS: Readonly<Record<BasketTier, string>> = {
  under_20: 'Moins de 20 €',
  from_20: '20 à 50 €',
  from_50: '50 à 100 €',
  from_100: '100 € et plus',
};

/** Du plus clair au plus foncé : une taille est un ordre, pas une catégorie. */
export const TIER_COLORS: Readonly<Record<BasketTier, string>> = {
  under_20: '#bfdbfe',
  from_20: '#60a5fa',
  from_50: '#2563eb',
  from_100: '#1e3a8a',
};

export const TIERS = BASKET_TIERS;

/**
 * Assez de teintes pour toutes les familles du catalogue : au-delà, elles se
 * répètent, et deux familles voisines d'un empilement n'en feraient plus qu'une.
 * Les plus franches d'abord.
 */
export const FAMILY_COLORS = [
  '#3b82f6',
  '#f59e0b',
  '#10b981',
  '#8b5cf6',
  '#ef4444',
  '#06b6d4',
  '#ec4899',
  '#84cc16',
  '#f97316',
  '#6366f1',
  '#14b8a6',
  '#1e40af',
  '#92400e',
  '#065f46',
  '#5b21b6',
  '#991b1b',
  '#155e75',
  '#9d174d',
  '#3f6212',
  '#fdba74',
  '#a5b4fc',
  '#5eead4',
  '#fcd34d',
  '#93c5fd',
  '#0ea5e9',
  '#d946ef',
  '#eab308',
  '#7c2d12',
  '#be185d',
  '#0f766e',
] as const;
const OUTSIDE_CATALOGUE = '#64748b';

/** La clé d'une famille à l'écran ; « Hors catalogue » n'a pas d'identifiant. */
export function familyKeyOf(familyId: string | null): string {
  return familyId ?? 'hors-catalogue';
}

/**
 * **La couleur de chaque famille**, la même dans tous les diagrammes de la vue
 * et d'une période à l'autre : elle suit le nom, jamais le rang des ventes.
 */
export function familyColorsOf(families: readonly BasketFamily[]): ReadonlyMap<string, string> {
  const names = new Map(families.map((family) => [familyKeyOf(family.familyId), family]));
  const sorted = [...names.values()]
    .filter((family) => family.familyId !== null)
    .sort((left, right) => left.name.localeCompare(right.name, 'fr'));
  const colors = new Map(
    sorted.map((family, index) => [
      familyKeyOf(family.familyId),
      FAMILY_COLORS[index % FAMILY_COLORS.length] ?? OUTSIDE_CATALOGUE,
    ]),
  );
  return colors.set(familyKeyOf(null), OUTSIDE_CATALOGUE);
}

/** « +1,90 € », « −0,40 € », « Stable ». */
export function centsGap(current: number, previous: number): string {
  const gap = current - previous;
  if (gap === 0) {
    return 'Stable';
  }
  return `${gap > 0 ? '+' : '−'}${formatCents(Math.abs(gap))}`;
}
