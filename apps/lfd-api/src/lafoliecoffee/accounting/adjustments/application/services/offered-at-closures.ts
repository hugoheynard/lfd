import type { AdjustmentDraftGesture } from "@lfd/contracts";
import type { PointageOfferedOrderView } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { BillingFollowsReader } from "../../../domain/ports/monthly-invoicing.reader.js";
import type { InvoicingCalendar } from "../../../domain/services/invoicing-calendar.js";
import { parisDay } from "../../../domain/services/pending-order-cycle.js";
import { unique } from "../../../application/unique-ids.js";
import { OfferedOrdersReader } from "../../domain/ports/offered-orders.reader.js";
import { PayerTradeNamesReader } from "../../domain/ports/payer-trade-names.reader.js";
import { PendingProposalsReader } from "../../domain/ports/pending-proposals.reader.js";
import {
  offeredOrdersAt,
  type OfferedAtClosure,
} from "../../domain/services/offered-at-closure.js";
import { LiveDrafts } from "./live-drafts.js";

type CompanyNames = ReadonlyMap<
  string,
  { readonly tradeName: string | null; readonly legalName: string }
>;

/** Ce qu'une passe lit une fois pour toutes les offertes de la fenêtre. */
interface OfferedFacts {
  readonly names: CompanyNames;
  readonly pending: ReadonlyMap<string, Date>;
  readonly drafted: ReadonlyMap<string, readonly AdjustmentDraftGesture[]>;
}

/**
 * **Les offertes des clôtures d'une fenêtre** (voir
 * `commandes-a-zero-et-offertes.md`, § 7) : à côté de l'assiette,
 * jamais dedans. Les commandes offertes remises dans la période de leur
 * client, chacune sous la clôture où il clôt, avec ses brouillons et la
 * proposition qui l'attend — pour ouvrir ses gestes. Rien de ce qu'elle rend
 * n'entre dans une facture, un compte ou un écart. Une passe de lectures
 * pour toute la fenêtre ; elle n'écrit rien.
 */
@Injectable()
export class OfferedAtClosures {
  constructor(
    private readonly offered: OfferedOrdersReader,
    private readonly follows: BillingFollowsReader,
    private readonly names: PayerTradeNamesReader,
    private readonly proposals: PendingProposalsReader,
    private readonly drafts: LiveDrafts,
  ) {}

  /** Par clôture (son instant ISO), ses offertes ; une clôture sans offerte est absente. */
  async read(
    calendar: InvoicingCalendar,
    closures: readonly Date[],
  ): Promise<ReadonlyMap<string, readonly PointageOfferedOrderView[]>> {
    const first = closures[0];
    const last = closures.at(-1);
    if (first === undefined || last === undefined) {
      return new Map();
    }
    const orders = await this.offered.handedOverBetween(
      parisDay(calendar.periodOf(first).startsAt),
      parisDay(last),
    );
    if (orders.length === 0) {
      return new Map();
    }
    const follows = await this.follows.billingFollowsOf(unique(orders.map((o) => o.companyId)));
    const placed = closures.map((closesAt) => ({
      closesAt,
      rows: offeredOrdersAt(orders, follows, calendar, closesAt),
    }));
    const facts = await this.factsOf(placed.flatMap((closure) => closure.rows));
    return new Map(
      placed
        .filter((closure) => closure.rows.length > 0)
        .map((closure) => [
          closure.closesAt.toISOString(),
          closure.rows.map((row) => offeredViewOf(row, facts)),
        ]),
    );
  }

  private async factsOf(rows: readonly OfferedAtClosure[]): Promise<OfferedFacts> {
    const ids = unique(rows.map((row) => row.order.orderId));
    const companies = unique(rows.flatMap((row) => [row.payerId, row.order.companyId]));
    const [names, pending, drafted] = await Promise.all([
      this.names.namesOf(companies),
      this.proposals.pendingAmong(ids),
      this.drafts.gesturesAmong(ids),
    ]);
    return { names, pending, drafted };
  }
}

/** La forme d'un bon, à zéro, jamais pointé ; le payeur et la valeur en plus. */
function offeredViewOf(row: OfferedAtClosure, facts: OfferedFacts): PointageOfferedOrderView {
  const { order, payerId } = row;
  const payer = facts.names.get(payerId);
  const site = order.companyId === payerId ? null : (facts.names.get(order.companyId) ?? null);
  const draftGestures = facts.drafted.get(order.orderId) ?? [];
  return {
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    companyId: order.companyId,
    site,
    receivedOn: order.receivedOn,
    settledOn: null,
    totalCents: 0,
    gaps: facts.pending.has(order.orderId) ? ["proposal_pending"] : [],
    heldForPointage: false,
    pointage: null,
    hasDraft: draftGestures.length > 0,
    draftGestures,
    payerCompanyId: payerId,
    payerName: payer?.legalName ?? "",
    payerTradeName: payer?.tradeName ?? null,
    offeredValueCents: order.offeredValueCents,
  };
}
