import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SelectionReader } from "../../selection/domain/ports/selection.reader.js";
import { SelectionSecrets } from "../../selection/domain/ports/selection-secrets.js";
import { PurchaseReader } from "../domain/ports/purchase.reader.js";
import { PurchaseNotFoundError } from "../domain/purchase-errors.js";
import { orderSubject } from "./purchase-subject.js";

export class OpenPurchaseQuery {
  constructor(
    readonly purchaseId: string,
    /** Le secret de la sélection qui a fait naître la commande ; `null` : l'en-tête manque. */
    readonly secret: string | null,
  ) {}
}

/** Le sujet `payment` d'une commande que le secret ouvre. */
export interface OpenedPurchase {
  readonly subjectType: string;
  readonly subjectId: string;
}

/**
 * **Ouvrir sa commande** avec le secret de sa sélection (`plan-e4.md`, § 9) :
 * ce que la route de la clé publique vérifie avant de la demander à `payment`.
 * Une commande inconnue, un secret absent ou faux : la même 404.
 */
@QueryHandler(OpenPurchaseQuery)
export class OpenPurchaseHandler implements IQueryHandler<OpenPurchaseQuery, OpenedPurchase> {
  constructor(
    private readonly purchases: PurchaseReader,
    private readonly selections: SelectionReader,
    private readonly secrets: SelectionSecrets,
  ) {}

  /** @throws {PurchaseNotFoundError} le secret n'ouvre pas cette commande. */
  async execute({ purchaseId, secret }: OpenPurchaseQuery): Promise<OpenedPurchase> {
    const purchase = await this.purchases.byId(purchaseId);
    const selection = purchase === null ? null : await this.selections.byId(purchase.selectionId);
    if (
      selection === null ||
      secret === null ||
      !this.secrets.matches(secret, selection.secretHash)
    ) {
      throw new PurchaseNotFoundError();
    }
    const { type, id } = orderSubject(purchaseId);
    return { subjectType: type, subjectId: id };
  }
}
