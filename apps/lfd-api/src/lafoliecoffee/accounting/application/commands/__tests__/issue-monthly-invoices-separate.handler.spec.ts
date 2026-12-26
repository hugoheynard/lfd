import { FixedInHousePayers } from "../../../../account/application/commands/__tests__/in-house-doubles.js";
import { RecordingClosureCardGrouping } from "./card-grouped-doubles.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { SELLER_FACTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import {
  CREDITOR,
  ENTITY_ID,
  frozenOrder,
  mandate,
} from "../../../domain/services/__tests__/collection-fixtures.js";
import {
  invoiceGroupKey,
  type InvoiceableOrder,
} from "../../../domain/services/monthly-invoicing.js";
import { linkedOrderIds, memoryRequests } from "../../services/__tests__/invoice-issuer-doubles.js";
import { PeriodQuoteShelver } from "../../services/period-quote-shelver.js";
import { IssueMonthlyInvoicesCommand } from "../issue-monthly-invoices.command.js";
import { IssueMonthlyInvoicesHandler } from "../issue-monthly-invoices.handler.js";
import { PayerMeansStore, StorePayersMeansReader } from "./collection-means-doubles.js";
import {
  FakeCancelled,
  FakeMandates,
  FixedBuyers,
  FixedCreditors,
  RecordingRowsLock,
  UlidSequence,
} from "./collection-doubles.js";
import {
  CountingNumbering,
  CurrentCommitments,
  FakeMonthlyReader,
  FixedCommitmentRequirements,
  FixedIssuers,
  FixedModeDates,
  FixedPayerModes,
  FixedPendingProposals,
  FixedPointage,
  MemoryInvoices,
  MemoryOutcomes,
} from "./monthly-invoice-doubles.js";
import { CurrentExternalNumbers } from "./external-number-doubles.js";
import { CurrentContents } from "./live-content-doubles.js";
import { MemoryPeriodQuotes } from "./period-quote-doubles.js";
import { RecordingDurable } from "./notice-doubles.js";
import { noticeHolding } from "../../services/__tests__/invoice-notice-hold-doubles.js";
import { recordingPayLinkOpener } from "../../services/__tests__/invoice-pay-link-doubles.js";

/**
 * **La commande facturée à part** (plan `plan-facturer-une-commande-a-part.md`,
 * § 4.2 et § 6) — l'émission, ports doublés à la main. Les dates sont le
 * SUJET : l'horloge est fixe et posée par rapport à la clôture demandée.
 */

/** Le 1er octobre 2026 à 00h00, heure de Paris : la clôture de septembre. */
const CLOSURE = "2026-09-30T22:00:00.000Z";
const AFTER_MOMENT = new Date("2026-09-30T21:56:00.000Z");
const FLOOR = new Date("2026-08-31T22:00:00.000Z");
/** Le 1er novembre 2026 à 00h00, heure de Paris : la clôture suivante. */
const NEXT_CLOSURE = "2026-10-31T23:00:00.000Z";
const AFTER_NEXT_MOMENT = new Date("2026-10-31T22:56:00.000Z");

let seq = 0;
function bon(companyId: string, overrides: Partial<InvoiceableOrder> = {}): InvoiceableOrder {
  seq += 1;
  const orderNumber = `ORD-S${String(seq).padStart(3, "0")}`;
  const placedAt = new Date("2026-09-15T08:00:00.000Z");
  return {
    orderId: `s${String(seq)}`,
    orderNumber,
    companyId,
    placedAt,
    receivedOn: "2026-09-16",
    billedCompanyId: null,
    frozen: frozenOrder(orderNumber, placedAt),
    deliveryNoteNumbers: [],
    budgetCommitment: null,
    notPointed: false,
    adjustmentPendingSince: null,
    ...overrides,
  };
}

function harness() {
  const invoices = new MemoryInvoices();
  const outcomes = new MemoryOutcomes();
  const reader = new FakeMonthlyReader(invoices, outcomes);
  reader.floorAt = FLOOR;
  const mandates = new FakeMandates();
  mandates.mandates = [mandate("c_port")];
  const means = new PayerMeansStore();
  const clock = new FixedClock(AFTER_MOMENT);
  const events = new RecordingPublisher();
  const uow = new DirectUnitOfWork();
  const requests = memoryRequests({
    numbering: new CountingNumbering(),
    invoices: invoices,
    clock: clock,
    events: events,
    uow: uow,
    durable: new RecordingDurable(),
  });
  const commitments = new CurrentCommitments(reader);
  const contents = new CurrentContents(reader);
  const externalNumbers = new CurrentExternalNumbers(reader);
  const requirements = new FixedCommitmentRequirements();
  const pointage = new FixedPointage();
  const proposals = new FixedPendingProposals();
  const quotes = new MemoryPeriodQuotes(reader.quotedOrders);
  const handler = new IssueMonthlyInvoicesHandler(
    reader,
    new FixedModeDates(),
    new FixedPayerModes(),
    new FixedCreditors(CREDITOR),
    new FixedIssuers([SELLER_FACTS]),
    new FixedBuyers(),
    mandates,
    new StorePayersMeansReader(means),
    requests,
    outcomes,
    new RecordingRowsLock({ log: [] }),
    new FakeCancelled(),
    commitments,
    contents,
    externalNumbers,
    requirements,
    new PeriodQuoteShelver(
      quotes,
      new RecordingRowsLock({ log: [] }),
      new FakeCancelled(),
      commitments,
      contents,
      externalNumbers,
      pointage,
      proposals,
      new UlidSequence(),
      new RecordingDurable(),
      uow,
    ),
    noticeHolding(),
    pointage,
    proposals,
    new UlidSequence(),
    events,
    clock,
    uow,
    new FixedInHousePayers(),
    new RecordingClosureCardGrouping(),
    recordingPayLinkOpener().opener,
  );
  const run = () => handler.execute(new IssueMonthlyInvoicesCommand(ENTITY_ID, CLOSURE));
  const runNext = () => {
    clock.set(AFTER_NEXT_MOMENT);
    return handler.execute(new IssueMonthlyInvoicesCommand(ENTITY_ID, NEXT_CLOSURE));
  };
  const invoiced = () => invoices.inserted.map((invoice) => [...linkedOrderIds(invoice)]);
  return { reader, outcomes, contents, requirements, quotes, pointage, invoiced, run, runNext };
}

