// Types par le sous-chemin sans zod (budget `cloudflare`).
import type { OrderChangeRequestStatusView, OrderRevisability } from '@lfd/contracts/shop-values';

import type { LocaleCode } from '../client-locale.service';
import { fill } from '../copy/client-copy.service';
import type { OrderReviseCopy } from '../copy/screens/orders.copy';
import { SHOP_TIME_ZONE } from '../shop-time-zone';

/**
 * Ce que le tiroir dit de la modification : le bouton (avec, s'il y en a une,
 * l'heure limite), une phrase à la place du bouton, ou rien — l'état de la
 * commande dit déjà qu'elle est annulée, prête ou retirée.
 */
export type ReviseOffer =
  | {
      readonly kind: 'revise';
      readonly until: string | null;
      /** Payée par carte (plans S1, S2) : la différence se paie ou se rembourse sur la carte. */
      readonly cardNote: string | null;
    }
  /** L'heure limite est passée, la commande pas encore au plan : on DEMANDE (M4). */
  | { readonly kind: 'request'; readonly note: string }
  | { readonly kind: 'refused'; readonly sentence: string }
  | { readonly kind: 'none' };

/**
 * **La modificabilité dite au client** (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification ») — le serveur
 * décide par la règle du geste (`revisability` de `GET /orders/:id`), la
 * boutique ne fait que le dire dans la langue du client.
 */
export function reviseOfferOf(
  revisability: OrderRevisability,
  locale: LocaleCode,
  copy: OrderReviseCopy,
  paidByCard: boolean,
): ReviseOffer {
  if (revisability.revisable) {
    const until = revisability.until;
    return {
      kind: 'revise',
      until: until === null ? null : fill(copy.reviseUntil, { when: whenOf(until, locale, copy) }),
      cardNote: paidByCard ? copy.reviseCardPaidNote : null,
    };
  }
  const { code, until } = revisability;
  switch (code) {
    case 'cancelled':
    case 'ready':
    case 'partially_handed_over':
    case 'fulfilled':
      return { kind: 'none' };
    case 'card_settled':
      return refused(copy.reviseCardNote);
    case 'too_late':
      return {
        kind: 'request',
        note:
          until === null
            ? copy.request.requestNoteWithoutWhen
            : fill(copy.request.requestNote, { when: whenOf(until, locale, copy) }),
      };
    case 'in_preparation':
      return refused(copy.refusedInPreparation);
    case 'accounting':
      return refused(copy.refusedAccounting);
    case 'payment_in_progress':
      return refused(copy.refusedPaymentInProgress);
    case 'billed_by_organizer':
      return refused(copy.refusedByOrganizer);
    case 'unavailable':
      return refused(copy.refusedUnavailable);
  }
}

function refused(sentence: string): ReviseOffer {
  return { kind: 'refused', sentence };
}

/** L'heure limite « 14/10 à 18:00 », lue à Paris — jamais dans le fuseau du navigateur. */
function whenOf(iso: string, locale: LocaleCode, copy: OrderReviseCopy): string {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) {
    return iso;
  }
  const day = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    timeZone: SHOP_TIME_ZONE,
  }).format(instant);
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: SHOP_TIME_ZONE,
  }).format(instant);
  return fill(copy.reviseWhen, { day, time });
}

/**
 * Ce que le tiroir dit de la dernière demande de modification (M4) : en
 * attente, acceptée, ou refusée avec notre mot ; rien sans demande.
 */
export function changeRequestNoteOf(
  request: OrderChangeRequestStatusView | null,
  copy: OrderReviseCopy,
): string | null {
  if (request === null) {
    return null;
  }
  switch (request.status) {
    case 'pending':
      return copy.request.requestPendingNote;
    case 'applied':
      return copy.request.requestAppliedNote;
    case 'refused':
      return fill(copy.request.requestRefusedNote, { reason: request.refusalReason ?? '' });
  }
}
