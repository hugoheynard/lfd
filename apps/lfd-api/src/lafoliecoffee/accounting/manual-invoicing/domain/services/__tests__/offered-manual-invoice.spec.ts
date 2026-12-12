import {
  OfferedInvoiceAdjustmentError,
  OfferedLineWithoutPriceError,
} from "../../errors/manual-invoice-issuance-errors.js";
import { ManualAmount } from "../../value-objects/manual-amount.js";
import type { ManualLineInput } from "../manual-invoice-input.js";
import { OFFERED_LINE_REASON, offeredManualInvoice } from "../offered-manual-invoice.js";

const COFFRET: ManualLineInput = {
  label: "Coffret",
  quantityThousandths: 2_000,
  unitPriceMillicents: 2_000_000,
  vatRate: 5.5,
};
const JUS: ManualLineInput = {
  label: "Jus",
  quantityThousandths: 1_000,
  unitPriceMillicents: 500_000,
  vatRate: 20,
};

describe("offeredManualInvoice — la facture offerte", () => {
  it("garde chaque ligne à son prix, remisée à 100 %, et rien à payer", () => {
    const body = offeredManualInvoice({
      entries: [
        { kind: "line", line: COFFRET },
        { kind: "group", heading: "Boissons", lines: [JUS] },
      ],
    });

    expect(body.lines).toEqual([
      expect.objectContaining({
        label: "Coffret",
        grossUnitPriceMillicents: 2_000_000,
        unitPriceMillicents: 0,
        amountCents: 0,
        allowanceReasons: [OFFERED_LINE_REASON],
      }),
      expect.objectContaining({ label: "Jus", heading: "Boissons", amountCents: 0 }),
    ]);
    expect(body.vat.totalCents).toBe(0);
    expect(body.allowanceChargeReasons).toEqual([]);
  });

  it.each([
    [
      "une remise de ligne",
      { entries: [{ kind: "line", line: { ...COFFRET, discount: ManualAmount.percent(1_000) } }] },
    ],
    [
      "une remise sur la facture",
      { entries: [{ kind: "line", line: COFFRET }], documentDiscount: ManualAmount.amount(100) },
    ],
    ["une livraison", { entries: [{ kind: "line", line: COFFRET }], deliveryCents: 500 }],
    [
      "un frais",
      {
        entries: [{ kind: "line", line: COFFRET }],
        fees: [{ label: "Emballage", amountCents: 100 }],
      },
    ],
  ] as const)("refuse %s", (_case, input) => {
    expect(() => offeredManualInvoice(input)).toThrow(OfferedInvoiceAdjustmentError);
  });

  it("refuse une ligne sans prix : une facture offerte dit ce qu'elle offre", () => {
    expect(() =>
      offeredManualInvoice({
        entries: [{ kind: "line", line: { ...COFFRET, unitPriceMillicents: 0 } }],
      }),
    ).toThrow(OfferedLineWithoutPriceError);
  });
});
