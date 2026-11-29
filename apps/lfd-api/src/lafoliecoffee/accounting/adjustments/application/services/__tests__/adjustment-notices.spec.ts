import { ADJUSTMENT_PROPOSAL_GESTURES, type AdjustmentProposalGesture } from "@lfd/contracts";

import { AccountingAdjustment } from "../../../domain/entities/accounting-adjustment.js";
import { gestureWordsOf, validatedProposalNotice } from "../adjustment-notices.js";

const REASON = { code: "other", text: "", describe: () => "Autre" };

function validated(gesture: AdjustmentProposalGesture, selfApproved = false): AccountingAdjustment {
  return AccountingAdjustment.validated({
    id: "adj_1",
    orderId: "ord_1",
    gesture,
    reason: REASON,
    staffUserId: "staff_author",
    recordedAt: new Date(0),
    intentKey: "intent-1",
    approval: { proposalId: "prop_1", approvedByStaffId: "staff_approver", selfApproved },
  });
}

function noticeOf(gesture: AdjustmentProposalGesture, selfApproved = false) {
  const notice = validatedProposalNotice({
    adjustment: validated(gesture, selfApproved),
    reference: "ORD-0042",
    gesture,
  });
  return { subject: notice.subject, body: notice.bodyBy("Léa") };
}

describe("validatedProposalNotice", () => {
  /**
   * Régression : l'article était collé au libellé du geste, et la cloche
   * écrivait « a proposé l'livré corrigé » et « l'complément constaté après coup ».
   */
  it("élide et accorde l'article de chaque geste : jamais « l'livré », « l'complément »", () => {
    expect(noticeOf("observed_cancellation")).toEqual({
      subject: "Rattrapage : annulation constatée de ORD-0042 validée",
      body: "Léa a proposé l'annulation constatée de ORD-0042, validée par une autre personne. Motif : Autre.",
    });
    expect(noticeOf("delivered_correction")).toEqual({
      subject: "Rattrapage : livré corrigé de ORD-0042 validé",
      body: "Léa a proposé le livré corrigé de ORD-0042, validé par une autre personne. Motif : Autre.",
    });
    expect(noticeOf("supplement")).toEqual({
      subject: "Rattrapage : complément constaté après coup de ORD-0042 validé",
      body: "Léa a proposé le complément constaté après coup de ORD-0042, validé par une autre personne. Motif : Autre.",
    });
    expect(noticeOf("substitution")).toEqual({
      subject: "Rattrapage : article remplacé de ORD-0042 validé",
      body: "Léa a proposé l'article remplacé de ORD-0042, validé par une autre personne. Motif : Autre.",
    });
  });

  it("aucun geste n'écrit un article élidé devant une consonne", () => {
    for (const gesture of ADJUSTMENT_PROPOSAL_GESTURES) {
      expect(noticeOf(gesture).body).not.toMatch(/\bl'[^aeiouhéèêàâîôûAEIOUH]/u);
    }
  });

  it("une validation par son auteur l'accorde aussi", () => {
    expect(noticeOf("delivered_correction", true).body).toContain(
      "le livré corrigé de ORD-0042, validé par son auteur, qui en tient le droit.",
    );
    expect(noticeOf("observed_cancellation", true).body).toContain(
      "validée par son auteur, qui en tient le droit.",
    );
  });

  /** Régression : la cloche d'une proposition neuve disait « Une livré corrigé attend ». */
  it("nomme un geste proposé avec son article indéfini, accordé", () => {
    expect(gestureWordsOf("observed_cancellation").indefinite).toBe("une annulation constatée");
    expect(gestureWordsOf("delivered_correction").indefinite).toBe("un livré corrigé");
    expect(gestureWordsOf("supplement").indefinite).toBe("un complément constaté après coup");
    expect(gestureWordsOf("substitution").indefinite).toBe("un article remplacé");
  });
});
