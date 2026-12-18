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
import type { InvoiceableOrder } from "../../../domain/services/monthly-invoicing.js";
import { memoryRequests } from "../../services/__tests__/invoice-issuer-doubles.js";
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
 * **La facture d'un payeur à la carte par lien** (plan
 * `plan-facture-payee-par-lien.md`, § 5.2, S10) — ports doublés à la main.
 * Elle fige le 48 sans mandat ni déjà payé, à l'échéance du virement, et
 * son lien s'ouvre dans la transaction d'émission ; une clôture rejouée
 * n'en ouvre pas de second. Les dates sont le SUJET : l'horloge est fixe et
 * posée par rapport à la clôture demandée.
 */

/** Le 1er octobre 2026 à 00h00, heure de Paris : la clôture de septembre. */
const CLOSURE = "2026-09-30T22:00:00.000Z";
const AFTER_MOMENT = new Date("2026-09-30T21:56:00.000Z");
const FLOOR = new Date("2026-08-31T22:00:00.000Z");
/** Le jour d'émission (veille de la clôture) plus les 15 jours de virement de `CREDITOR`. */
const TRANSFER_DUE_ON = "2026-10-15";

let seq = 0;
function bon(companyId: string): InvoiceableOrder {
  seq += 1;
  const orderNumber = `ORD-L${String(seq).padStart(3, "0")}`;
  const placedAt = new Date(Date.UTC(2026, 8, 10 + seq, 8));
  return {
    orderId: `l${String(seq)}`,
    orderNumber,
    companyId,
    placedAt,
    receivedOn: "2026-09-25",
    billedCompanyId: null,
    frozen: frozenOrder(orderNumber, placedAt),
    deliveryNoteNumbers: [`BL-${orderNumber}-1`],
    budgetCommitment: null,
    notPointed: false,
    adjustmentPendingSince: null,
  };
}

function cardLinkPayer(store: PayerMeansStore, payerCompanyId: string): void {
  store.rows.push({
    id: `means_${payerCompanyId}`,
    legalEntityId: ENTITY_ID,
    payerCompanyId,
    means: "card_link",
    reason: "à sa demande",
    effectiveFrom: FLOOR,
    cancelledAt: null,
    createdAt: FLOOR,
    createdByStaffId: "staff_1",
    cancelledByStaffId: null,
  });
}

function harness() {
  const invoices = new MemoryInvoices();
  const outcomes = new MemoryOutcomes();
  const reader = new FakeMonthlyReader(invoices, outcomes);
  reader.floorAt = FLOOR;
  const mandates = new FakeMandates();
  // Un mandat actif chez le payeur carte : la carte par lien l'emporte quand même.
  mandates.mandates = [mandate("c_card"), mandate("c_port")];
  const means = new PayerMeansStore();
  cardLinkPayer(means, "c_card");
  const clock = new FixedClock(AFTER_MOMENT);
  const events = new RecordingPublisher();
  const uow = new DirectUnitOfWork();
  const durable = new RecordingDurable();
  const requests = memoryRequests({
    numbering: new CountingNumbering(),
    invoices,
    clock,
    events,
    uow,
    durable,
  });
  const commitments = new CurrentCommitments(reader);
  const contents = new CurrentContents(reader);
  const externalNumbers = new CurrentExternalNumbers(reader);
  const pointage = new FixedPointage();
  const proposals = new FixedPendingProposals();
  const { opener, links } = recordingPayLinkOpener();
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
    opener,
  );
  const run = () => handler.execute(new IssueMonthlyInvoicesCommand(ENTITY_ID, CLOSURE));
  return { reader, invoices, links, run };
}

describe("IssueMonthlyInvoices — un payeur à la carte par lien", () => {
  it("fige le 48 sans mandat ni déjà payé, à l'échéance du virement", async () => {
    const h = harness();
    h.reader.orders = [bon("c_card")];

    const report = await h.run();

    expect(report.issued).toHaveLength(1);
    expect(h.invoices.inserted[0]?.toState()).toMatchObject({
      paymentMeans: { code: "48" },
      prepayment: null,
      dueOn: TRANSFER_DUE_ON,
    });
  });

  it("ouvre le lien de la facture, une fois, par le système et au nom de l'acheteur", async () => {
    const h = harness();
    h.reader.orders = [bon("c_card")];

    await h.run();

    const state = h.invoices.inserted[0]?.toState();
    expect(h.links.opened).toEqual([
      {
        subject: { type: "invoice", id: state?.id },
        request: {
          origin: "lafoliecoffee",
          payerLabel: state?.buyer.name,
          by: "system",
          byLabel: null,
        },
      },
    ]);
  });

  it("n'ouvre aucun lien pour un payeur au prélèvement de la même clôture", async () => {
    const h = harness();
    h.reader.orders = [bon("c_card"), bon("c_port")];

    await h.run();

    expect(h.invoices.inserted).toHaveLength(2);
    expect(h.links.opened.map((opened) => opened.subject.id)).toEqual([
      h.invoices.inserted.find((invoice) => invoice.toState().paymentMeans?.code === "48")?.id,
    ]);
  });

  it("rejouée, la clôture ne réémet pas la facture et n'ouvre pas de second lien", async () => {
    const h = harness();
    h.reader.orders = [bon("c_card")];

    await h.run();
    const replay = await h.run();

    expect(replay.issued).toEqual([]);
    expect(h.invoices.inserted).toHaveLength(1);
    expect(h.links.opened).toHaveLength(1);
  });
});
