import type {
  FolieEventPromoCodeView,
  FolieEventPromoTerms,
  FolieEventTicketTypeView,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';

import { startLabel } from './labels';
import { counted } from './refund-labels';

/** « −20 % » ou « −5,00 € ». */
export function discountLabel({
  percentOff,
  amountOffCents,
}: Pick<FolieEventPromoTerms, 'percentOff' | 'amountOffCents'>): string {
  return percentOff === null
    ? `−${formatCents(amountOffCents ?? 0)}`
    : `−${String(percentOff)}\u00a0%`;
}

/** Les tarifs visés par leur nom ; ceux que l'événement n'a plus se disent retirés. */
export function targetsLabel(
  ids: readonly string[],
  ticketTypes: readonly FolieEventTicketTypeView[],
): string {
  return ids
    .map((id) => {
      const type = ticketTypes.find((held) => held.id === id);
      if (type === undefined) {
        return 'tarif retiré';
      }
      return type.hidden ? `${type.name.fr} (caché)` : type.name.fr;
    })
    .join(', ');
}

/** « 12 sur 50 », ou « 12 » sans maximum. */
export function usesLabel({
  used,
  maxUses,
}: Pick<FolieEventPromoCodeView, 'used' | 'maxUses'>): string {
  return maxUses === null ? String(used) : `${String(used)} sur ${String(maxUses)}`;
}

/** Les utilisations reprises au-delà du maximum ; `null` s'il n'y en a pas. */
export function overusedLabel(overused: number): string | null {
  return overused === 0
    ? null
    : `${counted(overused, 'utilisation de plus', 'utilisations de plus')} : un paiement arrivé tard a repris le code au-delà du maximum.`;
}

/** La fenêtre de validité, à l'heure de Paris. */
export function windowLabel({
  validFrom,
  validUntil,
}: Pick<FolieEventPromoTerms, 'validFrom' | 'validUntil'>): string {
  if (validFrom === null) {
    return validUntil === null ? 'Sans limite de dates' : `Jusqu’au ${startLabel(validUntil)}`;
  }
  return validUntil === null
    ? `À partir du ${startLabel(validFrom)}`
    : `Du ${startLabel(validFrom)} au ${startLabel(validUntil)}`;
}
