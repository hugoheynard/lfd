import { BillingPayerNotFoundError } from "../../errors/billing-mode-errors.js";
import {
  NotACardInvoicingPayerError,
  PublicPayerCardGroupingRefusedError,
} from "../../errors/card-invoicing-errors.js";
import type { PayerStanding } from "../../ports/payer-standing.reader.js";
import {
  ensureCardGroupingAllowedFor,
  requireCardInvoicingPayer,
} from "../card-invoicing-payer.js";
import { paris } from "./billing-mode-fixtures.js";

const AT = paris("2026-10-08");
const PAYER: PayerStanding = {
  companyId: "cmp_1",
  name: "Le Bistrot",
  active: true,
  public: false,
  follows: [],
};
const SCHOOL: PayerStanding = { ...PAYER, companyId: "cmp_school", name: "École", public: true };
const SITE: PayerStanding = {
  ...PAYER,
  companyId: "cmp_site",
  name: "Site Annexe",
  follows: [
    {
      companyId: "cmp_site",
      payerId: "cmp_1",
      payerName: "Le Bistrot",
      validFrom: paris("2026-09-01"),
      validTo: null,
    },
  ],
};

describe("requireCardInvoicingPayer", () => {
  it("rend le compte qui est facturé seul", () => {
    expect(requireCardInvoicingPayer("cmp_1", PAYER, AT)).toEqual({
      id: "cmp_1",
      name: "Le Bistrot",
    });
  });

  it("refuse un site facturé chez son principal, en nommant le principal", () => {
    expect(() => requireCardInvoicingPayer("cmp_site", SITE, AT)).toThrow(
      NotACardInvoicingPayerError,
    );
    expect(() => requireCardInvoicingPayer("cmp_site", SITE, AT)).toThrow(/Le Bistrot/u);
  });

  it("refuse un compte inconnu", () => {
    expect(() => requireCardInvoicingPayer("ghost", null, AT)).toThrow(BillingPayerNotFoundError);
  });
});

describe("ensureCardGroupingAllowedFor", () => {
  it("refuse le regroupement à un client public, avec la phrase de Chorus Pro", () => {
    expect(() => ensureCardGroupingAllowedFor(SCHOOL, "per_period")).toThrow(
      PublicPayerCardGroupingRefusedError,
    );
    expect(() => ensureCardGroupingAllowedFor(SCHOOL, "per_period")).toThrow(
      "Un client public reçoit ses factures par Chorus Pro, à chaque commande ; le regroupement n'y est pas ouvert",
    );
  });

  it("laisse un client public à la facture par commande, et un privé libre", () => {
    expect(() => ensureCardGroupingAllowedFor(SCHOOL, "per_order")).not.toThrow();
    expect(() => ensureCardGroupingAllowedFor(PAYER, "per_period")).not.toThrow();
  });
});
