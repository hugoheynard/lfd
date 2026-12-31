import { inject } from '@angular/core';
import type {
  ParticularOrderDraftPayload,
  ParticularOrderDraftSummaryView,
  ParticularOrderDraftView,
} from '@lfd/backoffice-contracts';

import { DraftKeeper } from '../commandes/nouvelle-commande/draft-keeper';
import { NotifyService } from '../notify.service';
import type { ParticularEntryState } from './particular-entry-state';
import { ParticularOrderDraftsService } from './particular-order-drafts.service';
import type { ParticularReadings } from './particular-readings';
import { particularDraftPayloadOf, restoreParticularEntry } from './particular-saved-draft';

/**
 * **Mettre la saisie d'un particulier de côté, la reprendre, la jeter** — et le dire. Le
 * brouillon est à la personne : il se reprend depuis n'importe quel poste. À créer dans un
 * contexte d'injection.
 */
export class ParticularDrafting {
  private readonly shelf = inject(ParticularOrderDraftsService);
  private readonly notify = inject(NotifyService);
  readonly keeper = new DraftKeeper<ParticularOrderDraftView, ParticularOrderDraftPayload>(
    this.shelf,
  );

  constructor(
    private readonly entry: ParticularEntryState,
    private readonly readings: ParticularReadings,
  ) {}

  /** Le brouillon encore en attente de cette personne ; `null`, et dit, s'il n'y est plus. */
  async waitingFor(buyerUserId: string): Promise<ParticularOrderDraftSummaryView | null> {
    const waiting = await this.shelf.list();
    const found = waiting.find((draft) => draft.person.id === buyerUserId) ?? null;
    if (found === null) {
      this.notify.info('Ce brouillon n’est plus en attente : il a été repris ou jeté.');
    }
    return found;
  }

  /** Le brouillon de la personne s'ouvre sur un panier vide ; sinon il se propose. */
  async open(buyerUserId: string): Promise<void> {
    const saved = await this.keeper.open(buyerUserId);
    if (saved !== null && this.entry.cart.isEmpty()) {
      this.restore(saved);
    }
  }

  /** Reprend celui qui est proposé. */
  resume(): void {
    const state = this.keeper.state();
    if (state.kind === 'waiting') {
      this.restore(state.draft);
    }
  }

  /** @param totalCents le total affiché s'il répond à la saisie ; sinon `null`. */
  async save(buyerUserId: string, totalCents: number | null): Promise<void> {
    try {
      await this.keeper.save(buyerUserId, particularDraftPayloadOf(this.entry, totalCents));
      this.notify.success('Brouillon enregistré.');
    } catch (error: unknown) {
      this.notify.error(error, 'Le brouillon n’a pas pu être enregistré.');
    }
  }

  /** Jette le brouillon, puis vide la saisie : un refus laisse tout à l'écran. */
  async drop(buyerUserId: string): Promise<void> {
    try {
      await this.keeper.discard(buyerUserId);
      this.entry.clear();
    } catch (error: unknown) {
      this.notify.error(error, 'Le brouillon n’a pas pu être jeté.');
    }
  }

  private restore(saved: ParticularOrderDraftView): void {
    const dropped = restoreParticularEntry(this.entry, saved, {
      catalogue: this.readings.catalogue(),
      pickups: this.readings.pickups(),
      windowMode: this.readings.deliveryAvailability().windowMode,
    });
    this.keeper.resumed(saved);
    if (dropped.length > 0) {
      this.notify.info(
        `${String(dropped.length)} article(s) du brouillon ne sont plus au rayon : ${dropped.join(', ')}.`,
      );
    }
  }
}
