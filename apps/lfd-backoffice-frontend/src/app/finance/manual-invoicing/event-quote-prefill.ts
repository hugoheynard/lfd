import type { EventDetailView, EventOrderView } from '@lfd/backoffice-contracts';

import { eventDayLabel } from '../../evenements/event-format';
import { blankLine, NO_DISCOUNT, type DraftEntry } from './manual-invoice-draft';
import { blankNewBuyer, type BuyerDraft } from './manual-invoice-issue';

/** Ce que l'événement remet dans la saisie d'un devis neuf. */
export interface EventQuotePrefill {
  readonly eventName: string;
  readonly customerName: string;
  readonly buyer: BuyerDraft;
  readonly entries: readonly DraftEntry[];
  /** Le lien de paiement n'existe pas sur un devis libre : il s'annonce en virement. */
  readonly paymentChoice: 'transfer' | 'on_account';
  readonly deliveredOn: string;
  readonly deliveredUntil: string;
  readonly deliveryAddress: string;
}

/**
 * Le devis d'un événement : son client, ses jours, et **un groupe par commande**
 * à remplir. `null` sans client, ou pour un événement interne : rien à facturer.
 */
export function eventQuotePrefill(event: EventDetailView): EventQuotePrefill | null {
  const terms = event.orderTerms;
  if (terms === null || terms.settlement === 'in_house') {
    return null;
  }
  return {
    eventName: event.name,
    customerName: terms.companyName,
    buyer: {
      mode: 'company',
      companyId: terms.companyId,
      oneOffBuyerId: null,
      newBuyer: blankNewBuyer('business'),
    },
    entries:
      event.orders.length === 0
        ? [{ kind: 'line', line: blankLine('first') }]
        : event.orders.map(groupOf),
    paymentChoice: terms.settlement === 'account' ? 'on_account' : 'transfer',
    deliveredOn: event.date,
    deliveredUntil: event.endDate === event.date ? '' : event.endDate,
    deliveryAddress: commonAddress(event.orders),
  };
}

function groupOf(order: EventOrderView): DraftEntry {
  return {
    kind: 'group',
    group: {
      key: order.id,
      heading: `${order.name}, ${eventDayLabel(order.day)}`,
      lines: [blankLine(`${order.id}-1`)],
      discount: NO_DISCOUNT,
    },
  };
}

/** L'adresse, quand toutes les commandes se livrent au même endroit ; vide sinon. */
function commonAddress(orders: readonly EventOrderView[]): string {
  const addresses = new Set(
    orders.map(({ fulfillment }) =>
      fulfillment.method === 'pickup' || fulfillment.address === null
        ? ''
        : [
            fulfillment.address.ligne1,
            fulfillment.address.ligne2,
            `${fulfillment.address.codePostal} ${fulfillment.address.ville}`,
          ]
            .filter((line) => line.trim() !== '')
            .join('\n'),
    ),
  );
  const [only] = addresses;
  return addresses.size === 1 && only !== undefined ? only : '';
}
