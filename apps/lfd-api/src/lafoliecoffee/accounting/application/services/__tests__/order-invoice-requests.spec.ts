import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { Invoice } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { BANK_CARD } from "../../../../../invoicing/channels/body/index.js";
import {
  breakdownOf,
  ISSUED_ON,
  issuedInvoice,
  issueInput,
  LINES,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import {
  CountingNumbering,
  MemoryInvoices,
} from "../../commands/__tests__/monthly-invoice-doubles.js";
import { UlidSequence } from "../../commands/__tests__/collection-doubles.js";
import { RecordingDurable } from "../../commands/__tests__/notice-doubles.js";
import {
  memoryInvoices,
  memoryStandaloneCreditNotes,
  memoryReadiness,
} from "../../../../../invoicing/channels/__tests__/invoices-doubles.js";
import { OrderInvoiceRequests } from "../order-invoice-requests.js";
import {
  linkedOrderIds,
  memoryNothingDue,
  MemoryInvoiceOrderLinks,
} from "./invoice-issuer-doubles.js";

/**
 * **La porte des demandes de pièce** (`le-bloc-invoicing.md`, § 2.1 et
 * § 3.3) : un avoir refusé par code devient le signal d'aujourd'hui, sans
 * numéro pris ni identifiant tiré ; un avoir accepté s'émet. Le jour du
 * fait n'est comparé à aucune horloge métier.
 */

const NOW = new Date("2026-10-08T09:00:00.000Z");
const TTC = breakdownOf(LINES).totalCents;

class CountedIds extends UlidSequence {
  drawn = 0;
  override next(): string {
    this.drawn += 1;
    return super.next();
  }
}

function harness() {
  const invoices = new MemoryInvoices();
  const ids = new CountedIds();
  const numbering = new CountingNumbering();
  const ports = {
    numbering,
    invoices,
    clock: new FixedClock(NOW),
    events: new RecordingPublisher(),
    uow: new DirectUnitOfWork(),
    durable: new RecordingDurable(),
  };
  const issuer = memoryInvoices({ ...ports, ids });
  return {
    invoices,
    ids,
    numbering,
    requests: new OrderInvoiceRequests(
      issuer,
      new MemoryInvoiceOrderLinks(),
      memoryReadiness(),
      memoryNothingDue(),
      memoryStandaloneCreditNotes(ports),
    ),
  };
}

function prepaid(): Invoice {
  return Invoice.issue(
    issueInput({
      orders: [{ reference: "ORD-001", receivedOn: "2026-09-29" }],
      dueOn: ISSUED_ON,
      paymentMeans: { code: BANK_CARD },
      prepayment: { amountCents: TTC, paidOn: "2026-09-28", roundingCents: 0 },
    }),
  );
}

describe("OrderInvoiceRequests — l'avoir d'un remboursement", () => {
  it("émet l'avoir au corps v2, sur la facture acquittée", async () => {
    const h = harness();
    const corrected = prepaid();
    // Le rang 1 est celui de la facture corrigée.
    await h.numbering.next(corrected.toState().legalEntityId, ISSUED_ON);

    const outcome = await h.requests.creditNote({
      issuedOn: ISSUED_ON,
      corrected,
      priorCreditNotes: [],
      orders: corrected.toState().orders.map((order) => ({ ...order, orderId: "o_1" })),
      amountCents: 300,
    });

    expect(outcome.kind).toBe("credited");
    // La commande de l'avoir est rangée par l'application, au rang de sa pièce citée.
    expect(linkedOrderIds(outcome.kind === "credited" ? outcome.creditNote : undefined)).toEqual([
      "o_1",
    ]);
    const state = outcome.kind === "credited" ? outcome.creditNote.toState() : null;
    expect(state?.bodyVersion).toBe(2);
    expect(state?.correctedInvoiceId).toBe(corrected.id);
    expect(h.invoices.inserted).toHaveLength(1);
  });

  it("🔴 une facture du mois : account_invoice, rien d'écrit, aucun identifiant tiré", async () => {
    const h = harness();

    const outcome = await h.requests.creditNote({
      issuedOn: ISSUED_ON,
      corrected: issuedInvoice(),
      priorCreditNotes: [],
      orders: [],
      amountCents: 300,
    });

    expect(outcome).toEqual({ kind: "not_credited", reason: "account_invoice" });
    expect(h.invoices.inserted).toEqual([]);
    expect(h.ids.drawn).toBe(0);
  });

  it("🔴 au-delà de la facture : exceeds_invoice, rien d'écrit", async () => {
    const h = harness();

    const outcome = await h.requests.creditNote({
      issuedOn: ISSUED_ON,
      corrected: prepaid(),
      priorCreditNotes: [],
      orders: [],
      amountCents: TTC + 1,
    });

    expect(outcome).toEqual({ kind: "not_credited", reason: "exceeds_invoice" });
    expect(h.invoices.inserted).toEqual([]);
  });
});
