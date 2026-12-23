import { inject, Injectable } from '@angular/core';
import type {
  CancelPaidFolieEventEventPayload,
  FolieEventCancellationPreviewView,
  FolieEventInvoiceRefusalView,
  FolieEventRefundDueView,
  FolieEventRefundPreviewView,
  FolieEventRefundTotalView,
  FolieEventRefundTrackingView,
  FolieEventRefundWishView,
  FolieEventReportView,
} from '@lfd/backoffice-contracts';

import { FolieEventApi } from './folie-event-api';

const EVENTS = 'events';
const PURCHASES = 'purchases';

/** Un lot de demandes tient dans une transaction : le serveur en refuse davantage. */
export const MAX_WISHES_PER_LOT = 100;

/**
 * **L'argent d'un événement** (`plan-e5.md`, § 12.9) : rembourser, annuler une
 * soirée payante et suivre ses remboursements, valider les demandes des
 * acheteurs, reprendre une facture, lire le bilan.
 */
@Injectable({ providedIn: 'root' })
export class RefundsService {
  private readonly api = inject(FolieEventApi);

  report(eventId: string): Promise<FolieEventReportView> {
    return this.api.get([EVENTS, eventId, 'report']);
  }

  cancellationPreview(eventId: string): Promise<FolieEventCancellationPreviewView> {
    return this.api.get([EVENTS, eventId, 'cancellation-preview']);
  }

  /** Porte l'aperçu lu : s'il ne dit plus vrai, le serveur refuse et donne le compte du jour. */
  cancelPaid(eventId: string, payload: CancelPaidFolieEventEventPayload): Promise<void> {
    return this.api.post([EVENTS, eventId, 'paid-cancellation'], payload);
  }

  tracking(eventId: string): Promise<FolieEventRefundTrackingView> {
    return this.api.get([EVENTS, eventId, 'refund-tracking']);
  }

  /** Remet une commande mise de côté dans le prochain passage. */
  retry(cancellationId: string, purchaseId: string): Promise<void> {
    return this.api.post(
      ['event-cancellations', cancellationId, PURCHASES, purchaseId, 'retry'],
      {},
    );
  }

  wishes(eventId: string): Promise<readonly FolieEventRefundWishView[]> {
    return this.api.get([EVENTS, eventId, 'refund-wishes']);
  }

  /** Ce que ce lot rendrait : une demande qui tomberait ne compte pas. */
  async wishesTotal(eventId: string, wishIds: readonly string[]): Promise<number> {
    const { amountCents } = await this.api.get<FolieEventRefundTotalView>(
      [EVENTS, eventId, 'refund-wishes', 'total'],
      { wishIds: wishIds.join(',') },
    );
    return amountCents;
  }

  /** Toutes ensemble ou aucune, {@link MAX_WISHES_PER_LOT} au plus. */
  async validateWishes(wishIds: readonly string[], intentKey: string): Promise<void> {
    await this.api.send(['refund-wishes', 'validate'], { wishIds }, intentKey);
  }

  /** Sous le droit des inscrits : la liste montre des noms et des e-mails. */
  due(eventId: string): Promise<readonly FolieEventRefundDueView[]> {
    return this.api.get([EVENTS, eventId, 'refunds-due']);
  }

  refundedByHand(purchaseId: string): Promise<void> {
    return this.api.post([PURCHASES, purchaseId, 'refunded-by-hand'], {});
  }

  /** Le vendeur d'un billet revendu : le montant est celui de la revente. Déjà fait, rien ne repart. */
  retryResale(listingId: string): Promise<void> {
    return this.api.post(['resales', listingId, 'refund'], {});
  }

  refundPreview(purchaseId: string): Promise<FolieEventRefundPreviewView> {
    return this.api.get([PURCHASES, purchaseId, 'refund-preview']);
  }

  /** Ce que ces billets rendraient ; ceux qui ne se rendent plus ne comptent pas. */
  async refundTotal(purchaseId: string, ticketIds: readonly string[]): Promise<number> {
    const { amountCents } = await this.api.get<FolieEventRefundTotalView>(
      [PURCHASES, purchaseId, 'refund-total'],
      { ticketIds: ticketIds.join(',') },
    );
    return amountCents;
  }

  /** `ticketIds` vide : une commande payée sans place, rendue entière. */
  async refund(purchaseId: string, ticketIds: readonly string[], intentKey: string): Promise<void> {
    await this.api.send([PURCHASES, purchaseId, 'refunds'], { ticketIds }, intentKey);
  }

  invoiceRefusals(eventId: string): Promise<readonly FolieEventInvoiceRefusalView[]> {
    return this.api.get([EVENTS, eventId, 'invoice-refusals']);
  }

  retryInvoice(purchaseId: string): Promise<void> {
    return this.api.post([PURCHASES, purchaseId, 'invoice'], {});
  }
}
