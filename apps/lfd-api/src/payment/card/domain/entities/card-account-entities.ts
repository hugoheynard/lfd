import { ArchivedEntityNotLinkableError } from "../errors/card-account-entity-errors.js";
import type { PaymentAccount } from "../value-objects/payment-account.js";

/** Ce que le rattachement doit savoir d'une société, relu à `legal-entities`. */
export interface LinkableEntity {
  readonly id: string;
  readonly name: string;
  readonly inService: boolean;
}

/** Un rattachement : ce compte encaisse pour cette société, depuis ce geste. */
export interface CardAccountEntityLink {
  readonly legalEntityId: string;
  /** La fiche staff qui a rattaché. */
  readonly linkedBy: string;
  readonly linkedAt: Date;
}

/**
 * **Les sociétés pour lesquelles un compte d'encaissement encaisse**
 * (`documentation/folie-event/plan-e4.md`, § 6 et § 13).
 *
 * Un compte sert plusieurs sociétés ; une société n'y figure qu'une fois, et
 * n'en sort jamais : il n'existe aucun geste de retrait, parce qu'un compte
 * détaché en pleine vente laisserait des paiements sans société qui
 * encaisse. Rattacher exige une société en service ; une société archivée
 * APRÈS le rattachement y reste, son passé se relit.
 */
export class CardAccountEntities {
  readonly #links: Map<string, CardAccountEntityLink>;
  readonly #added: CardAccountEntityLink[] = [];

  private constructor(
    readonly account: PaymentAccount,
    links: Iterable<CardAccountEntityLink>,
  ) {
    this.#links = new Map([...links].map((link) => [link.legalEntityId, link]));
  }

  /** Les rattachements tels que la base les garde ; aucun pour un compte jamais rattaché. */
  static restore(
    account: PaymentAccount,
    links: Iterable<CardAccountEntityLink>,
  ): CardAccountEntities {
    return new CardAccountEntities(account, links);
  }

  /**
   * Rattache la société. `false` : elle l'était déjà, rien ne change.
   *
   * @throws {ArchivedEntityNotLinkableError} la société est archivée.
   */
  link(entity: LinkableEntity, staffId: string, at: Date): boolean {
    if (this.#links.has(entity.id)) {
      return false;
    }
    if (!entity.inService) {
      throw new ArchivedEntityNotLinkableError(this.account.name, entity.name);
    }
    const link = { legalEntityId: entity.id, linkedBy: staffId, linkedAt: at };
    this.#links.set(entity.id, link);
    this.#added.push(link);
    return true;
  }

  /** Les sociétés rattachées, anciennes et nouvelles. */
  get legalEntityIds(): ReadonlySet<string> {
    return new Set(this.#links.keys());
  }

  /** Les rattachements nés depuis le chargement : les seuls que `save` écrit. */
  get added(): readonly CardAccountEntityLink[] {
    return [...this.#added];
  }
}