/** Un bon mis à part : il porte son propre identifiant. */
function apart(overrides: Partial<InvoiceableOrder> = {}): InvoiceableOrder {
  const order = bon("c_port", overrides);
  return { ...order, separateOrderId: order.orderId };
}

describe("IssueMonthlyInvoices — la commande facturée à part", () => {
  it("une marquée et deux ordinaires : deux factures, deux issues, et le rapport la nomme", async () => {
    const h = harness();
    const [first, marked, second] = [bon("c_port"), apart(), bon("c_port")];
    h.reader.orders = [first, marked, second];

    const report = await h.run();

    expect(h.invoiced()).toEqual([[first.orderId, second.orderId], [marked.orderId]]);
    expect(h.outcomes.rows.size).toBe(2);
    expect(
      h.outcomes.rows.get(invoiceGroupKey("c_port", "m_c_port", null, marked.orderId))?.key,
    ).toMatchObject({ separateOrderId: marked.orderId });
    expect(report.issued.map((issued) => issued.separateOrder)).toEqual([
      undefined,
      { orderId: marked.orderId, orderNumber: marked.orderNumber },
    ]);
  });

  it("rejouée, elle n'émet aucune seconde facture", async () => {
    const h = harness();
    h.reader.orders = [bon("c_port"), apart()];
    await h.run();

    const replay = await h.run();

    expect(replay).toMatchObject({ issued: [], blocked: [] });
    expect(h.invoiced()).toHaveLength(2);
  });

  it("marquée tardive, la clôture déjà passée : elle part à la suivante", async () => {
    const h = harness();
    const ordinary = bon("c_port");
    h.reader.orders = [ordinary];
    await h.run();
    const late = apart();
    h.reader.orders = [ordinary, late];

    expect((await h.run()).issued).toEqual([]);
    const next = await h.runNext();

    expect(next.issued).toHaveLength(1);
    expect(h.invoiced()).toEqual([[ordinary.orderId], [late.orderId]]);
  });

  it("refusée puis réparée, elle part à sa clôture, et le rapport nomme le refus", async () => {
    const h = harness();
    const marked = apart();
    h.reader.orders = [bon("c_port"), marked];
    h.pointage.unpointed.add(marked.orderId);

    const refused = await h.run();
    expect(refused.issued).toHaveLength(1);
    expect(refused.blocked).toEqual([
      expect.objectContaining({
        separateOrder: { orderId: marked.orderId, orderNumber: marked.orderNumber },
      }),
    ]);

    h.pointage.unpointed.clear();
    expect((await h.run()).issued).toEqual([
      expect.objectContaining({
        separateOrder: { orderId: marked.orderId, orderNumber: marked.orderNumber },
      }),
    ]);
  });

  it("marquée entre la préparation et le verrou : elle sort de la facture habituelle, et part ensuite", async () => {
    const h = harness();
    const [stays, moves] = [bon("c_port"), bon("c_port")];
    h.reader.orders = [stays, moves];
    h.contents.changed.set(moves.orderId, { ...moves, separateOrderId: moves.orderId });

    await h.run();
    expect(h.invoiced()).toEqual([[stays.orderId]]);

    h.reader.orders = [stays, { ...moves, separateOrderId: moves.orderId }];
    await h.runNext();
    expect(h.invoiced()).toEqual([[stays.orderId], [moves.orderId]]);
  });

  it("démarquée entre la préparation et le verrou : rien n'est émis pour elle seule", async () => {
    const h = harness();
    const marked = apart();
    const { separateOrderId: _was, ...usual } = marked;
    h.reader.orders = [marked];
    h.contents.changed.set(marked.orderId, usual);

    expect(await h.run()).toMatchObject({ issued: [], blocked: [] });
    expect(h.outcomes.rows.size).toBe(0);
  });

  it("payeur passé au devis de période : un seul devis, les deux commandes dedans", async () => {
    const h = harness();
    h.requirements.requirements.set("c_port", {
      commitmentRequired: true,
      serviceCodeRequired: false,
      timing: "on_period_quote",
    });
    const [ordinary, marked] = [bon("c_port"), apart()];
    h.reader.orders = [ordinary, marked];

    expect(await h.run()).toMatchObject({ issued: [], blocked: [], quoted: 1 });
    expect(h.quotes.all().map((quote) => quote.orderIds)).toEqual([
      [ordinary.orderId, marked.orderId],
    ]);
  });
});
