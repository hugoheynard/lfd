import { ObservedCancellationReason } from "../../value-objects/observed-cancellation-reason.js";
import {
  ProposalClosedError,
  ProposalExecutingError,
  ProposalNoteInvalidError,
  ProposalRejectedByAuthorError,
  ProposalSelfApprovalRefusedError,
  ProposalWithdrawalRefusedError,
} from "../../errors/proposal-errors.js";
import { AdjustmentProposal } from "../adjustment-proposal.js";

/** L'agrégat de la validation à deux : chaque transition, chaque refus. Instants entre eux seulement. */
const AT = new Date(1_900_000_000_000);
const LATER = new Date(AT.getTime() + 60_000);
const AUTHOR = "fiche-auteur";
const OTHER = "fiche-validateur";

function proposed(): AdjustmentProposal {
  return AdjustmentProposal.propose({
    id: "prop_1",
    orderId: "ord_1",
    orderReference: "ORD-1",
    act: {
      gesture: "observed_cancellation",
      payload: { cause: "duplicate", keptOrderId: "ord_0", notifyCustomer: true },
      seen: { regime: "paid", totalCents: 1_000, capturedCents: 1_000 },
    },
    reason: ObservedCancellationReason.of("duplicate", "  passée deux fois  "),
    proposedByStaffId: AUTHOR,
    proposedAt: AT,
    intentKey: "k",
  });
}

/** Une proposition relue de la base, dans l'état dit. */
function stored(prepare: (proposal: AdjustmentProposal) => void = () => undefined) {
  const proposal = proposed();
  prepare(proposal);
  return AdjustmentProposal.rehydrate(proposal.toSnapshot());
}

describe("AdjustmentProposal — proposer", () => {
  it("naît en attente, neuve (aucun état lu), le motif jugé", () => {
    const proposal = proposed();

    expect(proposal.status).toBe("pending");
    expect(proposal.origin).toBeNull();
    expect(proposal.reasonCode).toBe("duplicate");
    expect(proposal.reasonText).toBe("passée deux fois");
    expect(proposal.toSnapshot()).toMatchObject({
      execution: null,
      decision: null,
      adjustmentId: null,
    });
  });

  it("relue, elle garde son état comme origine des écritures conditionnées", () => {
    expect(stored((p) => p.startExecution(OTHER, "refused", AT)).origin).toBe("executing");
  });
});

describe("AdjustmentProposal — valider", () => {
  it("commence, puis valide : le sort nomme qui achève, la trace dit si c'était l'auteur", () => {
    const proposal = stored();

    proposal.startExecution(OTHER, "refused", AT);
    expect(proposal.toSnapshot().execution).toEqual({ byStaffId: OTHER, since: AT });
    const approval = proposal.approve(
      "fiche-qui-acheve",
      { id: "adj_1", result: { kept: "ord_0" } },
      "refused",
      LATER,
    );

    expect(approval).toEqual({
      proposalId: "prop_1",
      approvedByStaffId: "fiche-qui-acheve",
      selfApproved: false,
      selfApprovalGround: null,
    });
    expect(proposal.toSnapshot()).toMatchObject({
      status: "approved",
      execution: null,
      adjustmentId: "adj_1",
      result: { kept: "ord_0" },
      decision: { byStaffId: "fiche-qui-acheve", at: LATER, note: null, failureMessage: null },
    });
  });

  it("refuse l'auteur sans son droit propre, l'admet avec", () => {
    expect(() => stored().startExecution(AUTHOR, "refused", AT)).toThrow(
      ProposalSelfApprovalRefusedError,
    );
    const proposal = stored();
    proposal.startExecution(AUTHOR, "granted_right", AT);
    expect(
      proposal.approve(AUTHOR, { id: "adj_1", result: {} }, "granted_right", LATER).selfApproved,
    ).toBe(true);
  });

  it.each([
    ["refused", true],
    ["granted_right", false],
    ["four_eyes_off", false],
  ] as const)(
    "l'auteur, motif « %s » : refusé = %s, et une autre personne valide quel qu'il soit",
    (ground, refused) => {
      const byAuthor = () => stored().startExecution(AUTHOR, ground, AT);
      if (refused) {
        expect(byAuthor).toThrow(ProposalSelfApprovalRefusedError);
      } else {
        expect(byAuthor).not.toThrow();
      }
      expect(() => stored().startExecution(OTHER, ground, AT)).not.toThrow();
    },
  );

  it("validation à quatre yeux éteinte : l'auteur applique, la trace en garde le motif", () => {
    const proposal = stored();
    proposal.startExecution(AUTHOR, "four_eyes_off", AT);

    expect(proposal.approve(AUTHOR, { id: "adj_1", result: {} }, "four_eyes_off", LATER)).toEqual({
      proposalId: "prop_1",
      approvedByStaffId: AUTHOR,
      selfApproved: true,
      selfApprovalGround: "four_eyes_off",
    });
  });

  it("une autre personne qui achève ne porte aucun motif d'auto-validation", () => {
    const proposal = stored((p) => p.startExecution(OTHER, "four_eyes_off", AT));

    expect(
      proposal.approve(OTHER, { id: "adj_1", result: {} }, "four_eyes_off", LATER)
        .selfApprovalGround,
    ).toBeNull();
  });

  it("l'auteur qui achève sans motif est refusé, et la proposition reste en cours", () => {
    const proposal = stored((p) => p.startExecution(AUTHOR, "granted_right", AT));

    expect(() => proposal.approve(AUTHOR, { id: "adj_1", result: {} }, "refused", LATER)).toThrow(
      ProposalSelfApprovalRefusedError,
    );
    expect(proposal.status).toBe("executing");
  });

  it("une validation restée en cours se reprend, par une autre personne", () => {
    const proposal = stored((p) => p.startExecution(OTHER, "refused", AT));

    proposal.startExecution("fiche-reprise", "refused", LATER);

    expect(proposal.toSnapshot().execution).toEqual({ byStaffId: "fiche-reprise", since: LATER });
  });

  it("ne valide pas une proposition qui n'est pas en cours", () => {
    expect(() => stored().approve(OTHER, { id: "adj_1", result: {} }, "refused", AT)).toThrow(
      ProposalExecutingError,
    );
  });

  it.each([
    [
      "déjà validée",
      (p: AdjustmentProposal) => (
        p.startExecution(OTHER, "refused", AT),
        p.approve(OTHER, { id: "a", result: {} }, "refused", AT)
      ),
    ],
    ["refusée", (p: AdjustmentProposal) => p.reject(OTHER, "non", AT)],
    ["retirée", (p: AdjustmentProposal) => p.withdraw(AUTHOR, AT)],
    [
      "échouée",
      (p: AdjustmentProposal) => (
        p.startExecution(OTHER, "refused", AT),
        p.fail(OTHER, "refus", AT)
      ),
    ],
  ])("ne commence pas une validation sur une proposition %s", (_, close) => {
    const proposal = stored((p) => {
      close(p);
    });

    expect(() => proposal.startExecution(OTHER, "refused", LATER)).toThrow(ProposalClosedError);
  });
});

