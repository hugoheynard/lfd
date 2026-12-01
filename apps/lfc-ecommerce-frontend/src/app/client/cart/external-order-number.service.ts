import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import type { EXTERNAL_ORDER_NUMBER_MAX_LENGTH, MyExternalOrderNumberView } from '@lfd/contracts';
import { switchMap } from 'rxjs/operators';

import { AUTH_CONFIG } from '../../auth/auth.config';
import { AuthFacade } from '../../auth/auth.facade';
import { ClientContext } from '../client-context.service';
import { contextKeyed, type ContextKey, workspaceRequestOf } from '../context-keyed/context-keyed';

/**
 * La borne du contrat, recopiée en valeur : ce service est chargé au
 * démarrage, et une valeur du baril `@lfd/contracts` y tirerait zod. Le type
 * la tient égale à celle du contrat.
 */
export const EXTERNAL_ORDER_NUMBER_MAX: typeof EXTERNAL_ORDER_NUMBER_MAX_LENGTH = 50;

/** La saisie d'un espace. */
interface Draft {
  readonly space: string;
  readonly value: string;
}

/**
 * **La référence de commande du client**, au panier (plan
 * `documentation/commandes/passation/reference-de-commande-du-client.md`,
 * § 2) : le numéro du bon de commande que son logiciel d'achats émet,
 * facultatif, recopié sur nos documents.
 *
 * Le réglage (`GET /me/external-order-number`) se lit par la brique rangée
 * par espace : il est celui de la société affichée — sa valeur, sinon celle
 * que son principal donne à ses sites. La saisie est rangée par espace, comme
 * le reste : une bascule ne fait pas partir la référence d'une société avec
 * la commande d'une autre.
 *
 * Des imports de TYPE seulement du baril `@lfd/contracts` : ce service est
 * chargé au démarrage (par `ClientOrders`), et une valeur tirerait zod.
 */
@Injectable({ providedIn: 'root' })
export class ClientExternalOrderNumber {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthFacade);
  private readonly context = inject(ClientContext);

  /** Avance à chaque réponse : la brique n'est pas un signal. */
  private readonly answered = signal(0);
  private readonly draft = signal<Draft | null>(null);

  private readonly keyed = contextKeyed((key) =>
    this.auth
      .accessToken$()
      .pipe(
        switchMap((token) =>
          this.http.get<MyExternalOrderNumberView>(
            `${AUTH_CONFIG.apiBaseUrl}/me/external-order-number`,
            workspaceRequestOf(key, { Authorization: `Bearer ${token}` }),
          ),
        ),
      ),
  );

  /**
   * La société affichée donne une référence de commande. Faux tant que le
   * réglage n'est pas lu, et s'il est illisible : le champ est facultatif, la
   * commande passe sans.
   */
  readonly accepted = computed(() => {
    this.answered();
    const space = this.context.prefix();
    return space !== null && (this.keyed.shown(keyOf(space))?.accepted ?? false);
  });

  /** La référence saisie dans l'espace affiché, `''` sans saisie. */
  readonly value = computed(() => {
    const draft = this.draft();
    return draft !== null && draft.space === this.context.prefix() ? draft.value : '';
  });

  /** Trop longue : le panier le dit, et la passation la refuserait. */
  readonly tooLong = computed(
    () => this.accepted() && this.value().trim().length > EXTERNAL_ORDER_NUMBER_MAX,
  );

  /** Lit le réglage de l'espace affiché, si ce n'est pas déjà fait. */
  ensure(): void {
    const space = this.context.prefix();
    if (space === null) {
      return;
    }
    void this.settle(this.keyed.ensure(keyOf(space)));
  }

  set(value: string): void {
    const space = this.context.prefix();
    if (space !== null) {
      this.draft.set({ space, value });
    }
  }

  /**
   * **Ce qui part avec la passation** dans l'espace capturé au clic : rien
   * tant que le réglage n'est pas lu pour cet espace et coché — le serveur
   * refuse une référence envoyée pour une société qui n'en donne pas —, rien
   * non plus pour un champ vide.
   */
  payloadFor(workspace: string): { readonly externalOrderNumber?: string } {
    if (this.keyed.held(keyOf(workspace))?.accepted !== true) {
      return {};
    }
    const draft = this.draft();
    const value = draft !== null && draft.space === workspace ? draft.value.trim() : '';
    return value === '' ? {} : { externalOrderNumber: value };
  }

  /** La commande est passée : la commande suivante repart sans référence. */
  forget(workspace: string): void {
    if (this.draft()?.space === workspace) {
      this.draft.set(null);
    }
  }

  private async settle(reading: Promise<MyExternalOrderNumberView>): Promise<void> {
    try {
      await reading;
    } catch {
      // Illisible : le champ ne paraît pas, la commande passe sans référence.
    }
    this.answered.update((count) => count + 1);
  }
}

/** La clé d'un espace : sans part propre. */
function keyOf(workspace: string): ContextKey {
  return { workspace, own: '' };
}
