import type { OrderAccess } from "@lfd/backoffice-contracts";

import { ArticleNotReservableError } from "../errors/made-to-order-errors.js";
import { effectiveOrderAccess } from "../order-access.js";

/** L'état d'un accès : ce qui est décidé ici, et ce que le repli lit sinon. */
export interface ArticleAccessState {
  readonly sku: string;
  /** La décision du Catalogue publié — `null` : jamais décidé ici. */
  readonly decided: OrderAccess | null;
  /** La case « sur mesure » reçue du référentiel. */
  readonly customRecipe: boolean;
  /** A-t-il au moins une société réservataire ? */
  readonly hasReservations: boolean;
}

/**
 * **Qui peut commander cet article** (`plan-qui-peut-commander.md`).
 *
 * Un agrégat à part de `CatalogItem` : le masquage y relit puis réécrit toutes
 * les décisions de l'article, et un masquage fait au même instant remettrait
 * l'ancien accès — donc rouvrirait un article qu'on vient de fermer.
 */
export class ArticleAccess {
  private constructor(
    private readonly state: ArticleAccessState,
    private decided: OrderAccess | null,
  ) {}

  static reconstitute(state: ArticleAccessState): ArticleAccess {
    return new ArticleAccess(state, state.decided);
  }

  get sku(): string {
    return this.state.sku;
  }

  /** Quelqu'un a-t-il décidé ici, ou est-ce le repli ? */
  get isDecided(): boolean {
    return this.decided !== null;
  }

  /** L'accès qui joue : la décision, sinon le repli. */
  get effective(): OrderAccess {
    return effectiveOrderAccess({ ...this.state, decided: this.decided });
  }

  /**
   * Décide de l'accès. Les réservations ne sont pas effacées : elles ne
   * comptent plus hors de « certains clients », et y revenir les retrouve.
   *
   * Décider ce que le repli disait déjà compte comme une décision : l'article
   * ne dépend plus ensuite de la case du référentiel.
   */
  decide(access: OrderAccess): void {
    this.decided = access;
  }

  /**
   * Garde de la réservation : réserver un article décidé pour tous, ou pour
   * l'équipe, ne restreindrait rien et laisserait croire le contraire.
   *
   * @throws {ArticleNotReservableError} l'accès décidé n'est pas « certains clients ».
   */
  ensureReservable(): void {
    if (this.decided !== null && this.decided !== "selected_accounts") {
      throw new ArticleNotReservableError(this.sku);
    }
  }

  toPersistence(): { readonly sku: string; readonly decided: OrderAccess | null } {
    return { sku: this.sku, decided: this.decided };
  }
}
