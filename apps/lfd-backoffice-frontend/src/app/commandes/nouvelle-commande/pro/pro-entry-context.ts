import { computed, inject, type Signal } from '@angular/core';

import { PermissionsStore } from '../../../auth/permissions.store';
import {
  CommercialOrderEntrySource,
  CounterOrderEntrySource,
  type OrderEntrySource,
} from '../../order-entry-sources';
import { backLinkOf, orderEntryOriginOf, type OrderEntryOrigin } from '../order-entry-origin';
import { pointOf } from '../order-entry-return';

/**
 * **D'où l'on saisit pour un pro, et ce que la personne y peut.** À créer dans un contexte
 * d'injection.
 *
 * Le comptoir **quand il a passé son point** et que la personne en a le droit, le
 * commercial sinon : une seule adresse, et c'est le point qui dit le client en face
 * (décidé par Hugo le 2026-11-21).
 */
export class ProEntryContext {
  private readonly permissions = inject(PermissionsStore);
  private readonly readsCompanies = this.permissions.can('b2b_companies:read');

  /**
   * @param point `?point=` : le point que le comptoir a mis dans l'adresse.
   * @param retour `?retour=` : l'écran d'où l'on vient.
   */
  constructor(
    private readonly point: Signal<string | undefined>,
    private readonly retour: Signal<string | undefined>,
  ) {}

  readonly origin = computed<OrderEntryOrigin>(() =>
    orderEntryOriginOf(this.point(), this.permissions.can('b2b_counter:read')),
  );

  /** La fiche si la personne peut la lire, le détail du comptoir sinon — selon ses droits. */
  readonly source: OrderEntrySource = this.readsCompanies
    ? inject(CommercialOrderEntrySource)
    : inject(CounterOrderEntrySource);

  /** Le point du « Retrait immédiat » : au comptoir ET avec le droit de remettre. */
  readonly counterPlaceId = computed(() =>
    this.origin() === 'counter' && this.permissions.can('handover_counter:write')
      ? pointOf(this.point())
      : null,
  );

  readonly mayOffer = computed(() => this.permissions.can('b2b_offer_order:write'));

  /** Le retour de l'en-tête — le dossier du compte, ou le sélecteur du comptoir. */
  readonly back = computed(() => backLinkOf(this.origin(), this.retour()));

  /** Sans la fiche, le dossier du compte serait refusé : retour au choix du compte. */
  readonly leavesToPicker = computed(() => this.origin() === 'counter' || !this.readsCompanies);
}
