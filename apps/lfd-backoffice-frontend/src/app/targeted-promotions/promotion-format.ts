import type { PromotionLifecycleState, PromotionView } from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant } from 'fold-ng';

/**
 * **Les mots de l'écran Promotions** — purs, partagés par la liste, la
 * fiche et la carte du site.
 */

export const STATE_LABEL: Readonly<Record<PromotionLifecycleState, string>> = {
  active: 'Active',
  scheduled: 'Programmée',
  paused: 'En pause',
  ended: 'Terminée',
  archived: 'Archivée',
};

export const STATE_VARIANT: Readonly<Record<PromotionLifecycleState, FoldBadgeVariant>> = {
  active: 'success',
  scheduled: 'info',
  paused: 'warning',
  ended: 'neutral',
  archived: 'neutral',
};

const BP_PER_PERCENT = 100;
const MILLICENTS_PER_EURO = 100_000;
const CENTS_PER_EURO = 100;

const EUROS = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const PERCENT = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

/** L'effet, dans son unité : « −20 % », « −0,50 € l'unité », « prix posé 1,20 € ». */
export function effectPhrase(effect: PromotionView['effect']): string {
  switch (effect.kind) {
    case 'percent_off':
      return `−${PERCENT.format(effect.value / BP_PER_PERCENT)} %`;
    case 'unit_amount_off':
      return `−${EUROS.format(effect.value / MILLICENTS_PER_EURO)} l'unité`;
    case 'fixed_unit_price':
      return `Prix posé ${EUROS.format(effect.value / MILLICENTS_PER_EURO)}`;
    case 'basket_amount_off':
      return `−${EUROS.format(effect.value / CENTS_PER_EURO)} sur le panier`;
    case 'free_delivery':
      return 'Livraison offerte';
  }
}

/** Le panier minimum d'une livraison offerte : « dès 50,00 € HT ». */
export function minBasketPhrase(cents: number): string {
  return `dès ${EUROS.format(cents / CENTS_PER_EURO)} HT`;
}

/** L'origine d'une promotion reprise, en mots ; `null` pour une saisie. */
export function originPhrase(legacySource: string | null): string | null {
  if (legacySource === null) {
    return null;
  }
  return legacySource.startsWith('pickup_discount:')
    ? 'Reprise de la remise de retrait du site'
    : "Reprise d'une règle des Règles de prix (étage promotion)";
}
