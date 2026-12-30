import { inject, Injectable, signal } from '@angular/core';
import type {
  ParticularOrderDraftPayload,
  ParticularOrderDraftView,
} from '@lfd/backoffice-contracts';
import { formatOrderInstant } from '@lfd/b2b-ui/order';

import { ParticularOrderDraftsService } from './particular-order-drafts.service';

/** Ce que l'écran sait du brouillon de la personne choisie. */
export type ParticularDraftState =
  /** Aucun, ou pas encore lu. */
  | { readonly kind: 'none' }
  /** Il en existe un que la saisie en cours n'a pas repris. */
  | { readonly kind: 'waiting'; readonly draft: ParticularOrderDraftView; readonly label: string }
  /** L'écran montre ce brouillon : `label` dit quand et par qui il fut mis de côté. */
  | { readonly kind: 'resumed'; readonly label: string }
  /** La lecture a échoué : on ne sait pas s'il en existe un. */
  | { readonly kind: 'unread' };

/**
 * **Le brouillon de la personne choisie**, le temps d'une saisie. Fourni par la
 * page. Une réponse arrivée après un changement de personne est jetée : le
 * brouillon de l'un ne s'ouvre jamais pour l'autre.
 */
@Injectable()
export class ParticularDraftKeeper {
  private readonly api = inject(ParticularOrderDraftsService);

  readonly state = signal<ParticularDraftState>({ kind: 'none' });
  readonly saving = signal(false);
  private buyerUserId: string | null = null;

  /** Lit le brouillon de cette personne ; `null` s'il n'y en a pas, ou plus lieu de le montrer. */
  async open(buyerUserId: string): Promise<ParticularOrderDraftView | null> {
    this.forget();
    this.buyerUserId = buyerUserId;
    try {
      const draft = await this.api.find(buyerUserId);
      if (this.buyerUserId !== buyerUserId || draft === null) {
        return null;
      }
      this.state.set({ kind: 'waiting', draft, label: labelOf(draft) });
      return draft;
    } catch {
      if (this.buyerUserId === buyerUserId) {
        this.state.set({ kind: 'unread' });
      }
      return null;
    }
  }

  /** La saisie montre désormais ce brouillon. */
  resumed(draft: ParticularOrderDraftView): void {
    this.state.set({ kind: 'resumed', label: labelOf(draft) });
  }

  /** Met la saisie de côté. L'échec remonte : l'écran le dit. */
  async save(buyerUserId: string, payload: ParticularOrderDraftPayload): Promise<void> {
    this.saving.set(true);
    try {
      await this.api.save(buyerUserId, payload);
      if (this.buyerUserId === buyerUserId) {
        this.state.set({ kind: 'resumed', label: 'à l’instant' });
      }
    } finally {
      this.saving.set(false);
    }
  }

  /** Jette le brouillon de la personne. */
  async discard(buyerUserId: string): Promise<void> {
    await this.api.discard(buyerUserId);
    if (this.buyerUserId === buyerUserId) {
      this.state.set({ kind: 'none' });
    }
  }

  /**
   * La commande est passée : le brouillon qu'elle vient de réaliser s'efface.
   * Un brouillon jamais repris reste — c'est peut-être une autre commande.
   */
  placed(buyerUserId: string): void {
    if (this.state().kind === 'resumed') {
      void this.discard(buyerUserId).catch(() => undefined);
    }
  }

  /** Plus personne à l'écran. */
  forget(): void {
    this.buyerUserId = null;
    this.state.set({ kind: 'none' });
  }
}

function labelOf(draft: ParticularOrderDraftView): string {
  const at = `le ${formatOrderInstant(draft.savedAt)}`;
  return draft.savedByName === null ? at : `${at} par ${draft.savedByName}`;
}
