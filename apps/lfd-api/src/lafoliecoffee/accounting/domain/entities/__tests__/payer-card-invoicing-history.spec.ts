import {
  CardInvoicingChangePendingError,
  CardInvoicingReasonRequiredError,
  CardInvoicingReasonTooLongError,
  ModeChangeBlocksCardInvoicingChangeError,
  NoScheduledCardInvoicingError,
} from "../../errors/card-invoicing-errors.js";
import { defaultModes, paris } from "../../services/__tests__/billing-mode-fixtures.js";
import type { PayerCardGroupingEntry } from "../../services/card-grouping-timeline.js";
import { PayerTimeline } from "../../services/payer-timeline.js";
import { CARD_GROUPING_REASON_MAX, type CardGrouping } from "../../value-objects/card-grouping.js";
import { PayerCardInvoicingHistory } from "../payer-card-invoicing-history.js";

const PAYER = { id: "cmp_1", name: "Le Bistrot" };
const REASON = "Le client veut une facture par mois";
const gesture = (at: Date, reason = REASON) => ({
  segmentId: "seg_new",
  at,
  staffId: "staff_1",
  reason,
});
/** Les clôtures d'un payeur resté au mensuel par défaut (le 1er). */
const MONTHLY = PayerTimeline.of([], defaultModes());
/** Les clôtures d'un payeur hebdomadaire depuis le 1er octobre (le lundi). */
const WEEKLY = PayerTimeline.of(
  [{ effectiveFrom: paris("2026-10-01"), mode: "weekly", writtenAt: paris("2026-09-20") }],
  defaultModes(),
);
const AWAITING = { cardOrderAwaitingInvoice: true, pendingMode: null };
const QUIET = { cardOrderAwaitingInvoice: false, pendingMode: null };

function entry(
  effectiveFrom: Date,
  grouping: CardGrouping,
  createdAt = paris("2026-09-01"),
): PayerCardGroupingEntry {
  return {
    id: `seg_${effectiveFrom.toISOString()}`,
    effectiveFrom,
    grouping,
    reason: REASON,
    createdAt,
    createdByStaffId: "staff_0",
    cancelledAt: null,
    cancelledByStaffId: null,
  };
}

const history = (entries: readonly PayerCardGroupingEntry[] = []): PayerCardInvoicingHistory =>
  PayerCardInvoicingHistory.reconstitute("le1", PAYER, entries);

describe("PayerCardInvoicingHistory — la facture des paiements par carte d'un payeur", () => {
  it("une commande carte attend sa facture : le regroupement vaut à la prochaine clôture", () => {
    const payer = history();

    expect(payer.change("per_period", gesture(paris("2026-10-08")), MONTHLY, AWAITING)).toEqual({
      kind: "scheduled",
      from: "per_order",
      to: "per_period",
      effectiveAt: paris("2026-11-01"),
      immediate: false,
      reason: REASON,
    });
    expect(payer.toPersistence().freshIds).toEqual(["seg_new"]);
  });

  it("la prochaine clôture est celle du MODE du payeur — le lundi d'un hebdomadaire", () => {
    const change = history().change("per_period", gesture(paris("2026-10-08")), WEEKLY, AWAITING);
    expect(change?.effectiveAt).toEqual(paris("2026-10-12"));
  });

  it("aucune commande carte n'attend : tout de suite, daté de la dernière clôture passée", () => {
    const change = history().change("per_period", gesture(paris("2026-10-08")), WEEKLY, QUIET);
    expect(change).toMatchObject({ effectiveAt: paris("2026-10-05"), immediate: true });
  });

  it("un seul immédiat par période : un segment écrit depuis la clôture programme le suivant", () => {
    const payer = history([entry(paris("2026-10-01"), "per_period", paris("2026-10-03"))]);
    const change = payer.change("per_order", gesture(paris("2026-10-08")), MONTHLY, QUIET);
    expect(change).toMatchObject({ effectiveAt: paris("2026-11-01"), immediate: false });
  });

  it("le même réglage redemandé — en vigueur ou programmé — n'est pas un fait", () => {
    expect(history().change("per_order", gesture(paris("2026-10-08")), MONTHLY, QUIET)).toBeNull();
    const scheduled = history([entry(paris("2026-11-01"), "per_period")]);
    expect(
      scheduled.change("per_period", gesture(paris("2026-10-08")), MONTHLY, AWAITING),
    ).toBeNull();
    expect(scheduled.toPersistence().freshIds).toEqual([]);
  });

  it("refuse un second changement tant que le premier n'a pas pris effet", () => {
    const scheduled = history([entry(paris("2026-11-01"), "per_period")]);
    expect(() =>
      scheduled.change("per_order", gesture(paris("2026-10-08")), MONTHLY, AWAITING),
    ).toThrow(CardInvoicingChangePendingError);
  });

  it("refuse pendant un changement de mode programmé : la clôture visée bougerait", () => {
    const standing = {
      cardOrderAwaitingInvoice: false,
      pendingMode: { mode: "weekly" as const, effectiveFrom: paris("2026-11-01") },
    };
    expect(() =>
      history().change("per_period", gesture(paris("2026-10-08")), MONTHLY, standing),
    ).toThrow(ModeChangeBlocksCardInvoicingChangeError);
  });

  it("refuse un motif vide ou trop long", () => {
    expect(() =>
      history().change("per_period", gesture(paris("2026-10-08"), "   "), MONTHLY, QUIET),
    ).toThrow(CardInvoicingReasonRequiredError);
    const long = "x".repeat(CARD_GROUPING_REASON_MAX + 1);
    expect(() =>
      history().change("per_period", gesture(paris("2026-10-08"), long), MONTHLY, QUIET),
    ).toThrow(CardInvoicingReasonTooLongError);
  });

  it("annule le programmé : la ligne reste, annulée ; le réglage d'avant demeure", () => {
    const payer = history([entry(paris("2026-11-01"), "per_period")]);

    const change = payer.cancelScheduled({ at: paris("2026-10-08"), staffId: "staff_2" });

    expect(change).toEqual({
      kind: "cancelled",
      from: "per_period",
      to: "per_order",
      effectiveAt: paris("2026-11-01"),
      immediate: false,
      reason: null,
    });
    const record = payer.toPersistence();
    expect(record.cancelledIds).toEqual([`seg_${paris("2026-11-01").toISOString()}`]);
    expect(record.entries[0]).toMatchObject({
      cancelledAt: paris("2026-10-08"),
      cancelledByStaffId: "staff_2",
    });
  });

  it("refuse d'annuler un réglage déjà en vigueur, ou quand rien n'est programmé", () => {
    expect(() =>
      history([entry(paris("2026-10-01"), "per_period")]).cancelScheduled({
        at: paris("2026-10-08"),
        staffId: "s",
      }),
    ).toThrow(NoScheduledCardInvoicingError);
  });
});
