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
import { renderFacturXml } from "../../../../../invoicing/channels/documents/index.js";
import { orderPretaxCents } from "../../../domain/services/invoice-order-consistency.js";
import type { InvoiceableOrder } from "../../../domain/services/monthly-invoicing.js";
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
import { CurrentExternalNumbers } from "./external-number-doubles.js";
import { CurrentContents } from "./live-content-doubles.js";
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
import { RecordingDurable } from "./notice-doubles.js";
import { MemoryPeriodQuotes } from "./period-quote-doubles.js";
import { noticeHolding } from "../../services/__tests__/invoice-notice-hold-doubles.js";
import { recordingPayLinkOpener } from "../../services/__tests__/invoice-pay-link-doubles.js";

/**
 * **La référence de commande du client à l'émission** (plan
 * `reference-de-commande-du-client.md`, § 5) — ports doublés à la
 * main. Les dates sont le SUJET : l'horloge est fixe et posée par rapport à
 * la clôture demandée.
 */

/** Le 1er octobre 2026 à 00h00, heure de Paris : la clôture de septembre. */
const CLOSURE = "2026-09-30T22:00:00.000Z";
const AFTER_MOMENT = new Date("2026-09-30T21:56:00.000Z");
const FLOOR = new Date("2026-08-31T22:00:00.000Z");

let seq = 0;
function bon(externalOrderNumber?: string): InvoiceableOrder {
  seq += 1;
  const orderNumber = `ORD-X${String(seq).padStart(3, "0")}`;
  const placedAt = new Date(Date.UTC(2026, 8, 10 + seq, 8));
  return {
    orderId: `x${String(seq)}`,
    orderNumber,
    companyId: "c_port",
    placedAt,
    receivedOn: "2026-09-25",
    billedCompanyId: null,
    frozen: frozenOrder(orderNumber, placedAt),
    deliveryNoteNumbers: [`BL-${orderNumber}-1`],
    budgetCommitment: null,
    notPointed: false,
    adjustmentPendingSince: null,
    ...(externalOrderNumber === undefined ? {} : { externalOrderNumber }),
  };
}

