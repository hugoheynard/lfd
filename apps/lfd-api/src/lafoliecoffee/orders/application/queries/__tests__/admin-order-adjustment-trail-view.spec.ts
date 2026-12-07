import { StaffAuthors } from "../../../../../staff/directory/domain/staff-author-directory.js";
import type {
  DraftTrailRecord,
  LedgerTrailRecord,
  OrderAdjustmentTrailRecord,
  ProposalTrailRecord,
} from "../../../../accounting/adjustments/domain/ports/order-adjustment-trail.reader.js";
import {
  adjustmentTrailAuthorsOf,
  adjustmentTrailViewOf,
} from "../admin-order-adjustment-trail-view.js";

/*
 * Le fil des rattrapages d'une commande, sur la fiche : chaque geste une
 * fois, du plus ancien au plus récent. Des instants comparés entre eux
 * seulement, jamais à l'horloge.
 */

const T1 = new Date("2026-11-30T08:00:00.000Z");
const T2 = new Date("2026-11-30T09:00:00.000Z");
const T3 = new Date("2026-11-30T10:00:00.000Z");
const T4 = new Date("2026-11-30T11:00:00.000Z");

function author(staffUserId: string, firstName: string) {
  return [
    staffUserId,
    { staffUserId, firstName, lastName: "M", role: "admin", roleLabel: "Admin", jobTitle: "" },
  ] as const;
}

const STAFF = new StaffAuthors(new Map([author("stf_lea", "Léa"), author("stf_tom", "Tom")]));

function ledger(overrides: Partial<LedgerTrailRecord> = {}): LedgerTrailRecord {
  return {
    id: "adj_1",
    gesture: "handover_recorded",
    reason: "Scan oublié",
    staffUserId: "stf_lea",
    recordedAt: T1,
    proposalId: null,
    approvedByStaffId: null,
    ...overrides,
  };
}

function proposal(overrides: Partial<ProposalTrailRecord> = {}): ProposalTrailRecord {
  return {
    id: "prop_1",
    gesture: "delivered_correction",
    status: "pending",
    reason: "Autre — réalité",
    proposedByStaffId: "stf_lea",
    proposedAt: T2,
    decidedByStaffId: null,
    decidedAt: null,
    decisionNote: null,
    failureMessage: null,
    ...overrides,
  };
}

function draft(overrides: Partial<DraftTrailRecord> = {}): DraftTrailRecord {
  return {
    id: "draft_1",
    gesture: "supplement",
    reason: null,
    updatedByStaffId: "stf_tom",
    updatedAt: T4,
    ...overrides,
  };
}

function trail(record: Partial<OrderAdjustmentTrailRecord>): OrderAdjustmentTrailRecord {
  return { ledger: [], proposals: [], drafts: [], ...record };
}

