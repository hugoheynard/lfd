import type {
  GiftOfferAudience,
  GiftOfferPayload,
  GiftOfferRule,
  GiftOfferView,
} from '@lfd/backoffice-contracts';

import { formatDay, parisInstant, parisMoment } from '../operations/operation-schedule';

/**
 * **Une offre cadeau telle qu'on la saisit** — les dates en heure de Paris, un
 * jour et une heure par instant.
 *
 * Seule la FORME se lit ici : un champ manquant, une heure qui n'existe pas.
 * Les bornes, l'ordre des dates, l'article et l'opération sont jugés par le
 * serveur, dont le refus s'affiche tel quel.
 */
export interface GiftOfferDraft {
  readonly itemSku: string;
  readonly rule: GiftOfferRule | null;
  readonly orderLimit: number | null;
  /** `null` = aucun maximum. */
  readonly maxGifts: number | null;
  readonly audience: GiftOfferAudience | null;
  readonly operationKey: string | null;
  readonly startDay: string;
  readonly startTime: string;
  readonly endless: boolean;
  readonly endDay: string;
  readonly endTime: string;
}

/** Rien de saisi : aucun choix n'est fait à la place de l'équipe. */
export const EMPTY_GIFT_OFFER: GiftOfferDraft = {
  itemSku: '',
  rule: null,
  orderLimit: null,
  maxGifts: null,
  audience: null,
  operationKey: null,
  startDay: '',
  startTime: '',
  endless: false,
  endDay: '',
  endTime: '',
};

export function giftOfferDraftOf(offer: GiftOfferView): GiftOfferDraft {
  const start = parisMoment(offer.startsAt);
  const end = offer.endsAt === null ? null : parisMoment(offer.endsAt);
  return {
    itemSku: offer.itemSku,
    rule: offer.rule,
    orderLimit: offer.orderLimit,
    maxGifts: offer.maxGifts,
    audience: offer.audience,
    operationKey: offer.operationKey,
    startDay: start.day,
    startTime: start.time,
    endless: end === null,
    endDay: end?.day ?? '',
    endTime: end?.time ?? '',
  };
}

const DRAFT_KEYS = Object.keys(EMPTY_GIFT_OFFER) as readonly (keyof GiftOfferDraft)[];

export function sameGiftOffer(a: GiftOfferDraft, b: GiftOfferDraft): boolean {
  return DRAFT_KEYS.every((key) => a[key] === b[key]);
}

export type GiftOfferReading =
  | { readonly ok: true; readonly payload: GiftOfferPayload }
  | { readonly ok: false; readonly problem: string };

type InstantReading =
  { readonly ok: true; readonly iso: string } | { readonly ok: false; readonly problem: string };

const refuse = (problem: string) => ({ ok: false, problem }) as const;

/**
 * La saisie, convertie en ce que le serveur attend — ou la phrase qui dit ce
 * qui manque.
 *
 * @param origin l'offre modifiée : une date non retouchée repart telle qu'elle
 *   a été lue. L'écran ne montre que la minute, et 2 h 30 existe deux fois en
 *   octobre : la reconvertir pourrait la déplacer.
 */
export function readGiftOffer(
  draft: GiftOfferDraft,
  origin: Pick<GiftOfferView, 'startsAt' | 'endsAt'> | null,
): GiftOfferReading {
  const { rule, orderLimit, audience, operationKey } = draft;
  if (draft.itemSku === '') {
    return refuse("Choisissez l'article offert.");
  }
  if (rule === null) {
    return refuse('Choisissez combien de cadeaux reçoit une commande.');
  }
  if (orderLimit === null) {
    return refuse('Donnez le nombre de commandes qui reçoivent le cadeau.');
  }
  if (audience === null) {
    return refuse('Choisissez la clientèle.');
  }
  if (operationKey === null) {
    return refuse("Choisissez l'opération qui donne droit au cadeau.");
  }
  const start = instantOf(draft.startDay, draft.startTime, 'début', origin?.startsAt ?? null);
  if (!start.ok) {
    return start;
  }
  const terms = {
    itemSku: draft.itemSku,
    rule,
    orderLimit,
    maxGifts: draft.maxGifts,
    audience,
    operationKey,
    startsAt: start.iso,
  };
  if (draft.endless) {
    return { ok: true, payload: { ...terms, endsAt: null } };
  }
  if (draft.endDay === '' && draft.endTime === '') {
    return refuse('Donnez le jour et l’heure de fin, ou cochez « Sans fin ».');
  }
  const end = instantOf(draft.endDay, draft.endTime, 'fin', origin?.endsAt ?? null);
  return end.ok ? { ok: true, payload: { ...terms, endsAt: end.iso } } : end;
}

function instantOf(
  day: string,
  time: string,
  what: 'début' | 'fin',
  origin: string | null,
): InstantReading {
  if (day === '' || time === '') {
    return refuse(`Donnez le jour et l'heure de ${what}.`);
  }
  if (origin !== null) {
    const known = parisMoment(origin);
    if (known.day === day && known.time === time) {
      return { ok: true, iso: origin };
    }
  }
  const iso = parisInstant(day, time);
  return iso === null
    ? refuse(
        `${formatDay(day)} à ${time} n'existe pas à Paris (passage à l'heure d'été) : ` +
          `choisissez une autre heure de ${what}.`,
      )
    : { ok: true, iso };
}