function harness() {
  const invoices = new MemoryInvoices();
  const outcomes = new MemoryOutcomes();
  const reader = new FakeMonthlyReader(invoices, outcomes);
  reader.floorAt = FLOOR;
  const mandates = new FakeMandates();
  mandates.mandates = [mandate("c_port")];
  const clock = new FixedClock(AFTER_MOMENT);
  const events = new RecordingPublisher();
  const uow = new DirectUnitOfWork();
  const durable = new RecordingDurable();
  const requests = memoryRequests({
    numbering: new CountingNumbering(),
    invoices: invoices,
    clock: clock,
    events: events,
    uow: uow,
    durable: durable,
  });
  const commitments = new CurrentCommitments(reader);
  const contents = new CurrentContents(reader);
  const externalNumbers = new CurrentExternalNumbers(reader);
  const pointage = new FixedPointage();
  const proposals = new FixedPendingProposals();
  const handler = new IssueMonthlyInvoicesHandler(
    reader,
    new FixedModeDates(),
    new FixedPayerModes(),
    new FixedCreditors(CREDITOR),
    new FixedIssuers([SELLER_FACTS]),
    new FixedBuyers(),
    mandates,
    new StorePayersMeansReader(new PayerMeansStore()),
    requests,
    outcomes,
    new RecordingRowsLock({ log: [] }),
    new FakeCancelled(),
    commitments,
    contents,
    externalNumbers,
    new FixedCommitmentRequirements(),
    new PeriodQuoteShelver(
      new MemoryPeriodQuotes(reader.quotedOrders),
      new RecordingRowsLock({ log: [] }),
      new FakeCancelled(),
      commitments,
      contents,
      externalNumbers,
      pointage,
      proposals,
      new UlidSequence(),
      durable,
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
  return { reader, invoices, contents, externalNumbers, run };
}

describe("IssueMonthlyInvoices — la référence du client, figée bon par bon", () => {
  it("deux références et un bon sans : UNE facture, chaque bon sa référence et son HT", async () => {
    const h = harness();
    const orders = [bon("PO-2026-0778"), bon(), bon("PO-2026-0791")];
    h.reader.orders = orders;

    const report = await h.run();

    expect(report.issued).toHaveLength(1);
    const state = h.invoices.inserted[0]?.toState();
    expect(state?.orders.map((order) => order.externalOrderNumber)).toEqual([
      "PO-2026-0778",
      undefined,
      "PO-2026-0791",
    ]);
    expect(state?.orders.map((order) => order.pretaxCents)).toEqual(
      orders.map((order) => orderPretaxCents(order.frozen)),
    );
    const sum = state?.orders.reduce((total, order) => total + (order.pretaxCents ?? 0), 0);
    expect(sum).toBe(state?.vat.taxableBaseCents);
  });

  /**
   * La course § 5 : la référence d'un bon est corrigée entre la préparation
   * et le verrou de l'émission. Relue sous le verrou, c'est la valeur
   * corrigée qui part — l'ancienne, figée, ne se corrigerait plus.
   */
  it("une référence corrigée avant le verrou : la facture fige la valeur relue, le bon reste", async () => {
    const h = harness();
    const [corrected, cleared, added] = [bon("PO-ANCIENNE"), bon("PO-EFFACÉE"), bon()];
    h.reader.orders = [corrected, cleared, added];
    h.externalNumbers.corrected.set(corrected.orderId, "PO-CORRIGÉE");
    h.externalNumbers.corrected.set(cleared.orderId, null);
    h.externalNumbers.corrected.set(added.orderId, "PO-AJOUTÉE");

    await h.run();

    expect(h.invoices.inserted).toHaveLength(1);
    const state = h.invoices.inserted[0]?.toState();
    const orderIds = linkedOrderIds(h.invoices.inserted[0]);
    expect(state?.orders.map((order, rank) => [orderIds[rank], order.externalOrderNumber])).toEqual(
      [
        [corrected.orderId, "PO-CORRIGÉE"],
        [cleared.orderId, undefined],
        [added.orderId, "PO-AJOUTÉE"],
      ],
    );
    expect(h.externalNumbers.asked).toEqual([[corrected.orderId, cleared.orderId, added.orderId]]);
  });

  it("un bon corrigé avant le verrou sort de la facture, les autres partent ; une lecture pour le groupe", async () => {
    const h = harness();
    const [corrected, kept] = [bon("PO-1"), bon("PO-2")];
    h.reader.orders = [corrected, kept];
    h.contents.changed.set(corrected.orderId, { ...corrected, deliveryNoteNumbers: ["BL-1-2"] });

    await h.run();

    expect(h.invoices.inserted.map((invoice) => linkedOrderIds(invoice))).toEqual([[kept.orderId]]);
    expect(h.contents.asked).toEqual([[corrected.orderId, kept.orderId]]);
  });

  it("une seule référence relue sur tous les bons : BT-13 la porte ; deux : BT-13 reste vide", async () => {
    const same = harness();
    same.reader.orders = [bon("PO-2026-0778"), bon("PO-2026-0778")];
    await same.run();
    const two = harness();
    two.reader.orders = [bon("PO-2026-0778"), bon("PO-2026-0791")];
    await two.run();

    const [sameInvoice] = same.invoices.inserted;
    const [twoInvoice] = two.invoices.inserted;
    expect(sameInvoice === undefined ? "" : renderFacturXml(sameInvoice)).toContain(
      "<ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>PO-2026-0778</ram:IssuerAssignedID>",
    );
    expect(twoInvoice === undefined ? "" : renderFacturXml(twoInvoice)).not.toContain(
      "BuyerOrderReferencedDocument",
    );
  });
});
