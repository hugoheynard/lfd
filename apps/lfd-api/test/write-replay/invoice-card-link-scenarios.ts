import { addDays, instantToLocal } from "@lfd/contracts";
import type { PayLinkIntent } from "@lfd/shop-contracts";

import { Invoices } from "../../src/invoicing/channels/requests/invoices.js";
import { StandaloneCreditNotes } from "../../src/invoicing/channels/requests/standalone-credit-notes.js";
import { BUYER } from "../../src/invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { standaloneInput } from "../../src/invoicing/invoice/domain/entities/__tests__/invoice-standalone-fixtures.js";
import { PayLinks, SYSTEM_PAY_LINK_AUTHOR } from "../../src/payment/channels/requests/index.js";
import { UnitOfWork } from "../../src/platform/database/unit-of-work.js";
import { Clock } from "../../src/platform/time/clock.js";
import { cardPaid, e2eCardProviders } from "../card-payments.js";
import { setUpEntity } from "../collection-returns-scene.js";
import { jsonBody } from "../e2e-harness.js";
import { createCompany } from "../factories.js";
import { routeKey, STAFF, staffOf, type ScenarioSet } from "./scenario.js";

const DUE_IN_DAYS = 14;
/** L'avoir partiel posé après le paiement : il fait le trop-perçu. */
const CREDITED_CENTS = 100;

/**
 * La facture à payer par carte d'une période, payée par son lien, puis
 * créditée en partie : « Rembourser le trop-perçu » est le geste (plan
 * `plan-facture-payee-par-lien.md`, § 9.1 B3).
 */
export const INVOICE_CARD_LINK_SCENARIOS: ScenarioSet = {
  [routeKey(
    "lafoliecoffee/accounting/http/admin-invoice-card-link.controller.ts",
    "refundOverpayment",
  )]: async ({ ctx }) => {
    const entityId = await setUpEntity(staffOf(ctx));
    const { id: payerId } = await createCompany(ctx.prisma, {});
    const today = instantToLocal(ctx.app.get(Clock).now()).day;
    const {
      number: _number,
      sellerFacts: _facts,
      seller: _seller,
      ...input
    } = standaloneInput({
      id: "inv_replay_card_link",
      issuedOn: today,
      dueOn: addDays(today, DUE_IN_DAYS),
      buyer: { ...BUYER, companyId: payerId },
      paymentMeans: { code: "48" },
      prepayment: null,
      deliveryPeriod: { start: addDays(today, -3), end: addDays(today, -1) },
    });
    const invoice = await ctx.app
      .get(Invoices)
      .issueStandalone({ ...input, legalEntityId: entityId });
    const { url } = await ctx.app.get(UnitOfWork).run(() =>
      ctx.app.get(PayLinks).open(
        { type: "invoice", id: invoice.id },
        {
          origin: "lafoliecoffee",
          payerLabel: BUYER.name,
          by: SYSTEM_PAY_LINK_AUTHOR,
          byLabel: null,
        },
      ),
    );
    const token = url.slice(url.lastIndexOf("/") + 1);
    const { provider } = e2eCardProviders(ctx);
    const before = provider.issued.length;
    jsonBody<PayLinkIntent>(await ctx.http().post("/pay-links/intent").send({ token }).expect(200));
    await cardPaid(ctx, provider.issued[before] ?? "");
    await ctx.app.get(StandaloneCreditNotes).credit({
      id: "cn_replay_card_link",
      issuedOn: today,
      correctedInvoiceId: invoice.id,
      amount: { kind: "amount", amountCents: CREDITED_CENTS },
      reason: "Geste commercial après paiement",
    });
    return {
      sub: STAFF,
      path: `/admin/accounting/invoices/${invoice.id}/card-link/refund-overpayment`,
    };
  },
};
