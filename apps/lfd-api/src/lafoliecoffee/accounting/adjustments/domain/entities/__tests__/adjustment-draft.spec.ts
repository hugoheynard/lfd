import {
  DraftChangedConcurrentlyError,
  DraftNotOpenError,
  DraftOfAnotherGestureError,
} from "../../errors/draft-errors.js";
import { AdjustmentDraft } from "../adjustment-draft.js";

/**
 * Le brouillon d'« Un article remplacé » (`plan-prix-du-remplacement.md`,
 * § 6.4 et § 6.9, point 5) : la concurrence optimiste, et ses sorts.
 * Instants comparés entre eux seulement.
 */

const T0 = new Date(1_900_000_000_000);
const T1 = new Date(T0.getTime() + 60_000);
const FIRST = { lines: [{ replaced: { sku: "CRO" } }] };
const SECOND = { lines: [{ replaced: { sku: "CRO", quantity: 2 } }] };

function opened(): AdjustmentDraft {
  return AdjustmentDraft.open({
    id: "d_1",
    orderId: "ord_1",
    gesture: "substitution",
    payload: FIRST,
    noteContentVersion: 3,
    staffId: "fiche-a",
    at: T0,
  });
}

/** Le brouillon tel que la base le rend, à la révision `revision`. */
function stored(revision = 1): AdjustmentDraft {
  return AdjustmentDraft.rehydrate({ ...opened().toSnapshot(), revision });
}

describe("AdjustmentDraft.open", () => {
  it("ouvre à la révision 1, sans proposition, et reste à ranger", () => {
    const draft = opened();
    expect(draft.toSnapshot()).toMatchObject({
      status: "open",
      revision: 1,
      proposalId: null,
      updatedByStaffId: "fiche-a",
      updatedAt: T0,
      noteContentVersion: 3,
    });
    expect(draft.origin).toBeNull();
    expect(draft.changed).toBe(true);
  });
});

describe("AdjustmentDraft.revise", () => {
  it("🔴 une saisie différente sur la dernière révision monte la révision et dit qui", () => {
    const draft = stored(4);
    expect(draft.revise(SECOND, 4, "fiche-b", T1)).toBe(5);
    expect(draft.toSnapshot()).toMatchObject({
      payload: SECOND,
      revision: 5,
      updatedByStaffId: "fiche-b",
      updatedAt: T1,
    });
    expect(draft.changed).toBe(true);
  });

  it("🔴 une saisie égale ne change rien et rend la révision courante, même lue dépassée", () => {
    const draft = stored(4);
    expect(draft.revise({ lines: [{ replaced: { sku: "CRO" } }] }, 2, "fiche-b", T1)).toBe(4);
    expect(draft.changed).toBe(false);
    expect(draft.toSnapshot().updatedByStaffId).toBe("fiche-a");
  });

  it("🔴 une saisie différente sur une révision dépassée est refusée, jamais écrasée", () => {
    const draft = stored(4);
    expect(() => draft.revise(SECOND, 3, "fiche-b", T1)).toThrow(DraftChangedConcurrentlyError);
    expect(() => draft.revise(SECOND, 3, "fiche-b", T1)).toThrow(
      /un collègue a modifié ce brouillon/i,
    );
    expect(draft.toSnapshot().payload).toEqual(FIRST);
  });

  it("refuse un brouillon qui n'est plus ouvert", () => {
    const draft = stored();
    draft.abandon("fiche-a", T1);
    expect(() => draft.revise(SECOND, 1, "fiche-a", T1)).toThrow(DraftNotOpenError);
  });
});

