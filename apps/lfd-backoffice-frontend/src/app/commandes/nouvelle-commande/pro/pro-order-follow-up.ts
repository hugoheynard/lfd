import { inject } from '@angular/core';
import { Router } from '@angular/router';
import type {
  AdminPlacedOrderResponse,
  BillingAddressPayload,
  DeliverySpecs,
} from '@lfd/contracts';

import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { CounterDeliveryNoteService } from '../../../comptoir/counter-delivery-note.service';
import { HandoverQueueService } from '../../../handover-shop/handover-queue.service';
import { NotifyService } from '../../../notify.service';
import { serverMessageOf } from '../../../production/server-message';
import { GestureIntents } from '../../../shared/gesture-intents';
import type { OrderDraft } from '../order-composition';
import {
  COUNTER_PLACED_ORDER_KEY,
  destinationAfterPlacingOf,
  type CounterHandoverOutcome,
  type CounterPlacedOrder,
} from '../order-entry-origin';

/**
 * Les consignes d'une adresse ajoutée depuis une commande : **vides**. On tient ce qui a
 * été dicté ; le reste se renseigne depuis la fiche.
 */
const EMPTY_SPECS: DeliverySpecs = {
  signatureRequired: false,
  note: '',
  slotList: { mode: 'everyday', slots: [] },
  deliveryContact: null,
  gps: null,
};

/** Où l'on était, et où l'on revient. */
export interface FollowUpContext {
  readonly companyId: string;
  /** Vers le choix du compte au comptoir, plutôt que vers le dossier du client. */
  readonly toPicker: boolean;
  readonly retour: string | undefined;
  readonly keepsAddresses: boolean;
}

/**
 * **Ce qui suit une commande pro passée** : son adresse au carnet, son lien copié, sa
 * remise au comptoir, puis la sortie de l'écran.
 *
 * La commande EST passée : aucun échec ici ne l'annule, chacun se dit pour ce qu'il est.
 * À créer dans un contexte d'injection.
 */
export class ProOrderFollowUp {
  private readonly companies = inject(AdminCompaniesService);
  private readonly handovers = inject(HandoverQueueService);
  private readonly notes = inject(CounterDeliveryNoteService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();

  async run(
    placed: AdminPlacedOrderResponse,
    draft: OrderDraft,
    context: FollowUpContext,
  ): Promise<void> {
    // Après la commande : une adresse gardée pour une commande qui n'est pas passée
    // serait une trace de rien.
    if (context.keepsAddresses && draft.saveAddressToBook && draft.deliveryAddress !== null) {
      await this.keepAddress(context.companyId, draft.deliveryAddress, placed.id);
    }
    if (placed.paymentUrl !== undefined) {
      await this.copy(placed.paymentUrl);
    }
    this.notify.success(`Commande ${placed.orderNumber} enregistrée.`);
    const handover =
      draft.entry === 'immediate' ? await this.handOver(placed.id, placed.orderNumber) : null;
    await this.leave(placed, handover, context);
  }

  private async keepAddress(
    companyId: string,
    address: BillingAddressPayload,
    orderId: string,
  ): Promise<void> {
    // Une intention par commande : rejoué, l'ajout ne crée pas une seconde adresse.
    const subject = `keep-address:${orderId}`;
    try {
      await this.companies.addDelivery(
        companyId,
        { ...address, isDefault: false, specs: EMPTY_SPECS },
        this.intents.keyFor(subject),
      );
      this.intents.done(subject);
    } catch {
      this.notify.info("L'adresse n'a pas pu être ajoutée au carnet du compte.");
    }
  }

  /** Copie le lien, et le dit. L'échec n'est pas silencieux : le lien serait perdu. */
  private async copy(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      this.notify.success('Lien de règlement copié — à transmettre au client.');
    } catch {
      this.notify.info(`Lien de règlement à transmettre : ${url}`);
    }
  }

  /**
   * **« Valider et remettre »**, sa seconde moitié : la remise saisie, puis le bon de
   * transport, non chiffré, à imprimer et faire signer (Hugo, 2026-11-03). Remise
   * refusée, la commande attend dans la file du retrait.
   */
  private async handOver(orderId: string, orderNumber: string): Promise<CounterHandoverOutcome> {
    try {
      await this.handovers.confirmManually(orderNumber);
    } catch (error) {
      const refusal = serverMessageOf(error);
      this.notify.info(`Commande ${orderNumber} passée, mais pas remise : ${refusal}`);
      return { orderId, refusal };
    }
    try {
      await this.notes.openCarrier(orderId);
    } catch (error) {
      this.notify.info(
        `Commande ${orderNumber} remise, mais le bon n’a pas pu s’ouvrir : ${
          error instanceof Error ? error.message : ''
        } Réimprimez-le depuis le comptoir.`,
      );
    }
    return { orderId, refusal: null };
  }

  /**
   * Au comptoir, le sélecteur reçoit la commande par l'état de navigation, pour AFFICHER
   * son lien de règlement : le client est en face.
   */
  private async leave(
    placed: AdminPlacedOrderResponse,
    handover: CounterHandoverOutcome | null,
    { companyId, toPicker, retour }: FollowUpContext,
  ): Promise<void> {
    const destination = destinationAfterPlacingOf(
      toPicker ? 'counter' : 'commercial',
      companyId,
      placed.id,
      retour,
    );
    const shown: CounterPlacedOrder = {
      orderNumber: placed.orderNumber,
      paymentUrl: placed.paymentUrl ?? null,
      handover,
    };
    await this.router.navigate(
      destination,
      toPicker
        ? { state: { [COUNTER_PLACED_ORDER_KEY]: shown }, queryParamsHandling: 'preserve' }
        : {},
    );
  }
}
