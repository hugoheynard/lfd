import { formatCents } from '@lfd/b2b-ui/order';
import type { FoldViewToggleOption } from 'fold-ng';

const GRAMS_PER_KILO = 1_000;

function oneDecimal(value: number): string {
  return value.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
}

/** « 1 pièce », « 12 pièces ». */
function piecesLabel(pieces: number): string {
  return `${pieces.toLocaleString('fr-FR')} ${pieces === 1 ? 'pièce' : 'pièces'}`;
}

/** « 850 g », « 3,4 kg ». */
function weightLabel(grams: number): string {
  return grams < GRAMS_PER_KILO
    ? `${grams.toLocaleString('fr-FR')} g`
    : `${oneDecimal(grams / GRAMS_PER_KILO)} kg`;
}

/**
 * La quantité vendue, en mots : « 12 pièces », « 3,4 kg », ou les deux côte à
 * côte quand un même produit s'est vendu des deux façons. Les grammes ne
 * s'ajoutent jamais aux pièces : chaque unité garde son compte
 * (`les-ventes-par-produit.md`). Un tiret quand rien ne s'est vendu.
 */
export function quantityLabel(pieces: number, weightGrams: number): string {
  const parts: string[] = [];
  if (pieces > 0) {
    parts.push(piecesLabel(pieces));
  }
  if (weightGrams > 0) {
    parts.push(weightLabel(weightGrams));
  }
  return parts.length === 0 ? '—' : parts.join(' · ');
}

const PERCENT = 100;

/** « 12,4 % » : une décimale, sans quoi la moitié du classement ferait « 1 % ». */
export function shareLabel(part: number, total: number): string {
  return total === 0 ? '—' : `${oneDecimal((part / total) * PERCENT)} %`;
}

/**
 * L'écart entre la somme des produits et le CA marchandises de la page Chiffre
 * d'affaires : les remises portées par la commande, que les lignes ne
 * connaissent pas. Signé : « +12,00 € » quand les lignes dépassent.
 */
export function gapLabel(linesHtCents: number, goodsHtCents: number): string {
  const gap = linesHtCents - goodsHtCents;
  if (gap === 0) {
    return 'aucun écart';
  }
  return gap > 0 ? `+${formatCents(gap)}` : `−${formatCents(-gap)}`;
}

/** Les seuils proposés pour « endormi », en jours sans commande. */
export const DORMANT_DAYS_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: '30', label: '30 jours' },
  { value: '60', label: '60 jours' },
  { value: '90', label: '90 jours' },
];

export function dormantDaysOf(value: string): number | null {
  return DORMANT_DAYS_OPTIONS.some((option) => option.value === value) ? Number(value) : null;
}
