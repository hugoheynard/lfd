import type { DurableFact } from "../../../../platform/outbox/durable-event.js";
import { CreditNoteRequestRefusedError } from "../../../channels/requests/index.js";
import { InvoiceRequestRefusedError } from "../../../channels/requests/index.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import type { Invoice } from "../../../channels/body/index.js";
import { BANK_CARD } from "../../../channels/body/index.js";
import { issueInput } from "../../../channels/__tests__/invoicing-fixtures.js";
import { InvoiceNumbering } from "../../../numbering/domain/ports/invoice-numbering.js";
import { InvoiceRepository } from "../../domain/ports/invoice.repository.js";
import { InvoiceNumber } from "../../../channels/body/index.js";
import {
  SettingSteps,
  StepPublisher,
  StepUnitOfWork,
} from "../../../issuer/application/commands/__tests__/issuer-doubles.js";
import { SequentialIds } from "../../../channels/__tests__/invoices-doubles.js";
import { InvoiceIssuer } from "../invoice-issuer.js";
import { FixedSellerSource, requestOf } from "../../../channels/__tests__/invoices-doubles.js";
import type { StandaloneInvoiceRequest } from "../../../channels/requests/index.js";
import type { IssueStandaloneInvoiceInput } from "../../domain/entities/invoice.js";
import { standaloneInput } from "../../domain/entities/__tests__/invoice-standalone-fixtures.js";

/** Date du fait : comparée à aucune horloge, seulement recopiée. */
const NOW = new Date("2026-10-08T09:00:00.000Z");
const ENTITY = issueInput().seller.legalEntityId;
const ISSUED_ON = issueInput().issuedOn;

class StepNumbering extends InvoiceNumbering {
  private rank = 0;

  constructor(private readonly steps: SettingSteps) {
    super();
  }

  next(legalEntityId: string, issuedOn: string): Promise<InvoiceNumber> {
    this.rank += 1;
    const year = Number(issuedOn.slice(0, 4));
    this.steps.log.push(`number:${legalEntityId}:${String(year)}`);
    return Promise.resolve(InvoiceNumber.compose("LFD", year, this.rank));
  }
}

class StepInvoices extends InvoiceRepository {
  readonly inserted: Invoice[] = [];

  constructor(private readonly steps: SettingSteps) {
    super();
  }

  insert(invoice: Invoice): Promise<void> {
    this.steps.log.push(`insert:${invoice.number}`);
    this.inserted.push(invoice);
    return Promise.resolve();
  }

  attachDocument(): Promise<void> {
    this.steps.log.push("attach");
    return Promise.resolve();
  }
}

class StepDurable extends DurablePublisher {
  readonly facts: DurableFact[] = [];

  constructor(private readonly steps: SettingSteps) {
    super();
  }

  publish(fact: DurableFact): Promise<void> {
    this.steps.log.push(`durable:${fact.key}`);
    this.facts.push(fact);
    return Promise.resolve();
  }
}

function harness() {
  const steps = new SettingSteps();
  const invoices = new StepInvoices(steps);
  const events = new StepPublisher(steps);
  const durable = new StepDurable(steps);
  const issuer = new InvoiceIssuer(
    new StepNumbering(steps),
    invoices,
    new FixedSellerSource(),
    new FixedClock(NOW),
    events,
    new StepUnitOfWork(steps),
    durable,
    new SequentialIds(),
  );
  return { steps, invoices, events, durable, issuer };
}

const REQUEST = requestOf(issueInput());

/** Une facture carte, acquittée à l'émission : la seule qu'un avoir automatique corrige. */
const CARD_REQUEST = requestOf(
  issueInput({
    paymentMeans: { code: BANK_CARD },
    prepayment: {
      amountCents: issueInput().vat.totalCents,
      paidOn: issueInput().issuedOn,
      roundingCents: 0,
    },
  }),
);

