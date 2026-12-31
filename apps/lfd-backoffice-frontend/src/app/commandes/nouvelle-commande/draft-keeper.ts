import { signal } from '@angular/core';
import { formatOrderInstant } from '@lfd/b2b-ui/order';

/** La trace qu'un brouillon porte : quand, et par qui. */
export interface DraftTrace {
  readonly savedAt: string;
  /** Absent quand le serveur ne le dit pas, `null` si la fiche du salarié n'est plus connue. */
  readonly savedByName?: string | null;
}

/** Ce que l'écran sait du brouillon du client choisi. */
export type DraftKeeperState<D> =
  /** Aucun, ou pas encore lu. */
  | { readonly kind: 'none' }
  /** Il en existe un que la saisie en cours n'a pas repris. */
  | { readonly kind: 'waiting'; readonly draft: D; readonly label: string }
  /** L'écran montre ce brouillon : `label` dit quand et par qui il fut mis de côté. */
  | { readonly kind: 'resumed'; readonly label: string }
  /** La lecture a échoué : on ne sait pas s'il en existe un. */
  | { readonly kind: 'unread' };

/** Où se gardent les brouillons d'une clientèle, un par client. */
export interface DraftShelf<D, P> {
  find(customerId: string): Promise<D | null>;
  save(customerId: string, payload: P): Promise<unknown>;
  discard(customerId: string): Promise<void>;
}

/**
 * **Le brouillon du client choisi**, le temps d'une saisie. Une instance par page.
 * Une réponse arrivée après un changement de client est jetée : le brouillon de
 * l'un ne s'ouvre jamais pour l'autre.
 */
export class DraftKeeper<D extends DraftTrace, P> {
  readonly state = signal<DraftKeeperState<D>>({ kind: 'none' });
  readonly saving = signal(false);
  private customerId: string | null = null;

  constructor(private readonly shelf: DraftShelf<D, P>) {}

  /** Lit le brouillon de ce client ; `null` s'il n'y en a pas, ou plus lieu de le montrer. */
  async open(customerId: string): Promise<D | null> {
    this.forget();
    this.customerId = customerId;
    try {
      const draft = await this.shelf.find(customerId);
      if (this.customerId !== customerId || draft === null) {
        return null;
      }
      this.state.set({ kind: 'waiting', draft, label: labelOf(draft) });
      return draft;
    } catch {
      if (this.customerId === customerId) {
        this.state.set({ kind: 'unread' });
      }
      return null;
    }
  }

  /** La saisie montre désormais ce brouillon. */
  resumed(draft: D): void {
    this.state.set({ kind: 'resumed', label: labelOf(draft) });
  }

  /** Met la saisie de côté. L'échec remonte : l'écran le dit. */
  async save(customerId: string, payload: P): Promise<void> {
    this.saving.set(true);
    try {
      await this.shelf.save(customerId, payload);
      if (this.customerId === customerId) {
        this.state.set({ kind: 'resumed', label: 'à l’instant' });
      }
    } finally {
      this.saving.set(false);
    }
  }

  /** Jette le brouillon du client. */
  async discard(customerId: string): Promise<void> {
    await this.shelf.discard(customerId);
    if (this.customerId === customerId) {
      this.state.set({ kind: 'none' });
    }
  }

  /**
   * La commande est passée : le brouillon qu'elle vient de réaliser s'efface.
   * Un brouillon jamais repris reste — c'est peut-être une autre commande.
   */
  placed(customerId: string): void {
    if (this.state().kind === 'resumed') {
      void this.discard(customerId).catch(() => undefined);
    }
  }

  /** Plus personne à l'écran. */
  forget(): void {
    this.customerId = null;
    this.state.set({ kind: 'none' });
  }
}

function labelOf(draft: DraftTrace): string {
  const at = `le ${formatOrderInstant(draft.savedAt)}`;
  return draft.savedByName == null ? at : `${at} par ${draft.savedByName}`;
}
