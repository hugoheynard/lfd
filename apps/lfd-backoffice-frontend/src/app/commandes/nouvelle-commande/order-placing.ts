import { computed, signal, type Signal } from '@angular/core';
import { httpErrorMessage } from '@lfd/endpoints';
import type { AdminOrderEstimateAmountsView } from '@lfd/backoffice-contracts';

import { GestureIntents } from '../../shared/gesture-intents';
import { isDeliveryClosedRefusal } from './delivery-closed-refusal';
import type { EstimateDesk } from './estimate-desk';
import { isItemLimitReasonRefusal } from './item-limits';
import type { EstimateRequest } from './order-estimate';
import { isTotalChangedRefusal } from './total-changed-refusal';

/** Le sujet de l'intention de passer : une passation par geste. */
const PLACE_INTENT = 'place';

/** Ce que l'écran d'une clientèle apporte à l'envoi. */
export interface OrderPlacingPorts<P, R> {
  /** La saisie composée, et le devis qui lui répond. */
  readonly request: Signal<EstimateRequest<P> | null>;
  readonly estimates: EstimateDesk<P>;
  /** La passation, par SA route, au total vu et sous la clé du geste ; `null` : rien à envoyer. */
  readonly send: (payload: P, seenTotalCents: number, intentKey: string) => Promise<R> | null;
  /** L'écart entre le total refusé et le nouveau, dans les mots de ce client. */
  readonly changeText: (
    refused: AdminOrderEstimateAmountsView,
    current: AdminOrderEstimateAmountsView,
  ) => string | null;
  /** Une limite de produit est passée sans motif : l'écran ouvre le champ. */
  readonly askLimitReason: () => void;
  /**
   * Un refus que l'écran traite lui-même, avec SA sortie (une dérogation, chez un pro) :
   * vrai s'il l'a pris, et rien d'autre ne se dit.
   */
  readonly takesOver?: (error: unknown) => boolean;
  /** La livraison s'est fermée pendant la saisie : l'écran relit le réglage. */
  readonly deliveryClosed: () => void;
}

/**
 * **Passer la commande**, pour tout client : au total que le devis a montré, une
 * seule fois par geste, et chaque refus avec sa sortie.
 *
 * La clé d'intention est gardée jusqu'au succès : un double clic, ou un renvoi au
 * nouveau total, ne fait jamais deux commandes. Aucun montant n'est calculé ici.
 */
export class OrderPlacing<P, R> {
  private readonly intents = new GestureIntents();
  readonly submitting = signal(false);
  /** Le dernier refus, dans les mots du serveur. */
  readonly error = signal<string | null>(null);
  private readonly refused = signal<{
    readonly key: string;
    readonly amounts: AdminOrderEstimateAmountsView;
  } | null>(null);

  /**
   * Le total a bougé depuis le devis : l'écart à montrer avant de repasser. Il ne
   * vaut que pour la saisie refusée ; le moindre changement le périme.
   */
  readonly totalChange = computed(() => {
    const refused = this.refused();
    const current = this.ports.estimates.view()?.amounts ?? null;
    return refused === null || current === null || refused.key !== this.ports.request()?.key
      ? null
      : this.ports.changeText(refused.amounts, current);
  });

  constructor(private readonly ports: OrderPlacingPorts<P, R>) {}

  /** « Modifier la saisie » : l'écart n'est plus à confirmer. */
  dismissChange(): void {
    this.refused.set(null);
  }

  /** Envoie la saisie à l'écran ; `null` quand rien n'est parti, ou qu'un refus est dit. */
  async place(): Promise<{ readonly payload: P; readonly placed: R } | null> {
    const { request: composed, estimates, send } = this.ports;
    const request = composed();
    const amounts = estimates.view()?.amounts ?? null;
    if (this.submitting() || request === null || amounts === null || !estimates.ready()) {
      return null;
    }
    const sending = send(request.payload, amounts.totalCents, this.intents.keyFor(PLACE_INTENT));
    if (sending === null) {
      return null;
    }
    this.submitting.set(true);
    this.error.set(null);
    this.refused.set(null);
    try {
      const placed = await sending;
      this.intents.done(PLACE_INTENT);
      return { payload: request.payload, placed };
    } catch (error: unknown) {
      await this.explain(error, { key: request.key, amounts });
      return null;
    } finally {
      this.submitting.set(false);
    }
  }

  private async explain(
    error: unknown,
    refused: { readonly key: string; readonly amounts: AdminOrderEstimateAmountsView },
  ): Promise<void> {
    if (isTotalChangedRefusal(error)) {
      // Pas une panne : garder l'ancien total ferait refuser chaque clic suivant.
      this.refused.set(refused);
      await this.ports.estimates.refresh();
      return;
    }
    if (this.ports.takesOver?.(error) === true) {
      return;
    }
    if (isItemLimitReasonRefusal(error)) {
      this.ports.askLimitReason();
      // Le devis relu nomme la ligne qui a passé sa limite.
      void this.ports.estimates.refresh();
    } else if (isDeliveryClosedRefusal(error)) {
      this.ports.deliveryClosed();
    }
    this.error.set(httpErrorMessage(error, 'La commande n’a pas pu être enregistrée. Réessayez.'));
  }
}