describe("AdjustmentDraft.propose / reopen / abandon", () => {
  it("🔴 proposé sur la dernière révision : porte la proposition", () => {
    const draft = stored(2);
    draft.propose("prop_1", "substitution", 2, "fiche-b", T1);
    expect(draft.toSnapshot()).toMatchObject({
      status: "proposed",
      proposalId: "prop_1",
      updatedByStaffId: "fiche-b",
    });
  });

  it("🔴 proposé sur une révision dépassée : refusé", () => {
    const draft = stored(2);
    expect(() => draft.propose("prop_1", "substitution", 1, "fiche-b", T1)).toThrow(
      DraftChangedConcurrentlyError,
    );
  });

  it("🔴 proposé par la proposition d'un autre geste : refusé, et le brouillon reste ouvert", () => {
    const draft = stored(2);
    expect(() => draft.propose("prop_1", "supplement", 2, "fiche-b", T1)).toThrow(
      DraftOfAnotherGestureError,
    );
    expect(() => draft.propose("prop_1", "delivered_correction", 2, "fiche-b", T1)).toThrow(
      "Ce brouillon est celui d'un autre geste : rouvrez la fenêtre du geste.",
    );
    expect(draft.toSnapshot()).toMatchObject({ status: "open", proposalId: null });
    expect(draft.changed).toBe(false);
  });

  it("proposer un brouillon déjà proposé ou abandonné : refusé", () => {
    const proposed = stored();
    proposed.propose("prop_1", "substitution", 1, "fiche-a", T1);
    expect(() => proposed.propose("prop_2", "substitution", 1, "fiche-a", T1)).toThrow(
      DraftNotOpenError,
    );
    const abandoned = stored();
    abandoned.abandon("fiche-a", T1);
    expect(() => abandoned.propose("prop_2", "substitution", 1, "fiche-a", T1)).toThrow(
      DraftNotOpenError,
    );
  });

  it("🔴 rouvert depuis proposé : la saisie revient telle quelle, sans proposition", () => {
    const draft = stored(2);
    draft.propose("prop_1", "substitution", 2, "fiche-b", T1);
    draft.reopen();
    expect(draft.toSnapshot()).toMatchObject({
      status: "open",
      proposalId: null,
      revision: 2,
      payload: FIRST,
    });
  });

  it("ne rouvre qu'un brouillon proposé", () => {
    expect(() => stored().reopen()).toThrow(DraftNotOpenError);
  });

  it("abandonné depuis ouvert ou proposé ; déjà abandonné, il reste tel quel", () => {
    const open = stored();
    open.abandon("fiche-b", T1);
    expect(open.toSnapshot()).toMatchObject({ status: "abandoned", proposalId: null });

    const proposed = stored();
    proposed.propose("prop_1", "substitution", 1, "fiche-a", T0);
    proposed.abandon("fiche-b", T1);
    expect(proposed.toSnapshot()).toMatchObject({ status: "abandoned", proposalId: null });

    const again = AdjustmentDraft.rehydrate(open.toSnapshot());
    again.abandon("fiche-c", T1);
    expect(again.changed).toBe(false);
    expect(again.toSnapshot().updatedByStaffId).toBe("fiche-b");
  });
});

describe("AdjustmentDraft.noteChangedSince", () => {
  it("dit un bon dont la version n'est plus celle du début, ou qui n'est plus remis", () => {
    const draft = stored();
    expect(draft.noteChangedSince(3)).toBe(false);
    expect(draft.noteChangedSince(4)).toBe(true);
    expect(draft.noteChangedSince(null)).toBe(true);
  });
});

describe("AdjustmentDraft.takeOver", () => {
  it("🔴 repris par la revue sur la dernière révision : clos, et dit qui", () => {
    const draft = stored(2);
    draft.takeOver(2, "fiche-b", T1);
    expect(draft.toSnapshot()).toMatchObject({
      status: "abandoned",
      proposalId: null,
      updatedByStaffId: "fiche-b",
      updatedAt: T1,
    });
  });

  it("🔴 une révision dépassée refuse : la saisie d'un collègue n'est pas close sans être vue", () => {
    expect(() => stored(3).takeOver(2, "fiche-b", T1)).toThrow(DraftChangedConcurrentlyError);
  });

  it("refuse un brouillon plus ouvert, et un brouillon de la revue elle-même", () => {
    const closed = stored(1);
    closed.abandon("fiche-a", T1);
    expect(() => closed.takeOver(1, "fiche-b", T1)).toThrow(DraftNotOpenError);
    const review = AdjustmentDraft.rehydrate({
      ...opened().toSnapshot(),
      gesture: "delivered_review",
    });
    expect(() => review.takeOver(1, "fiche-b", T1)).toThrow(DraftOfAnotherGestureError);
  });
});
