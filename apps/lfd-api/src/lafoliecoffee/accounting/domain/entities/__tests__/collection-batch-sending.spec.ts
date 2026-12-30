import { BatchNotConstitutedError } from "../../errors/collection-errors.js";
import { CollectionNoticesNotSentError } from "../../errors/collection-notice-errors.js";
import {
  CollectionDayReachedError,
  NeverSentButSignedError,
  NeverSentHasReturnsError,
  NeverSentNotDepositedError,
} from "../../errors/collection-sending-errors.js";
import { BillingRhythmSetting } from "../../value-objects/billing-rhythm-setting.js";
import { CollectionDay } from "../../value-objects/collection-day.js";
import { Iban } from "../../value-objects/iban.js";
import { Rum } from "../../value-objects/rum.js";
import { InvoicingCalendar } from "../../services/invoicing-calendar.js";
import { CollectionBatch } from "../collection-batch.js";

/**
 * Télécharger vaut envoi, et sa sortie « je ne l'ai pas envoyé »
 * (`plan-procedure-simplifiee.md`, § 2.4). Les jours ne se comparent qu'entre
 * eux : `today` est un paramètre.
 */
const AT = new Date("2026-10-02T09:00:00.000Z");
const STAMP = { at: AT, staffId: "staff_1" };
const DUE = "2026-10-15";
const BEFORE_DUE = "2026-10-14";
const SENT = new Map([[1, "sent" as const]]);

function prepared(): CollectionBatch {
  return CollectionBatch.constitute({
    id: "01JBQ7Z5K8M3QT9P2X4BZZZZZZ",
    legalEntityId: "le_1",
    scheme: "B2B",
    cycle: {
      startsAt: new Date("2026-08-31T22:00:00.000Z"),
      closesAt: new Date("2026-09-30T22:00:00.000Z"),
    },
    previousClosure: null,
    calendar: InvoicingCalendar.following(BillingRhythmSetting.initial()),
    constituted: { at: AT, by: { kind: "staff", staffId: "staff_1" } },
    unmandatedCompanies: [],
    requestedCollectionDay: CollectionDay.of(DUE),
    postponedFromDay: null,
    lines: [
      {
        rank: 1,
        endToEndId: "X-0001",
        mandateId: "m1",
        mandateReference: Rum.create("RUM-1"),
        mandateSignedAt: new Date("2026-08-01T10:00:00.000Z"),
        debtorCompanyId: "c1",
        debtorName: "Port",
        debtorIban: Iban.create("FR7630004000031234567890143"),
        debtorBic: null,
        sequence: "RCUR",
        amountCents: 1_000,
        ordersTotalCents: 1_000,
        orderIds: ["o1"],
        invoices: [],
        priorOrderCount: 0,
        manualInvoices: { count: 0, totalCents: 0 },
      },
    ],
    xml: "<xml/>",
    fileSha256: "0".repeat(64),
  });
}

function sent(): CollectionBatch {
  const batch = prepared();
  batch.send(STAMP, [], SENT, BEFORE_DUE);
  return batch;
}

describe("télécharger vaut envoi", () => {
  it("inscrit le téléchargement et le dépôt ensemble", () => {
    expect(sent().toPersistence()).toMatchObject({
      status: "deposited",
      deposited: STAMP,
      lastDownloadedAt: AT,
    });
  });

  it.each([DUE, "2026-10-16"])("refusé dès l'échéance atteinte (%s)", (today) => {
    const batch = prepared();
    expect(() => batch.send(STAMP, [], SENT, today)).toThrow(CollectionDayReachedError);
    expect(batch.status).toBe("constituted");
  });

  it("garde les refus du dépôt : un avis pas parti, un fichier déjà envoyé", () => {
    expect(() => prepared().send(STAMP, [], new Map([[1, "queued"]]), BEFORE_DUE)).toThrow(
      CollectionNoticesNotSentError,
    );
    expect(() => sent().send(STAMP, [], SENT, BEFORE_DUE)).toThrow(BatchNotConstitutedError);
  });
});

describe("« je ne l'ai pas envoyé »", () => {
  it("termine le lot sous sa propre origine, la trace de l'envoi gardée", () => {
    const batch = sent();
    batch.declareNeverSent(STAMP, [], false);
    expect(batch.toPersistence()).toMatchObject({
      status: "rejected_by_bank",
      deposited: STAMP,
      rejected: { origin: "never_sent" },
    });
  });

  it("refuse dès qu'une preuve dit le contraire, et le lot reste envoyé", () => {
    const batch = sent();
    expect(() => batch.declareNeverSent(STAMP, ["Port"], false)).toThrow(NeverSentHasReturnsError);
    expect(() => batch.declareNeverSent(STAMP, [], true)).toThrow(NeverSentButSignedError);
    expect(batch.status).toBe("deposited");
  });

  it("refuse un lot pas envoyé, ou déjà terminé", () => {
    expect(() => prepared().declareNeverSent(STAMP, [], false)).toThrow(NeverSentNotDepositedError);
    const done = sent();
    done.declareNeverSent(STAMP, [], false);
    expect(() => done.declareNeverSent(STAMP, [], false)).toThrow(NeverSentNotDepositedError);
  });
});
