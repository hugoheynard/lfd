import type { PlaceOrderPayload } from "@lfd/contracts";

import { Order } from "../../../domain/entities/order.js";
import { draftFrom } from "../../../domain/entities/__tests__/priced-input.fixture.js";
import {
  SeparateInvoiceAccountRequiredError,
  SeparateInvoiceNotAcceptedError,
} from "../../../domain/errors/separate-invoice-choice-errors.js";
import type { PayerCommitmentTerms } from "../../../domain/services/budget-commitment-rule.js";
import { IN_HOUSE_ORDER_REASON } from "../../../domain/value-objects/order-offer.js";
import { FixedCommitmentTerms } from "../../commands/__tests__/commitment-doubles.js";
import { takeSeparateInvoiceChoice } from "../separate-invoice-choice.js";
import { OpenChoices, publicTerms } from "./separate-invoice-choice.doubles.js";

/**
 * **« Facturer cette commande à part », jugé à la passation** : le règlement au
 * compte écrit, puis le choix ouvert au PAYEUR. Les jours ne sont comparés à
 * aucune horloge.
 */

function order(companyId: string | null, payerId: string | null, inHouse = false): Order {
  return Order.draft(
    draftFrom({
      companyId,
      billedCompanyId: payerId,
      principal: null,
      placedByStaffId: null,
      buyerKind: "registered",
      agreed: {
        window: { value: null, source: "default" },
        contact: { value: null, source: "default" },
        signatureRequired: { value: false, source: "default" },
      },
      placedByUserId: "usr_1",
      fulfillment: {
        method: "pickup",
        deliveryZoneId: null,
        deliveryAddress: null,
        deliveryAddressId: null,
        pickupAddress: {
          label: "Labo",
          ligne1: "1 route",
          ligne2: "",
          codePostal: "73150",
          ville: "Val d'Isère",
          pays: "France",
          siteId: "site_labo",
        },
      },
      requestedDeliveryDate: new Date(0),
      note: "",
      catalogVersionId: null,
      lines: [
        {
          sku: "VIE-001",
          productName: "Croissant",
          unitPriceMillicents: 120_000,
          vatRate: 5.5,
          saleUnit: "piece",
          quantity: 2,
        },
      ],
      promotions: [],
      lateFee: null,
      voucher: null,
      salesTerms: { document: "salesTermsPro", revision: null, fileId: null },
      locale: null,
      ...(inHouse ? { offer: IN_HOUSE_ORDER_REASON } : {}),
    }),
  );
}

const ASKED: Pick<PlaceOrderPayload, "separateInvoice" | "settlement"> = {
  separateInvoice: true,
  settlement: "account",
};

function ports(choices: OpenChoices, terms: ReadonlyMap<string, PayerCommitmentTerms> = new Map()) {
  return { choices, requirements: new FixedCommitmentTerms(terms) };
}

describe("takeSeparateInvoiceChoice", () => {
  it.each([undefined, false])("non demandé (%s) : rien n'est lu", async (separateInvoice) => {
    const placed = order("site_a", "co_groupe");
    const reads = ports(new OpenChoices("co_groupe"));

    await takeSeparateInvoiceChoice(placed, { separateInvoice, settlement: null }, reads);

    expect(placed.isInvoicedSeparately).toBe(false);
    expect([reads.choices.asked, reads.requirements.asked]).toEqual([[], []]);
  });

  it("ouvert sur le principal qui paie : la commande de son site fait sa facture", async () => {
    const placed = order("site_a", "co_groupe");
    const reads = ports(new OpenChoices("co_groupe"));

    await takeSeparateInvoiceChoice(placed, ASKED, reads);

    expect(placed.isInvoicedSeparately).toBe(true);
    expect(reads.choices.asked).toEqual(["co_groupe"]);
  });

  it("ouvert sur le principal, mais le site paie les siennes : refusé", async () => {
    const placed = order("site_a", "site_a");

    await expect(
      takeSeparateInvoiceChoice(placed, ASKED, ports(new OpenChoices("co_groupe"))),
    ).rejects.toThrow(SeparateInvoiceNotAcceptedError);
    expect(placed.isInvoicedSeparately).toBe(false);
  });

  it.each(["card", null] as const)(
    "règlement %s : refusé avant toute lecture",
    async (settlement) => {
      const reads = ports(new OpenChoices("co_1"));

      await expect(
        takeSeparateInvoiceChoice(order("co_1", "co_1"), { ...ASKED, settlement }, reads),
      ).rejects.toThrow(SeparateInvoiceAccountRequiredError);
      expect(reads.choices.asked).toEqual([]);
    },
  );

  it("sans société, ou payeur maison : refusé, même si le choix est ouvert", async () => {
    const reads = ports(new OpenChoices("co_1"));

    for (const placed of [order(null, null), order("co_1", "co_1", true)]) {
      await expect(takeSeparateInvoiceChoice(placed, ASKED, reads)).rejects.toThrow(
        SeparateInvoiceNotAcceptedError,
      );
    }
  });

  it("payeur sur devis de période : refusé ; public à la commande : accepté", async () => {
    const at = (timing: "at_order" | "on_period_quote") =>
      ports(new OpenChoices("co_1"), new Map([["co_1", publicTerms(timing)]]));
    const accepted = order("co_1", "co_1");

    await expect(
      takeSeparateInvoiceChoice(order("co_1", "co_1"), ASKED, at("on_period_quote")),
    ).rejects.toThrow(SeparateInvoiceNotAcceptedError);
    await takeSeparateInvoiceChoice(accepted, ASKED, at("at_order"));

    expect(accepted.isInvoicedSeparately).toBe(true);
  });

  it("les refus parlent au client : la case à décocher, aucun de nos mots", () => {
    for (const error of [
      new SeparateInvoiceNotAcceptedError(),
      new SeparateInvoiceAccountRequiredError(),
    ]) {
      expect(error.message).toContain("écochez « Facturer cette commande à part »");
      expect(error.message).not.toMatch(/Chorus|réglage|fiche|payeur|devis|principal/iu);
    }
  });
});
