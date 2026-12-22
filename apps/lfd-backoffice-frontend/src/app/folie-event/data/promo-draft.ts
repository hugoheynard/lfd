import { instantToLocal, localToInstant } from '@lfd/contracts';
import type {
  FolieEventPromoCodeView,
  FolieEventPromoTerms,
  FolieEventTicketTypeView,
} from '@lfd/backoffice-contracts';

import { centsOf, eurosOf } from './amounts';

export type PromoDiscountKind = 'percent' | 'amount';

const MAX_PERCENT = 99;

/** Un code promo tel qu'on le saisit : les dates en jour et heure de Paris. */
export interface PromoDraft {
  readonly code: string;
  readonly kind: PromoDiscountKind;
  readonly percent: number | null;
  readonly euros: string;
  readonly ticketTypeIds: readonly string[];
  readonly maxUses: number | null;
  readonly fromDay: string;
  readonly fromTime: string;
  readonly untilDay: string;
  readonly untilTime: string;
}

type HeldTerms = Pick<FolieEventPromoTerms, 'validFrom' | 'validUntil'>;

type Bound =
  | { readonly ok: true; readonly instant: string | null }
  | { readonly ok: false; readonly problem: string };

/** La saisie de départ. Un tarif visé que l'événement n'a plus n'y entre pas. */
export function promoDraftOf(
  held: FolieEventPromoCodeView | null,
  ticketTypes: readonly FolieEventTicketTypeView[],
): PromoDraft {
  const from = momentOf(held?.validFrom ?? null);
  const until = momentOf(held?.validUntil ?? null);
  const amount = held?.amountOffCents ?? null;
  return {
    code: held?.code ?? '',
    kind: amount === null ? 'percent' : 'amount',
    percent: held?.percentOff ?? null,
    euros: amount === null ? '' : eurosOf(amount),
    ticketTypeIds: ticketTypes
      .map(({ id }) => id)
      .filter((id) => held?.ticketTypeIds.includes(id) === true),
    maxUses: held?.maxUses ?? null,
    fromDay: from.day,
    fromTime: from.time,
    untilDay: until.day,
    untilTime: until.time,
  };
}

/** Ce qui empêche une date de partir, en une phrase ; `null` : rien. */
export function windowProblem(draft: PromoDraft, held: HeldTerms | null): string | null {
  const [from, until] = boundsOf(draft, held);
  if (!from.ok) {
    return from.problem;
  }
  return until.ok ? null : until.problem;
}

/**
 * Ce qui part, ou `null` s'il manque quelque chose ou si une saisie est
 * illisible. Les règles de fond (plancher, billet gratuit, maximum déjà
 * dépassé, fin avant le début) sont à l'API, qui les refuse dans ses mots.
 */
export function promoTermsOf(
  draft: PromoDraft,
  held: HeldTerms | null,
): FolieEventPromoTerms | null {
  const { kind, percent, euros, ticketTypeIds, maxUses } = draft;
  const [from, until] = boundsOf(draft, held);
  const discount = kind === 'percent' ? percent : centsOf(euros);
  if (
    !from.ok ||
    !until.ok ||
    discount === null ||
    !isDiscount(kind, discount) ||
    ticketTypeIds.length === 0 ||
    !isMaxUses(maxUses)
  ) {
    return null;
  }
  return {
    percentOff: kind === 'percent' ? discount : null,
    amountOffCents: kind === 'amount' ? discount : null,
    ticketTypeIds,
    maxUses,
    validFrom: from.instant,
    validUntil: until.instant,
  };
}

export function isDiscount(kind: PromoDiscountKind, value: number): boolean {
  return Number.isInteger(value) && value >= 1 && (kind === 'amount' || value <= MAX_PERCENT);
}

/** `null` : sans maximum. */
export function isMaxUses(value: number | null): boolean {
  return value === null || (Number.isInteger(value) && value >= 1);
}

function boundsOf(draft: PromoDraft, held: HeldTerms | null): readonly [Bound, Bound] {
  return [
    boundOf('Début', draft.fromDay, draft.fromTime, held?.validFrom ?? null),
    boundOf('Fin', draft.untilDay, draft.untilTime, held?.validUntil ?? null),
  ];
}

/**
 * Une borne non touchée repart telle qu'elle est écrite : la relire depuis ses
 * minutes de Paris perdrait ses secondes, et l'une des deux heures d'octobre.
 */
function boundOf(name: string, day: string, time: string, held: string | null): Bound {
  const before = momentOf(held);
  if (day === before.day && time === before.time) {
    return { ok: true, instant: held };
  }
  if (day === '' && time === '') {
    return { ok: true, instant: null };
  }
  if (day === '' || time === '') {
    return {
      ok: false,
      problem: `${name} : donnez le jour et l’heure, ou laissez les deux vides.`,
    };
  }
  const instant = localToInstant(day, time);
  return instant === null
    ? {
        ok: false,
        problem: `${name} : cette heure n’existe pas ce jour-là, à cause du passage à l’heure d’été. Choisissez-en une autre.`,
      }
    : { ok: true, instant: instant.toISOString() };
}

function momentOf(iso: string | null): { readonly day: string; readonly time: string } {
  return iso === null ? { day: '', time: '' } : instantToLocal(new Date(iso));
}
