import {
  FixedSellerSource,
  memoryReadiness,
} from "../../../../../invoicing/channels/__tests__/invoices-doubles.js";
import { issueInput } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import type {
  IssuanceReadiness,
  IssuanceReadinessQuery,
} from "../../../../../invoicing/channels/readings/index.js";
import type { InvoiceRequestRefusal } from "../../../../../invoicing/channels/requests/index.js";
import { InvoiceIssuanceBlockedError } from "../../errors/invoice-issuance-blocked.error.js";
import { simulateInvoiceDossier } from "../invoice-dossier.js";
import { invoiceRequestFromDossier, type DossierRequestInput } from "../invoice-from-dossier.js";
import { frozenOrder } from "./collection-fixtures.js";
import { guarded } from "./guarded-fixtures.js";

/** Les dates ne sont comparées qu'entre elles — jamais à l'horloge. */
const PLACED = new Date("2026-09-15T08:00:00.000Z");

function input(overrides: Partial<DossierRequestInput> = {}): DossierRequestInput {
  const computed = simulateInvoiceDossier([frozenOrder("ORD-001", PLACED)]).invoice;
  const {
    lines: _l,
    vat: _v,
    number: _n,
    seller,
    sellerFacts: _f,
    ...issue
  } = issueInput({
    vat: computed.vat,
  });
  return {
    ...issue,
    legalEntityId: seller.legalEntityId,
    orders: guarded(issue.orders),
    computed,
    ...overrides,
  };
}

/** Retient chaque question posée au bloc. */
class CountingReadiness implements Pick<IssuanceReadiness, "refusalsOf"> {
  readonly asked: IssuanceReadinessQuery[] = [];
  constructor(private readonly inner: Pick<IssuanceReadiness, "refusalsOf">) {}
  refusalsOf(query: IssuanceReadinessQuery): Promise<readonly InvoiceRequestRefusal[]> {
    this.asked.push(query);
    return this.inner.refusalsOf(query);
  }
}

async function codesOf(promise: Promise<unknown>): Promise<readonly string[]> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof InvoiceIssuanceBlockedError) {
      return error.blockers.map((blocker) => blocker.code);
    }
    throw error;
  }
  return [];
}

describe("invoiceRequestFromDossier — les manques des parties lus au bloc", () => {
  it("des gardes qui passent : la demande, sans interroger le bloc", async () => {
    const readiness = new CountingReadiness(memoryReadiness());

    const request = await invoiceRequestFromDossier(input(), readiness);

    expect(request.invoice.legalEntityId).toBe(issueInput().seller.legalEntityId);
    expect(readiness.asked).toEqual([]);
  });

  it("une garde de bon refuse : les manques des parties d'abord, puis ceux des bons", async () => {
    const readiness = new CountingReadiness(memoryReadiness(new FixedSellerSource(null)));
    const given = input({
      orders: guarded([{ orderId: "o_2", reference: "ORD-002", receivedOn: null }]),
    });

    expect(await codesOf(invoiceRequestFromDossier(given, readiness))).toEqual([
      "no_issuer",
      "order_delivery_unknown",
    ]);
    expect(readiness.asked.map((query) => query.references)).toEqual([["ORD-002"]]);
  });
});
