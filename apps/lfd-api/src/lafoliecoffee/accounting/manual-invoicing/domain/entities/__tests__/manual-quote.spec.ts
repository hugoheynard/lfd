import { calculateManualInvoice } from "../../services/manual-invoice-calculation.js";
import {
  ManualQuoteClosedError,
  ManualQuoteDeclineReasonMissingError,
  ManualQuoteEntityChangedError,
  ManualQuoteExpiredError,
  ManualQuoteNotDraftError,
  ManualQuoteNoticeAlreadyRequestedError,
  ManualQuoteSignedAfterDeclineError,
  ManualQuoteStillDraftError,
  ManualQuoteValidityPastError,
} from "../../errors/manual-quote-errors.js";
import { ManualQuote, type ManualQuoteContent } from "../manual-quote.js";

/** Les jours ne se comparent qu'entre eux : aucune horloge réelle n'est lue. */
const AT = new Date("2026-12-11T09:00:00.000Z");
const TODAY = "2026-12-11";
const VALID_UNTIL = "2026-12-31";
const AFTER = "2027-01-01";

const CONTENT: ManualQuoteContent = {
  legalEntityId: "entity_1",
  activityId: "btob-sales-pf",
  buyer: { kind: "company", companyId: "company_1" },
  buyerName: "SAS des Trois Ponts",
  buyerKind: "company",
  payment: "transfer",
  deliveredOn: TODAY,
  deliveredUntil: TODAY,
  deliveryAddressLines: [],
  validUntil: VALID_UNTIL,
  entry: { entries: [] },
  amounts: calculateManualInvoice({
    entries: [
      {
        kind: "line",
        line: {
          label: "Coffret",
          quantityThousandths: 2_000,
          unitPriceMillicents: 1_000_000,
          vatRate: 5.5,
        },
      },
    ],
  }),
};

function draft(content: ManualQuoteContent = CONTENT): ManualQuote {
  return ManualQuote.draft({
    id: "quote_1",
    number: "DV-LFD-2026-000001",
    content,
    duplicatedFromId: null,
    staffId: "staff_1",
    at: AT,
    today: TODAY,
  });
}

function sent(): ManualQuote {
  const quote = draft();
  quote.send(AT, TODAY, false);
  return quote;
}

describe("ManualQuote", () => {
  it("naît brouillon, révision 1, et refuse une validité déjà passée", () => {
    expect(draft().toState()).toMatchObject({ state: "draft", revision: 1, sentAt: null });
    expect(() => draft({ ...CONTENT, validUntil: "2026-12-10" })).toThrow(
      ManualQuoteValidityPastError,
    );
  });

  it("se modifie en brouillon seulement, et jamais vers une autre société", () => {
    const quote = draft();
    quote.revise({ ...CONTENT, buyerName: "Autre" }, AT, TODAY);
    expect(quote.toState()).toMatchObject({ revision: 2, buyerName: "Autre" });
    expect(() => quote.revise({ ...CONTENT, legalEntityId: "entity_2" }, AT, TODAY)).toThrow(
      ManualQuoteEntityChangedError,
    );
    quote.send(AT, TODAY, false);
    expect(() => quote.revise(CONTENT, AT, TODAY)).toThrow(ManualQuoteNotDraftError);
  });

  it("s'envoie une fois ; en automatique, l'e-mail est demandé du même geste", () => {
    const quote = draft();
    quote.send(AT, TODAY, true);
    expect(quote.toState()).toMatchObject({ state: "sent", sentAt: AT, noticeRequestedAt: AT });
    expect(() => quote.send(AT, TODAY, true)).toThrow(ManualQuoteNotDraftError);
    expect(() => quote.requestNotice(AT, TODAY)).toThrow(ManualQuoteNoticeAlreadyRequestedError);
  });

  it("se lit expiré le lendemain de sa validité, sans qu'aucun état ne s'écrive", () => {
    const quote = sent();
    expect(quote.stateOn(VALID_UNTIL)).toBe("sent");
    expect(quote.stateOn(AFTER)).toBe("expired");
    expect(quote.toState().state).toBe("sent");
  });

  it("ne se facture ni ne se refuse expiré ; un brouillon ne se refuse pas", () => {
    expect(() => sent().markInvoiced("inv_1", AT, AFTER)).toThrow(ManualQuoteExpiredError);
    expect(() => sent().decline("Trop cher", AT, AFTER)).toThrow(ManualQuoteExpiredError);
    expect(() => draft().decline("Trop cher", AT, TODAY)).toThrow(ManualQuoteStillDraftError);
  });

  it("passe du brouillon à la facture sans être envoyé, sauf expiré", () => {
    const quote = draft();
    quote.markInvoiced("inv_1", AT, TODAY);
    expect(quote.toState()).toMatchObject({
      state: "invoiced",
      invoiceId: "inv_1",
      sentAt: AT,
      noticeRequestedAt: null,
    });
    expect(() => draft().assertInvoiceable(AFTER)).toThrow(ManualQuoteExpiredError);
  });

  it("signé, un brouillon se fige sans e-mail ; expiré ou facturé, il reçoit encore le signé", () => {
    const signed = {
      key: "k1",
      fileName: "signe.pdf",
      contentType: "application/pdf",
      receivedAt: AT,
      staffId: "staff_1",
    };
    const quote = draft();
    quote.receiveSigned(signed, TODAY);
    expect(quote.toState()).toMatchObject({ state: "sent", signed, noticeRequestedAt: null });
    expect(() => quote.revise(CONTENT, AT, TODAY)).toThrow(ManualQuoteNotDraftError);

    quote.receiveSigned({ ...signed, key: "k2" }, AFTER);
    expect(quote.toState().signed?.key).toBe("k2");
    quote.markInvoiced("inv_1", AT, TODAY);
    quote.receiveSigned({ ...signed, key: "k3" }, AFTER);
    expect(quote.toState()).toMatchObject({ state: "invoiced", signed: { key: "k3" } });
  });

  it("refusé par le client, il ne reçoit pas d'exemplaire signé", () => {
    const quote = sent();
    quote.decline("Trop cher", AT, TODAY);
    expect(() =>
      quote.receiveSigned(
        { key: "k", fileName: "f", contentType: "c", receivedAt: AT, staffId: "s" },
        TODAY,
      ),
    ).toThrow(ManualQuoteSignedAfterDeclineError);
  });

  it("facturé, il garde sa facture et ne se quitte plus", () => {
    const quote = sent();
    quote.markInvoiced("inv_1", AT, TODAY);
    expect(quote.toState()).toMatchObject({ state: "invoiced", invoiceId: "inv_1", closedAt: AT });
    expect(() => quote.markInvoiced("inv_2", AT, TODAY)).toThrow(ManualQuoteClosedError);
    expect(() => quote.decline("non", AT, TODAY)).toThrow(ManualQuoteClosedError);
    expect(quote.stateOn(AFTER)).toBe("invoiced");
  });

  it("refusé, il exige un motif et ne se facture plus", () => {
    const quote = sent();
    expect(() => quote.decline("   ", AT, TODAY)).toThrow(ManualQuoteDeclineReasonMissingError);
    quote.decline("  Trop cher ", AT, TODAY);
    expect(quote.toState()).toMatchObject({ state: "declined", declineReason: "Trop cher" });
    expect(() => quote.assertInvoiceable(TODAY)).toThrow(ManualQuoteClosedError);
  });
});
