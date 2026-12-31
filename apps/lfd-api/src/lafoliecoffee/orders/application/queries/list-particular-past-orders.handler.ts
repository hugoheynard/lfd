import type { CounterParticularPastOrderView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ParticularStandingReader } from "../../../account/domain/ports/particular-standing.reader.js";
import { ParticularPastOrdersReader } from "../../domain/ports/particular-past-orders.reader.js";
import { ensureParticular } from "../services/particular-buyer-wall.js";
import { ListParticularPastOrdersQuery } from "./list-particular-past-orders.query.js";

/**
 * Les commandes passées d'un particulier, à reprendre à la saisie.
 *
 * @throws {CounterParticularNotFoundError} aucune fiche sous cet identifiant.
 * @throws {CounterBuyerIsCompanyMemberError} la fiche est rattachée à une société.
 * @throws {CounterParticularDisabledError} la fiche est désactivée.
 */
@QueryHandler(ListParticularPastOrdersQuery)
export class ListParticularPastOrdersHandler implements IQueryHandler<
  ListParticularPastOrdersQuery,
  readonly CounterParticularPastOrderView[]
> {
  constructor(
    private readonly particulars: ParticularStandingReader,
    private readonly orders: ParticularPastOrdersReader,
  ) {}

  async execute({
    buyerUserId,
  }: ListParticularPastOrdersQuery): Promise<readonly CounterParticularPastOrderView[]> {
    await ensureParticular(this.particulars, buyerUserId);
    return this.orders.recentOf(buyerUserId);
  }
}
