import type { OrderHandoverProofResponse } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { HandoverProofReader } from "../../../../handover/channels/commerce/index.js";
import { ShipmentRef } from "../../../../production/channels/commerce/index.js";
import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { GetOrderHandoverProofQuery } from "./get-order-handover-proof.query.js";
import { toOrderHandoverProofView } from "./order-handover-proof-view.js";
import { OrderNotFoundError } from "../../domain/errors/order-errors.js";
import { OrderExistenceReader } from "../../domain/ports/order-existence.reader.js";

/**
 * **La carte « Preuve de livraison »** d'une commande.
 *
 * Les pièces appartiennent au retrait : on les lit par le port qu'il publie,
 * jamais dans sa table. `proof: null` dit « pas remise à la porte » — une
 * commande retirée au comptoir n'a rien à montrer ici.
 *
 * @throws {OrderNotFoundError} aucune preuve, et aucune commande à cet identifiant.
 */
@QueryHandler(GetOrderHandoverProofQuery)
export class GetOrderHandoverProofHandler implements IQueryHandler<
  GetOrderHandoverProofQuery,
  OrderHandoverProofResponse
> {
  constructor(
    private readonly proofs: HandoverProofReader,
    private readonly staffAuthors: StaffAuthorDirectory,
    private readonly orders: OrderExistenceReader,
  ) {}

  async execute(query: GetOrderHandoverProofQuery): Promise<OrderHandoverProofResponse> {
    // La fiche d'une commande montre la preuve de son rang 1 ; celle d'un
    // reliquat y entre avec « reste relivré » (plan E7 reliquat, L8).
    const exhibit = await this.proofs.ofShipment(ShipmentRef.firstOf(query.orderId));
    if (exhibit === null) {
      if (!(await this.orders.exists(query.orderId))) {
        throw new OrderNotFoundError(query.orderId);
      }
      return { proof: null };
    }
    const authors = await this.staffAuthors.identify([exhibit.handedOverBy]);
    return { proof: toOrderHandoverProofView(exhibit, authors.nameOf(exhibit.handedOverBy)) };
  }
}