describe("InvoiceIssuer — numéroter, écrire, journaliser en une transaction", () => {
  it("prend le numéro, écrit la pièce et son fait, dans cet ordre et dans l'unité de travail", async () => {
    const h = harness();

    const invoice = await h.issuer.issue(REQUEST);

    expect(invoice.number).toBe("FA-LFD-2026-000001");
    expect(h.steps.log).toEqual([
      "uow:begin",
      `number:${ENTITY}:2026`,
      "insert:FA-LFD-2026-000001",
      "journal:invoice.issued",
      `durable:invoice.issued:${invoice.id}`,
      "uow:end",
    ]);
    expect(h.durable.facts).toEqual([
      {
        type: "invoice.issued",
        key: `invoice.issued:${invoice.id}`,
        payload: { invoiceId: invoice.id },
      },
    ]);
    expect(h.events.traced[0]?.journalFact()).toEqual({
      type: "invoice.issued",
      subjectType: "invoice",
      subjectId: invoice.id,
      occurredAt: NOW,
      payload: {
        subjectLabel: "FA-LFD-2026-000001",
        legalEntity: { id: ENTITY, name: invoice.toState().seller.name },
        payer: { id: "c_port", name: "Boulangerie du Port" },
        issuedOn: ISSUED_ON,
        orderCount: 2,
        totalCents: invoice.totalTtcCents,
      },
    });
  });

  it("journalise un avoir sous son propre fait, en citant la facture corrigée", async () => {
    const h = harness();
    const corrected = await h.issuer.issue(CARD_REQUEST);

    const note: Invoice = await h.issuer.credit({
      issuedOn: ISSUED_ON,
      corrected,
      priorCreditNotes: [],
      orders: [],
      amountCents: 500,
    });

    // Q3 ne prévient qu'à l'émission d'une facture : l'avoir n'écrit pas
    // `invoice.issued`, mais le sien, qui fait rendre son PDF (E3b).
    expect(h.durable.facts.map((fact) => fact.key)).toEqual([
      `invoice.issued:${corrected.id}`,
      `invoice.credit_note_issued:${note.id}`,
    ]);
    expect(note.totalTtcCents).toBe(500);
    expect(h.events.traced[1]?.journalFact()).toMatchObject({
      type: "invoice.credit_note_issued",
      subjectId: note.id,
      payload: {
        subjectLabel: "FA-LFD-2026-000002",
        correctedInvoice: { id: corrected.id, name: "FA-LFD-2026-000001" },
      },
    });
  });

  /** Un refus levé après la numérotation avorterait la transaction de l'appelant. */
  it("refuse la demande avant de prendre un numéro, et n'écrit rien", async () => {
    const h = harness();

    await expect(h.issuer.issue(requestOf(issueInput({ buyer: null })))).rejects.toBeInstanceOf(
      InvoiceRequestRefusedError,
    );
    expect(h.steps.log).toEqual(["uow:begin"]);
    expect(h.invoices.inserted).toEqual([]);
    expect(h.events.traced).toEqual([]);
    expect(h.durable.facts).toEqual([]);
  });

  it("refuse un avoir au-delà de la facture avant de prendre un numéro", async () => {
    const h = harness();
    const corrected = await h.issuer.issue(CARD_REQUEST);
    const before = h.steps.log.length;

    await expect(
      h.issuer.credit({
        issuedOn: ISSUED_ON,
        corrected,
        priorCreditNotes: [],
        orders: [],
        amountCents: corrected.totalTtcCents + 1,
      }),
    ).rejects.toBeInstanceOf(CreditNoteRequestRefusedError);
    expect(h.steps.log.length).toBe(before);
  });
});

/** La facture sans bon des specs, en demande : sans numéro ni vendeur, avec l'entité. */
function standaloneRequest(
  overrides: Partial<IssueStandaloneInvoiceInput> = {},
): StandaloneInvoiceRequest {
  const { number: _number, sellerFacts: _facts, seller, ...rest } = standaloneInput(overrides);
  return { ...rest, legalEntityId: seller.legalEntityId };
}

describe("InvoiceIssuer — la facture sans bon", () => {
  it("suit le chemin de l'émission : numéro, pièce v3 sans bon, faits, dans l'unité de travail", async () => {
    const h = harness();

    const invoice = await h.issuer.issueStandalone(standaloneRequest());

    expect(h.steps.log).toEqual([
      "uow:begin",
      `number:${ENTITY}:2026`,
      "insert:FA-LFD-2026-000001",
      "journal:invoice.issued",
      `durable:invoice.issued:${invoice.id}`,
      "uow:end",
    ]);
    expect(invoice.toState()).toMatchObject({ bodyVersion: 3, orders: [] });
    expect(h.events.traced[0]?.journalFact()).toMatchObject({ payload: { orderCount: 0 } });
  });

  it("refuse avant de prendre un numéro, et n'écrit rien", async () => {
    const h = harness();

    await expect(
      h.issuer.issueStandalone(standaloneRequest({ buyer: null })),
    ).rejects.toBeInstanceOf(InvoiceRequestRefusedError);
    expect(h.steps.log).toEqual(["uow:begin"]);
    expect(h.invoices.inserted).toEqual([]);
    expect(h.durable.facts).toEqual([]);
  });
});
