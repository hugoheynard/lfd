import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type {
  MySeparateInvoiceView,
  OrderSettlement,
  SEPARATE_INVOICE_CHOICE_ERRORS,
} from '@lfd/contracts';
import { switchMap } from 'rxjs/operators';

import { AUTH_CONFIG } from '../../auth/auth.config';
import { AuthFacade } from '../../auth/auth.facade';
import { ClientContext } from '../client-context.service';
import { contextKeyed, type ContextKey, workspaceRequestOf } from '../context-keyed/context-keyed';

/**
 * Le code du refus « ce client ne peut pas demander une facture à part »,
 * recopié en valeur : ce service est chargé au démarrage, et une valeur du
 * baril `@lfd/contracts` y tirerait zod. Le type le tient égal au contrat.
 */
export const SEPARATE_INVOICE_NOT_ACCEPTED: typeof SEPARATE_INVOICE_CHOICE_ERRORS.notAccepted =
  'separate_invoice.not_accepted';

/**
 * **« Facturer cette commande à part »**, au panier
 * (`documentation/comptabilite/facturation/plan-facturer-une-commande-a-part.md`,
 * § 4.5).
 *
 * `GET /me/separate-invoice` dit si la société affichée peut le demander. La
 * réponse se relit à chaque changement d'espace : l'équipe ouvre et ferme ce
 * réglage. Illisible, la case ne paraît pas et la commande suit la facture
 * habituelle.
 *
 * Le choix ne vit qu'en mémoire : gardé avec le panier, il partirait avec une
 * commande composée un autre jour.
 */
@Injectable({ providedIn: 'root' })
export class ClientSeparateInvoice {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthFacade);
  private readonly context = inject(ClientContext);

  /** Avance à chaque réponse : la brique n'est pas un signal. */
  private readonly answered = signal(0);
  /** L'espace où la case est cochée, `null` si elle ne l'est pas. */
  private readonly chosenIn = signal<string | null>(null);
  /** L'espace pour lequel la réponse tenue a été demandée. */
  private entered: string | null = null;

  private readonly keyed = contextKeyed((key) =>
    this.auth
      .accessToken$()
      .pipe(
        switchMap((token) =>
          this.http.get<MySeparateInvoiceView>(
            `${AUTH_CONFIG.apiBaseUrl}/me/separate-invoice`,
            workspaceRequestOf(key, { Authorization: `Bearer ${token}` }),
          ),
        ),
      ),
  );

  constructor() {
    effect(() => {
      const space = this.context.prefix();
      untracked(() => {
        this.enter(space);
      });
    });
  }

  /** La société affichée peut le demander ; faux tant que rien n'est lu. */
  readonly accepted = computed(() => {
    this.answered();
    const space = this.context.prefix();
    return space !== null && this.keyed.shown(keyOf(space))?.accepted === true;
  });

  /** La case est cochée, dans l'espace affiché. */
  readonly chosen = computed(
    () => this.accepted() && this.chosenIn() !== null && this.chosenIn() === this.context.prefix(),
  );

  /** Lit la réponse de l'espace affiché, si ce n'est pas déjà fait. */
  ensure(): void {
    const space = this.context.prefix();
    this.enter(space);
    if (space !== null) {
      void this.settle(this.keyed.ensure(keyOf(space)));
    }
  }

  choose(on: boolean): void {
    this.chosenIn.set(on ? this.context.prefix() : null);
  }

  /**
   * **Ce qui part avec la passation**, dans l'espace capturé au clic : rien hors
   * du bouton « au compte », que le serveur exige écrit avec ce champ.
   */
  payloadFor(
    workspace: string,
    settlement: OrderSettlement | null,
  ): { readonly separateInvoice?: true } {
    return settlement === 'account' &&
      this.chosenIn() === workspace &&
      this.keyed.held(keyOf(workspace))?.accepted === true
      ? { separateInvoice: true }
      : {};
  }

  /** La commande est passée : la suivante repart sur la facture habituelle. */
  forget(workspace: string): void {
    if (this.chosenIn() === workspace) {
      this.chosenIn.set(null);
    }
  }

  /** Le serveur vient de refuser le choix : la case se décoche, la réponse se relit. */
  refused(workspace: string): void {
    this.forget(workspace);
    this.keyed.forget(workspace);
    this.answered.update((count) => count + 1);
    if (this.context.prefix() === workspace) {
      this.ensure();
    }
  }

  /**
   * Change d'espace : le choix se vide, la réponse gardée se jette. Appelé par
   * l'effet et par {@link ensure}, dans l'ordre où ils viennent : sans effet
   * pour l'espace où l'on est déjà.
   */
  private enter(space: string | null): void {
    if (space === this.entered) {
      return;
    }
    this.entered = space;
    this.chosenIn.set(null);
    if (space !== null) {
      this.keyed.forget(space);
      this.answered.update((count) => count + 1);
    }
  }

  private async settle(reading: Promise<MySeparateInvoiceView>): Promise<void> {
    try {
      await reading;
    } catch {
      // Illisible : la case ne paraît pas, la commande suit la facture habituelle.
    }
    this.answered.update((count) => count + 1);
  }
}

/** La clé d'un espace : sans part propre. */
function keyOf(workspace: string): ContextKey {
  return { workspace, own: '' };
}
