import type { FolieEventSelectionView } from "@lfd/folie-event-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { PurchaseReader } from "../../purchase/domain/ports/purchase.reader.js";
import { SalesTermsDesk } from "../../terms/application/sales-terms-desk.js";
import { SelectionReader } from "../domain/ports/selection.reader.js";
import { SelectionSecrets } from "../domain/ports/selection-secrets.js";
import { paidUnitPriceCents, totalCentsOf } from "../domain/promo-use.js";
import { isResale } from "../domain/seat-hold.js";
import { Selection } from "../domain/selection.js";
import { assertSecretOpens } from "./selection-support.js";
import { paymentOf } from "./selection-payment-state.js";

export class GetSelectionQuery {
  constructor(
    readonly selectionId: string,
    readonly secret: string | null,
  ) {}
}

/**
 * **Ma sélection** (`plan-e4.md`, § 9) : les places gardées, leurs prix figés
 * et payés, le code posé, l'échéance et le total remise déduite. Une sélection dont l'échéance est passée se lit
 * `expired`, sans ligne, même avant que le balayage ne rende ses places : la
 * lecture n'écrit rien.
 *
 * L'argent se lit sur la commande : une sélection échue peut avoir été payée,
 * et l'écran ne doit alors jamais proposer de recommencer (`plan-front.md`,
 * § 9 quater).
 */
@QueryHandler(GetSelectionQuery)
export class GetSelectionHandler implements IQueryHandler<
  GetSelectionQuery,
  FolieEventSelectionView
> {
  constructor(
    private readonly reader: SelectionReader,
    private readonly purchases: PurchaseReader,
    private readonly secrets: SelectionSecrets,
    private readonly terms: SalesTermsDesk,
    private readonly clock: Clock,
  ) {}

  /** @throws {SelectionNotFoundError} le secret n'ouvre pas la sélection. */
  async execute({ selectionId, secret }: GetSelectionQuery): Promise<FolieEventSelectionView> {
    const found = assertSecretOpens(this.secrets, await this.reader.byId(selectionId), secret);
    const selection = Selection.restore(found);
    const purchase = await this.purchases.ofSelection(selectionId);
    const at = this.clock.now();
    const due = selection.isDueAt(at);
    const state = due ? "expired" : found.state;
    const holds = due ? [] : selection.liveHolds;
    const { promo } = found;
    const live = due || promo?.state === "released" ? null : promo;
    const totalCents = totalCentsOf(holds, live);
    const fullCents = holds.reduce((sum, hold) => sum + hold.count * hold.unitPriceCents, 0);
    const toAccept =
      state === "open" ? await this.terms.toAccept(found.legalEntityId, found.eventId) : null;
    return {
      id: found.id,
      state,
      payment: paymentOf(state, purchase?.state ?? null),
      readAt: at.toISOString(),
      expiresAt: found.expiresAt.toISOString(),
      payingUntil: found.payingUntil?.toISOString() ?? null,
      lines: holds.map((hold) => ({
        id: hold.id,
        sessionId: hold.sessionId,
        ticketTypeId: hold.ticketTypeId,
        count: hold.count,
        unitPriceCents: hold.unitPriceCents,
        paidUnitPriceCents: paidUnitPriceCents(hold, live),
        vatRatePercent: hold.vatRatePercent,
        resale: isResale(hold),
      })),
      totalCents,
      discountCents: fullCents - totalCents,
      promo: live === null ? null : { code: live.code, ticketTypeIds: live.ticketTypeIds },
      // Une fois payée ou échue, le secret ne rouvre pas une adresse postale.
      billing: state === "open" ? found.billing : null,
      terms:
        toAccept === null
          ? null
          : {
              versionId: toAccept.versionId,
              minimumAge: toAccept.entry.minimumAge,
              entryConditions: toAccept.entry.entryConditions,
              entryPrint: toAccept.entryPrint,
            },
    };
  }
}
