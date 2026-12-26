import type {
  CommerceOperationView,
  GiftOfferAudience,
  GiftOfferRule,
  GiftOfferState,
  GiftOfferTally,
  GiftOfferView,
} from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant, FoldSelectOption } from 'fold-ng';

import { formatInstant } from '../operations/operation-schedule';

/**
 * **Ce que l'écran « Cadeaux de commande » dit d'une offre.** L'état et les
 * comptes viennent du serveur, à son horloge : rien n'est recalculé ici.
 */

const STATES: Readonly<
  Record<GiftOfferState, { readonly label: string; readonly variant: FoldBadgeVariant }>
> = {
  scheduled: { label: 'À venir', variant: 'info' },
  open: { label: 'Ouverte', variant: 'success' },
  paused: { label: 'En pause', variant: 'warning' },
  exhausted: { label: 'Épuisée', variant: 'warning' },
  ended: { label: 'Terminée', variant: 'neutral' },
  archived: { label: 'Archivée', variant: 'neutral' },
};

export function stateLabel(state: GiftOfferState): string {
  return STATES[state].label;
}

export function stateVariant(state: GiftOfferState): FoldBadgeVariant {
  return STATES[state].variant;
}

const RULES: Readonly<Record<GiftOfferRule, string>> = {
  per_item: 'Une par article acheté',
  per_order: 'Une par commande',
};

export function ruleLabel(rule: GiftOfferRule): string {
  return RULES[rule];
}

export const RULE_OPTIONS: readonly FoldSelectOption<GiftOfferRule>[] = (
  ['per_item', 'per_order'] as const
).map((value) => ({ value, label: RULES[value] }));

const AUDIENCES: Readonly<Record<GiftOfferAudience, string>> = {
  public: 'Particuliers',
  pro: 'Professionnels',
  both: 'Professionnels et particuliers',
};

export function audienceLabel(audience: GiftOfferAudience): string {
  return AUDIENCES[audience];
}

export const AUDIENCE_OPTIONS: readonly FoldSelectOption<GiftOfferAudience>[] = (
  ['public', 'pro', 'both'] as const
).map((value) => ({ value, label: AUDIENCES[value] }));

const COUNT = new Intl.NumberFormat('fr-FR');

function counted(count: number, one: string, many: string): string {
  return `${COUNT.format(count)} ${count > 1 ? many : one}`;
}

/** « 137 commandes sur 500 ». */
export function ordersPhrase(offer: Pick<GiftOfferView, 'tally' | 'orderLimit'>): string {
  const orders = counted(offer.tally.engagedOrders, 'commande', 'commandes');
  return `${orders} sur ${COUNT.format(offer.orderLimit)}`;
}

/** « dont 120 payées ou sans rien à payer » — le compte du serveur mêle les deux. */
export function paidPhrase(tally: Pick<GiftOfferTally, 'paidOrders'>): string {
  return `dont ${counted(tally.paidOrders, 'payée', 'payées')} ou sans rien à payer`;
}

/** « 312 cadeaux donnés sur 600 au plus », ou « 312 cadeaux donnés, sans maximum ». */
export function giftsPhrase(offer: Pick<GiftOfferView, 'tally' | 'maxGifts'>): string {
  const given = counted(offer.tally.engagedGifts, 'cadeau donné', 'cadeaux donnés');
  return offer.maxGifts === null
    ? `${given}, sans maximum`
    : `${given} sur ${COUNT.format(offer.maxGifts)} au plus`;
}

/** « Du … au … », ou « À partir du …, sans fin » — en heure de Paris. */
export function windowPhrase(offer: Pick<GiftOfferView, 'startsAt' | 'endsAt'>): string {
  const start = formatInstant(offer.startsAt);
  return offer.endsAt === null
    ? `À partir du ${start}, sans fin`
    : `Du ${start} au ${formatInstant(offer.endsAt)}`;
}

/**
 * Pourquoi l'article et la règle sont figés, et quoi faire à la place ; `null` tant
 * qu'aucune commande n'a l'offre. Le reste annoncé est celui du serveur.
 */
export function frozenReason(
  tally: Pick<GiftOfferTally, 'engagedOrders' | 'remainingOrders'>,
): string | null {
  if (tally.engagedOrders === 0) {
    return null;
  }
  const who = counted(tally.engagedOrders, 'commande porte', 'commandes portent');
  return (
    `${who} déjà ce cadeau : l'article et la règle ne changent plus. ` +
    `Pour en changer, mettez cette offre en pause, puis créez une nouvelle offre${restPhrase(tally.remainingOrders)}.`
  );
}

/** « , avec le reste pour nombre de commandes : 363 » ; rien quand il n'en reste pas. */
function restPhrase(remaining: number): string {
  return remaining > 0
    ? `, avec le reste pour nombre de commandes : ${COUNT.format(remaining)}`
    : '';
}

/**
 * Le nom d'une opération ; sa clé quand la liste n'est pas lue ou ne la
 * connaît pas — jamais un nom inventé.
 */
export function operationName(
  key: string,
  operations: readonly Pick<CommerceOperationView, 'key' | 'name'>[] | null,
): string {
  return operations?.find((operation) => operation.key === key)?.name.fr ?? key;
}

/**
 * Les opérations qu'une offre peut suivre : ni archivées ni terminées. Celle
 * que l'offre porte déjà y reste toujours, sans quoi le champ paraîtrait vide.
 */
export function operationOptions(
  operations: readonly CommerceOperationView[] | null,
  current: string | null,
): readonly FoldSelectOption<string>[] {
  const running = (operations ?? []).filter(
    (operation) => operation.archivedAt === null && operation.state !== 'ended',
  );
  const options = running.map(({ key, name }) => ({ value: key, label: name.fr }));
  return current === null || running.some(({ key }) => key === current)
    ? options
    : [{ value: current, label: operationName(current, operations) }, ...options];
}
