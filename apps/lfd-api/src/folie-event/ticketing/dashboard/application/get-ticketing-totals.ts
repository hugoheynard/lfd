import type { FolieEventCompanyTotalView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls } from "../../../programme/channels/index.js";
import { SalesReader } from "../domain/ports/sales.reader.js";

export class GetTicketingTotalsQuery {
  constructor(readonly staffUserId: string) {}
}

/**
 * **Le total de la billetterie**, société par société (`tableau-de-bord.md`). À part de
 * la semaine : il relit tout l'historique, et changer de semaine ne le change pas.
 */
@QueryHandler(GetTicketingTotalsQuery)
export class GetTicketingTotalsHandler implements IQueryHandler<
  GetTicketingTotalsQuery,
  readonly FolieEventCompanyTotalView[]
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly sales: SalesReader,
  ) {}

  async execute({
    staffUserId,
  }: GetTicketingTotalsQuery): Promise<readonly FolieEventCompanyTotalView[]> {
    const { legalEntityIds } = await this.walls.of(staffUserId);
    return (await this.sales.totals(legalEntityIds)).map((money) => ({
      legalEntityId: money.legalEntityId,
      paidPurchases: money.paidPurchases,
      collectedCents: money.collectedCents,
      refundedCents: money.refundedCents,
      toRefundCents: money.toRefundCents,
      netCents: money.collectedCents - money.refundedCents,
      refundedByHand: {
        purchases: money.refundedByHandPurchases,
        collectedCents: money.refundedByHandCollectedCents,
      },
    }));
  }
}
