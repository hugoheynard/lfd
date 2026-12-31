import { inject, type Signal } from '@angular/core';
import type { OrderDraftPayload, OrderDraftView } from '@lfd/contracts';

import { NotifyService } from '../../../notify.service';
import { OrderDraftsService } from '../../order-drafts.service';
import type { CartStore } from '../cart.store';
import { DraftKeeper } from '../draft-keeper';
import { draftPayloadOf, draftSnapshotOf, pretaxToKeepOf, restoreLines } from '../draft-payload';
import type { DraftStore } from '../draft.store';
import type { EstimateDesk } from '../estimate-desk';
import type { OrderEntryKind } from '../immediate-pickup';
import type { EstimateRequest } from '../order-estimate';
import type { ProReadings } from './pro-readings';

/** La saisie qu'un brouillon garde, et le devis dont il retient le total. */
export interface ProDraftingInputs<P> {
  readonly cart: CartStore;
  readonly draft: DraftStore;
  readonly readings: ProReadings;
  readonly entryKind: Signal<OrderEntryKind>;
  readonly request: Signal<EstimateRequest<P> | null>;
  readonly estimates: EstimateDesk<P>;
}

/**
 * **Mettre la saisie d'un pro de côté, la reprendre, la jeter** — et le dire. Le brouillon
 * est au compte : il se reprend depuis n'importe quel poste. À créer dans un contexte
 * d'injection.
 */
export class ProDrafting<P> {
  private readonly shelf = inject(OrderDraftsService);
  private readonly notify = inject(NotifyService);
  readonly keeper = new DraftKeeper<OrderDraftView, OrderDraftPayload>(this.shelf);

  constructor(private readonly inputs: ProDraftingInputs<P>) {}

  /**
   * Remplit la saisie du brouillon. Ses lignes se relisent au catalogue du jour : une
   * saisie ancienne ne rouvre pas sur un tarif périmé, et ce qui n'existe plus est dit.
   */
  restore(saved: OrderDraftView): void {
    const { cart, draft, readings } = this.inputs;
    const { lines, dropped } = restoreLines(saved, readings.catalogue());
    cart.restore(lines);
    draft.restore(draftSnapshotOf(saved, readings.addresses()));
    this.keeper.resumed(saved);
    if (dropped.length > 0) {
      this.notify.info(
        `${dropped.length} ligne(s) du brouillon ne sont plus au catalogue : ${dropped.join(', ')}.`,
      );
    }
  }

  async save(companyId: string): Promise<void> {
    const { cart, draft, readings } = this.inputs;
    try {
      const pretax = await this.pretaxToKeep();
      await this.keeper.save(
        companyId,
        draftPayloadOf(draft.snapshot(), cart.lines(), readings.addresses(), pretax),
      );
      this.notify.success('Brouillon enregistré.');
    } catch (error: unknown) {
      this.notify.error(error, 'Le brouillon n’a pas pu être enregistré.');
    }
  }

  /** Jette le brouillon, puis vide la saisie : un refus laisse tout à l'écran. */
  async drop(companyId: string): Promise<void> {
    try {
      await this.keeper.discard(companyId);
      this.clearEntry();
    } catch (error: unknown) {
      this.notify.error(error, 'Le brouillon n’a pas pu être jeté.');
    }
  }

  /** Relit le brouillon, qu'on n'avait pas su lire ; il ne s'ouvre que sur un panier vide. */
  async reread(companyId: string): Promise<void> {
    const saved = await this.keeper.open(companyId);
    if (saved !== null && this.inputs.cart.isEmpty()) {
      this.restore(saved);
    }
  }

  /** Reprend celui qui est proposé, à la place du panier en cours. */
  resume(): void {
    const state = this.keeper.state();
    if (state.kind === 'waiting') {
      this.restore(state.draft);
    }
  }

  /** Une saisie vide, au code service par défaut de la société. */
  clearEntry(): void {
    const { cart, draft, readings } = this.inputs;
    cart.clear();
    draft.reset();
    draft.commitmentServiceCode.set(readings.commitmentRequirements()?.defaultServiceCode ?? '');
  }

  /**
   * Le Total HT à garder. Une saisie complète dont le prix est encore en calcul l'attend
   * plutôt que d'enregistrer « — » (Hugo, 2026-11-21) ; la réponse ne vaut que si la saisie
   * n'a pas bougé entre-temps.
   */
  private pretaxToKeep(): Promise<number | null> {
    const { estimates, entryKind, request } = this.inputs;
    return pretaxToKeepOf({
      ready: estimates.ready(),
      amounts: estimates.view()?.amounts ?? null,
      entry: entryKind(),
      currentKey: () => request()?.key ?? null,
      fetch: () => estimates.refresh(),
    });
  }
}
