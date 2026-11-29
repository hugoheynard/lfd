import {
  ProposalExecutingError,
  ProposalNoteInvalidError,
  ProposalRejectedByAuthorError,
  ProposalWithdrawalRefusedError,
} from "../../../domain/errors/proposal-errors.js";
import {
  APPROVER,
  AUTHOR,
  NOW,
  pendingProposal,
  proposalScene,
} from "../../__tests__/proposal-doubles.js";
import { RejectProposalCommand } from "../reject-proposal.command.js";
import { RejectProposalHandler } from "../reject-proposal.handler.js";
import { WithdrawProposalCommand } from "../withdraw-proposal.command.js";
import { WithdrawProposalHandler } from "../withdraw-proposal.handler.js";

/** Refuser (une note, un autre que l'auteur) et retirer (l'auteur seul), depuis l'attente seulement. */
function harness() {
  const scene = proposalScene();
  const rejecter = new RejectProposalHandler(
    scene.proposals,
    scene.events,
    scene.intents,
    scene.clock,
    scene.uow,
  );
  const withdrawer = new WithdrawProposalHandler(
    scene.proposals,
    scene.events,
    scene.intents,
    scene.clock,
    scene.uow,
  );
  let key = 0;
  const next = () => {
    key += 1;
    return `intent-${String(key)}`;
  };
  return {
    ...scene,
    reject: (by: string, note: string) =>
      rejecter.execute(new RejectProposalCommand("prop_1", by, next(), note)),
    withdraw: (by: string) => withdrawer.execute(new WithdrawProposalCommand("prop_1", by, next())),
  };
}

describe("RejectProposalHandler — refuser", () => {
  it("clôt la proposition avec la note de qui refuse, et le dit au journal", async () => {
    const h = harness();
    await pendingProposal(h.proposals);

    await h.reject(APPROVER, "  le client est venu finalement  ");

    expect(h.proposals.rows.get("prop_1")).toMatchObject({
      status: "rejected",
      decision: { byStaffId: APPROVER, at: NOW, note: "le client est venu finalement" },
    });
    expect(h.events.factTypes()).toEqual(["accounting_adjustment_proposal.rejected"]);
  });

  it("refuse un refus sans note", async () => {
    const h = harness();
    await pendingProposal(h.proposals);

    await expect(h.reject(APPROVER, "   ")).rejects.toThrow(ProposalNoteInvalidError);
    expect(h.proposals.statusOf("prop_1")).toBe("pending");
  });

  it("l'auteur ne refuse pas sa proposition : il la retire", async () => {
    const h = harness();
    await pendingProposal(h.proposals);

    await expect(h.reject(AUTHOR, "erreur")).rejects.toThrow(ProposalRejectedByAuthorError);
  });

  it("ne refuse pas une proposition dont la validation est en cours", async () => {
    const h = harness();
    await pendingProposal(h.proposals);
    const stored = await h.proposals.load("prop_1");
    if (stored === null) {
      throw new RangeError("La proposition semée est introuvable.");
    }
    stored.startExecution(APPROVER, false, NOW);
    await h.proposals.save(stored);

    await expect(h.reject("fiche-tierce", "non")).rejects.toThrow(ProposalExecutingError);
  });
});

describe("WithdrawProposalHandler — retirer", () => {
  it("l'auteur retire sa proposition", async () => {
    const h = harness();
    await pendingProposal(h.proposals);

    await h.withdraw(AUTHOR);

    expect(h.proposals.rows.get("prop_1")).toMatchObject({
      status: "withdrawn",
      decision: { byStaffId: AUTHOR, at: NOW },
    });
    expect(h.events.factTypes()).toEqual(["accounting_adjustment_proposal.withdrawn"]);
  });

  it("un autre que l'auteur ne retire pas", async () => {
    const h = harness();
    await pendingProposal(h.proposals);

    await expect(h.withdraw(APPROVER)).rejects.toThrow(ProposalWithdrawalRefusedError);
    expect(h.proposals.statusOf("prop_1")).toBe("pending");
  });
});
