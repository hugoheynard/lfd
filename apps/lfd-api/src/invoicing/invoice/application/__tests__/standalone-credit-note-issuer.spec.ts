import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../platform/events/__tests__/recording-publisher.js";
import type { DurableFact } from "../../../../platform/outbox/durable-event.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import {
  CountingNumbering,
  MemoryCreditableInvoices,
  MemoryInvoices,
  RecordingInvoiceLock,
} from "../../../channels/__tests__/invoices-doubles.js";
import { InvoiceNumbering } from "../../../numbering/domain/ports/invoice-numbering.js";
import { InvoiceNumber } from "../../../numbering/domain/value-objects/invoice-number.js";
import { Invoice } from "../../domain/entities/invoice.js";
import type { StandaloneCreditNoteRequest } from "../../domain/entities/invoice-request.js";
import { standaloneInput } from "../../domain/entities/__tests__/invoice-standalone-fixtures.js";
import { StandaloneCreditNoteRefusedError } from "../../domain/errors/standalone-credit-note-errors.js";
import { standaloneCreditNoteBodyOf } from "../../domain/services/standalone-credit-note.js";
import { StandaloneCreditNoteIssuer } from "../standalone-credit-note-issuer.js";

/**
 * **L'émission de l'avoir d'une facture libre** : jugé à blanc, numéroté,
 * relu après le numéro, écrit et annoncé. Les dates ne sont comparées
 * qu'entre elles.
 */

const NOW = new Date("2026-10-08T09:00:00.000Z");
const INVOICE = Invoice.issueStandalone(standaloneInput());
const ISSUED_ON = INVOICE.toState().issuedOn;

class Durable extends DurablePublisher {
  readonly facts: DurableFact[] = [];
  publish(fact: DurableFact): Promise<void> {
    this.facts.push(fact);
    return Promise.resolve();
  }
}

/** Un numéro qui, à la prise, laisse un avoir concurrent se valider avant lui. */
class RacedNumbering extends InvoiceNumbering {
  constructor(
    private readonly pieces: MemoryInvoices,
    private readonly racer: () => Invoice,
  ) {
    super();
  }
  next(): Promise<InvoiceNumber> {
    this.pieces.inserted.push(this.racer());
    return Promise.resolve(InvoiceNumber.compose("LFD", 2026, 9));
  }
}

/** Le compteur des specs, après la facture : son rang 1 est pris. */
async function afterInvoice(): Promise<CountingNumbering> {
  const numbering = new CountingNumbering();
  await numbering.next(INVOICE.toState().legalEntityId, ISSUED_ON);
  return numbering;
}

async function world(numbering?: (pieces: MemoryInvoices) => InvoiceNumbering, log: string[] = []) {
  const pieces = new MemoryInvoices();
  pieces.inserted.push(INVOICE);
  const events = new RecordingPublisher();
  const durable = new Durable();
  const lock = new RecordingInvoiceLock(log);
  const issuer = new StandaloneCreditNoteIssuer(
    new MemoryCreditableInvoices(pieces),
    numbering?.(pieces) ?? (await afterInvoice()),
    pieces,
    new FixedClock(NOW),
    events,
    new DirectUnitOfWork(),
    durable,
    lock,
  );
  return { pieces, events, durable, issuer, lock };
}

function request(
  overrides: Partial<StandaloneCreditNoteRequest> = {},
): StandaloneCreditNoteRequest {
  return {
    id: "cn_1",
    issuedOn: ISSUED_ON,
    correctedInvoiceId: INVOICE.id,
    amount: { kind: "amount", amountCents: 1_000 },
    reason: "Geste commercial",
    ...overrides,
  };
}

/** L'avoir que le concurrent a validé : tout sauf 5,00 €. */
function concurrentNote(): Invoice {
  const total = INVOICE.toState().vat.totalCents;
  return Invoice.standaloneCreditNote({
    id: "cn_racer",
    number: InvoiceNumber.compose("LFD", 2026, 8),
    issuedOn: ISSUED_ON,
    corrected: INVOICE,
    priorCreditNotes: [],
    ...standaloneCreditNoteBodyOf(INVOICE.toState(), [], {
      kind: "amount",
      amountCents: total - 500,
    }),
    reason: "Concurrent",
  });
}

describe("StandaloneCreditNoteIssuer", () => {
  it("écrit l'avoir sous le numéro pris, et pose ses deux faits", async () => {
    const w = await world();

    const note = await w.issuer.credit(request());

    expect(w.pieces.inserted).toContain(note);
    expect(note.toState()).toMatchObject({
      id: "cn_1",
      type: "381",
      correctedInvoiceId: INVOICE.id,
      buyerKind: "company",
    });
    expect(note.totalTtcCents).toBe(1_000);
    expect(w.events.factTypes()).toEqual(["invoice.credit_note_issued"]);
    expect(w.durable.facts.map((fact) => fact.type)).toEqual(["invoice.credit_note_issued"]);
  });

  it("prend le verrou de la facture corrigée avant de lire et de numéroter", async () => {
    const log: string[] = [];
    const counting = await afterInvoice();
    class LoggedNumbering extends InvoiceNumbering {
      next(entityId: string, issuedOn: string): Promise<InvoiceNumber> {
        log.push("number");
        return counting.next(entityId, issuedOn);
      }
    }
    const w = await world(() => new LoggedNumbering(), log);

    await w.issuer.credit(request());

    expect(log).toEqual([`lock:${INVOICE.id}`, "number"]);
  });

  it("refuse une facture inconnue sans prendre de numéro", async () => {
    const w = await world();

    await expect(w.issuer.credit(request({ correctedInvoiceId: "absente" }))).rejects.toMatchObject(
      { refusal: "credit_invoice_not_found" },
    );
    expect(w.pieces.inserted).toEqual([INVOICE]);
  });

  it("refuse un dépassement avant de prendre un numéro", async () => {
    const w = await world();
    const total = INVOICE.toState().vat.totalCents;

    await expect(
      w.issuer.credit(request({ amount: { kind: "amount", amountCents: total + 1 } })),
    ).rejects.toBeInstanceOf(StandaloneCreditNoteRefusedError);
    expect(w.pieces.inserted).toEqual([INVOICE]);
  });

  it("relit le reste après le numéro : un avoir concurrent validé entre-temps le fait refuser", async () => {
    const w = await world((pieces) => new RacedNumbering(pieces, concurrentNote));

    await expect(w.issuer.credit(request())).rejects.toMatchObject({
      refusal: "credit_exceeds_remaining",
      remainingCents: 500,
    });
    expect(w.pieces.inserted.map((piece) => piece.id)).toEqual([INVOICE.id, "cn_racer"]);
    expect(w.events.factTypes()).toEqual([]);
  });
});
