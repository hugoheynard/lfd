import { SELLER_FACTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import type { CardGrouping } from "../../../domain/value-objects/card-grouping.js";
import { InvoicingCalendar } from "../../../domain/services/invoicing-calendar.js";
import { defaultModes, paris } from "../../../domain/services/__tests__/billing-mode-fixtures.js";
import { groupedWorld } from "../../commands/__tests__/card-grouped-world.js";

/**
 * **Les factures regroupées d'une clôture** (`plan-facture-carte-regroupee.md`,
 * § 3.4, § 8.5) : qui est tenté, et qui ne l'est pas. Les payeurs sont au
 * mensuel par défaut ; les instants ne se comparent qu'entre eux.
 */

const ENTITY = { id: SELLER_FACTS.legalEntityId, name: "La Folie Douce" };
const CLOSURE = paris("2026-10-01");
const AT = paris("2026-09-30", "23:57");
const CALENDAR = InvoicingCalendar.of(defaultModes(), []);

function setting(
  w: ReturnType<typeof groupedWorld>,
  payerCompanyId: string,
  grouping: CardGrouping,
  effectiveFrom = paris("2026-08-01"),
): void {
  w.settings.rows.push({
    id: `seg_${payerCompanyId}`,
    legalEntityId: ENTITY.id,
    payerCompanyId,
    effectiveFrom,
    grouping,
    reason: "motif",
    createdAt: effectiveFrom,
    createdByStaffId: "staff",
    cancelledAt: null,
    cancelledByStaffId: null,
  });
}

describe("CardGroupedInvoicer — les payeurs d'une clôture", () => {
  it("ne tente que les payeurs regroupés au début de leur période, hors restaurants maison", async () => {
    const w = groupedWorld(AT);
    setting(w, "c_grouped", "per_period");
    setting(w, "c_per_order", "per_order");
    setting(w, "c_late", "per_period", paris("2026-09-15"));
    setting(w, "c_maison", "per_period");
    w.inHouse.ids.add("c_maison");

    const issues = await w.invoicer.issueAt(ENTITY, CALENDAR, CLOSURE, AT);

    expect(issues).toEqual([{ kind: "empty", payerCompanyId: "c_grouped" }]);
    expect(w.orders.asked).toEqual([
      {
        payerCompanyId: "c_grouped",
        period: { startsAt: paris("2026-09-01"), closesAt: CLOSURE },
      },
    ]);
  });

  it("un instant qui n'est pas la clôture du payeur : personne n'est tenté", async () => {
    const w = groupedWorld(AT);
    setting(w, "c_grouped", "per_period");

    expect(await w.invoicer.issueAt(ENTITY, CALENDAR, paris("2026-09-21"), AT)).toEqual([]);
  });
});