describe("AdjustmentProposal — échouer, revenir à l'attente", () => {
  it("échoue avec le refus du propriétaire", () => {
    const proposal = stored((p) => p.startExecution(OTHER, "refused", AT));

    proposal.fail(OTHER, "  Déjà facturée.  ", LATER);

    expect(proposal.toSnapshot()).toMatchObject({
      status: "failed",
      execution: null,
      decision: { byStaffId: OTHER, at: LATER, failureMessage: "Déjà facturée." },
    });
  });

  it("une panne efface la validation en cours, et rien d'autre", () => {
    const proposal = stored((p) => p.startExecution(OTHER, "refused", AT));
    const before = proposal.toSnapshot();

    proposal.backToPending();

    expect(proposal.toSnapshot()).toEqual({ ...before, status: "pending", execution: null });
  });

  it("ne revient pas à l'attente depuis l'attente", () => {
    expect(() => stored().backToPending()).toThrow(ProposalExecutingError);
  });
});

describe("AdjustmentProposal — refuser, retirer", () => {
  it("refuse avec une note, par un autre que l'auteur", () => {
    const proposal = stored();

    proposal.reject(OTHER, "  le client est venu  ", AT);

    expect(proposal.toSnapshot()).toMatchObject({
      status: "rejected",
      decision: { byStaffId: OTHER, at: AT, note: "le client est venu" },
    });
  });

  it("refuse un refus sans note, ou trop long, et l'auteur qui refuse", () => {
    expect(() => stored().reject(OTHER, "  ", AT)).toThrow(ProposalNoteInvalidError);
    expect(() => stored().reject(OTHER, "x".repeat(501), AT)).toThrow(ProposalNoteInvalidError);
    expect(() => stored().reject(AUTHOR, "non", AT)).toThrow(ProposalRejectedByAuthorError);
  });

  it("retire par l'auteur seul", () => {
    expect(() => stored().withdraw(OTHER, AT)).toThrow(ProposalWithdrawalRefusedError);
    const proposal = stored();
    proposal.withdraw(AUTHOR, AT);
    expect(proposal.toSnapshot()).toMatchObject({
      status: "withdrawn",
      decision: { byStaffId: AUTHOR, at: AT },
    });
  });

  it("ni refus ni retrait pendant une validation (§ 30 B1)", () => {
    const executing = () => stored((p) => p.startExecution(OTHER, "refused", AT));

    expect(() => executing().reject("fiche-tierce", "non", LATER)).toThrow(ProposalExecutingError);
    expect(() => executing().withdraw(AUTHOR, LATER)).toThrow(ProposalExecutingError);
  });
});