describe("le fil des rattrapages, sur la fiche de commande", () => {
  it("rend un fil vide pour une commande sans rattrapage", () => {
    expect(adjustmentTrailViewOf(trail({}), STAFF)).toEqual([]);
    expect(adjustmentTrailAuthorsOf(trail({}))).toEqual([]);
  });

  it("range registre, propositions et brouillon par instant croissant, quelle que soit la table", () => {
    const view = adjustmentTrailViewOf(
      trail({
        drafts: [draft({ updatedAt: T4 })],
        proposals: [proposal({ proposedAt: T3 })],
        ledger: [
          ledger({ recordedAt: T1 }),
          ledger({ id: "adj_2", gesture: "stop_brought_back", recordedAt: T2 }),
        ],
      }),
      STAFF,
    );

    expect(view.map((entry) => [entry.kind, entry.at])).toEqual([
      ["handover_recorded", T1.toISOString()],
      ["stop_brought_back", T2.toISOString()],
      ["delivered_correction", T3.toISOString()],
      ["supplement", T4.toISOString()],
    ]);
  });

  it("dit un geste immédiat du registre fait, par son auteur, sans décision", () => {
    expect(adjustmentTrailViewOf(trail({ ledger: [ledger()] }), STAFF)).toEqual([
      {
        kind: "handover_recorded",
        state: "done",
        at: T1.toISOString(),
        byName: "Léa M",
        reason: "Scan oublié",
        decidedByName: null,
        decidedAt: null,
        refusal: null,
      },
    ]);
  });

  it("🔴 une proposition validée et la trace qu'elle a écrite au registre ne font qu'une ligne", () => {
    const view = adjustmentTrailViewOf(
      trail({
        proposals: [proposal({ status: "approved", decidedByStaffId: "stf_tom", decidedAt: T3 })],
        ledger: [
          ledger({
            id: "adj_9",
            gesture: "delivered_correction",
            reason: "Autre — réalité",
            recordedAt: T3,
            proposalId: "prop_1",
            approvedByStaffId: "stf_tom",
          }),
        ],
      }),
      STAFF,
    );

    expect(view).toEqual([
      {
        kind: "delivered_correction",
        state: "done",
        at: T2.toISOString(),
        byName: "Léa M",
        reason: "Autre — réalité",
        decidedByName: "Tom M",
        decidedAt: T3.toISOString(),
        refusal: null,
      },
    ]);
  });

  it("garde, faite, une trace du registre dont la proposition n'est pas lue", () => {
    const view = adjustmentTrailViewOf(
      trail({
        ledger: [
          ledger({
            gesture: "observed_cancellation",
            proposalId: "prop_x",
            approvedByStaffId: "stf_tom",
          }),
        ],
      }),
      STAFF,
    );

    expect(view).toEqual([
      expect.objectContaining({
        kind: "observed_cancellation",
        state: "done",
        decidedByName: "Tom M",
        decidedAt: T1.toISOString(),
      }),
    ]);
  });

  it.each([
    ["pending", "pending"],
    ["executing", "pending"],
    ["withdrawn", "withdrawn"],
  ] as const)("dit une proposition `%s` « %s »", (status, state) => {
    const [entry] = adjustmentTrailViewOf(trail({ proposals: [proposal({ status })] }), STAFF);

    expect(entry?.state).toBe(state);
  });

  it("dit la note d'un refus, et qui a refusé", () => {
    const [entry] = adjustmentTrailViewOf(
      trail({
        proposals: [
          proposal({
            status: "rejected",
            decidedByStaffId: "stf_tom",
            decidedAt: T3,
            decisionNote: "pas le bon compte",
          }),
        ],
      }),
      STAFF,
    );

    expect(entry).toMatchObject({
      state: "rejected",
      decidedByName: "Tom M",
      decidedAt: T3.toISOString(),
      refusal: "pas le bon compte",
    });
  });

  it("dit le refus du propriétaire d'une proposition échouée", () => {
    const [entry] = adjustmentTrailViewOf(
      trail({
        proposals: [
          proposal({
            status: "failed",
            decidedByStaffId: "stf_tom",
            decidedAt: T3,
            failureMessage: "La commande est déjà facturée.",
          }),
        ],
      }),
      STAFF,
    );

    expect(entry).toMatchObject({ state: "failed", refusal: "La commande est déjà facturée." });
  });

  it("dit un brouillon ouvert : qui l'a touché en dernier, quand, et son motif s'il est choisi", () => {
    const view = adjustmentTrailViewOf(
      trail({
        drafts: [draft(), draft({ id: "draft_2", gesture: "substitution", reason: "Autre" })],
      }),
      STAFF,
    );

    expect(view).toEqual([
      {
        kind: "supplement",
        state: "draft",
        at: T4.toISOString(),
        byName: "Tom M",
        reason: null,
        decidedByName: null,
        decidedAt: null,
        refusal: null,
      },
      expect.objectContaining({ kind: "substitution", state: "draft", reason: "Autre" }),
    ]);
  });

  it("nomme en une lecture les auteurs, les décideurs et la dernière main d'un brouillon", () => {
    const authors = adjustmentTrailAuthorsOf(
      trail({
        ledger: [ledger({ staffUserId: "a", proposalId: "p", approvedByStaffId: "b" })],
        proposals: [proposal({ proposedByStaffId: "c", decidedByStaffId: "d" })],
        drafts: [draft({ updatedByStaffId: "e" })],
      }),
    );

    expect([...authors].sort()).toEqual(["a", "b", "c", "d", "e"]);
  });
});
