import {
  ExternalOrderNumberAlreadyInvoicedError,
  ExternalOrderNumberInPeriodQuoteError,
  ExternalOrderNumberNotAcceptedError,
  InvalidExternalOrderNumberError,
} from "../../errors/external-order-number-errors.js";
import type { AccountEngagement } from "../../ports/account-order-engagement.js";
import { ExternalOrderNumber } from "../../value-objects/external-order-number.js";
import { OrderExternalOrderNumber } from "../order-external-order-number.js";

/** La correction de la référence du client, avant et après facturation (§ 3, § 4). */

const FREE: AccountEngagement = { kind: "free" };
const NOT_QUOTED = null;
const ACCEPTED = true;
const NOT_ACCEPTED = false;

function order(number: string | null = null): OrderExternalOrderNumber {
  return OrderExternalOrderNumber.fromSnapshot({
    orderId: "o_1",
    orderNumber: "ORD-1042",
    placedByUserId: "usr_1",
    companyId: "co_chalet_a",
    number: ExternalOrderNumber.stored(number),
  });
}

describe("OrderExternalOrderNumber.correct — avant que la comptabilité la prenne", () => {
  it("pose une référence quand le réglage de la société est coché", () => {
    const target = order();

    expect(target.correct("PO-778", ACCEPTED, FREE, NOT_QUOTED)).toBe(true);
    expect(target.pendingNumber?.value).toBe("PO-778");
    expect(target.before).toBeNull();
  });

  it("change une référence posée", () => {
    const target = order("PO-777");

    expect(target.correct("PO-778", ACCEPTED, FREE, NOT_QUOTED)).toBe(true);
    expect([target.before?.value, target.pendingNumber?.value]).toEqual(["PO-777", "PO-778"]);
  });

  it("refuse de poser une référence quand le réglage n'est pas coché", () => {
    expect(() => order().correct("PO-778", NOT_ACCEPTED, FREE, NOT_QUOTED)).toThrow(
      ExternalOrderNumberNotAcceptedError,
    );
  });

  it("efface une référence même quand le réglage a été décoché depuis", () => {
    const target = order("PO-777");

    expect(target.correct(null, NOT_ACCEPTED, FREE, NOT_QUOTED)).toBe(true);
    expect(target.pendingNumber).toBeNull();
  });

  it("un champ vidé efface, comme `null`", () => {
    const target = order("PO-777");

    expect(target.correct("   ", NOT_ACCEPTED, FREE, NOT_QUOTED)).toBe(true);
    expect(target.pendingNumber).toBeNull();
  });

  it("la même référence n'est pas un geste : rien à écrire", () => {
    const target = order("PO-778");

    expect(target.correct(" PO-778 ", ACCEPTED, FREE, NOT_QUOTED)).toBe(false);
    expect(target.pendingNumber).toBeUndefined();
  });

  it("effacer une commande qui n'en porte pas n'est pas un geste", () => {
    expect(order().correct(null, NOT_ACCEPTED, FREE, NOT_QUOTED)).toBe(false);
  });

  it("refuse une référence mal formée", () => {
    expect(() => order().correct("PO-\n778", ACCEPTED, FREE, NOT_QUOTED)).toThrow(
      InvalidExternalOrderNumberError,
    );
  });
});

describe("OrderExternalOrderNumber.correct — la comptabilité a pris la commande", () => {
  it("facturée : refusée, le numéro de facture dans le message", () => {
    const invoiced: AccountEngagement = {
      kind: "invoiced",
      invoiceNumber: "FA-LFD-2026-000012",
      issuedOn: "2026-10-31",
    };

    expect(() => order("PO-777").correct("PO-778", ACCEPTED, invoiced, NOT_QUOTED)).toThrow(
      ExternalOrderNumberAlreadyInvoicedError,
    );
    expect(() => order("PO-777").correct("PO-778", ACCEPTED, invoiced, NOT_QUOTED)).toThrow(
      /déjà facturée \(FA-LFD-2026-000012\)/u,
    );
  });

  it("engagée dans un lot de prélèvement : refusée, même pour effacer", () => {
    const batched: AccountEngagement = {
      kind: "collecting",
      state: "batched",
      collectionDay: null,
      statementNumber: null,
    };

    expect(() => order("PO-777").correct(null, ACCEPTED, batched, NOT_QUOTED)).toThrow(
      /déjà engagée en comptabilité/u,
    );
  });

  it("un engagement illisible se lit comme engagé", () => {
    expect(() => order().correct("PO-778", ACCEPTED, null, NOT_QUOTED)).toThrow(
      ExternalOrderNumberAlreadyInvoicedError,
    );
  });

  it("dans un devis de période en attente : refusée, le devis nommé", () => {
    const quote = { quoteId: "pq_1", quoteNumber: "D-20261031-1" };

    expect(() => order().correct("PO-778", ACCEPTED, FREE, quote)).toThrow(
      ExternalOrderNumberInPeriodQuoteError,
    );
    expect(() => order().correct("PO-778", ACCEPTED, FREE, quote)).toThrow(/D-20261031-1/u);
  });
});
