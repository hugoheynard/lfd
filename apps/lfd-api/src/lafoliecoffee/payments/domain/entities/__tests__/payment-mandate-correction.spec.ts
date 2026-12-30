import { PaymentMandate, type MandateSnapshot } from "../payment-mandate.js";
import {
  MandateAcceptanceInFutureError,
  MandateNotCorrectableError,
} from "../../errors/mandate-errors.js";
import { MandateProofRevisionStaleError } from "../../errors/mandate-proof-errors.js";
import { proofRevisionOf } from "../../services/proof-revision.js";

// Les dates ne sont comparées qu'entre elles.
const NOW = new Date("2026-12-30T10:00:00.000Z");
const WRONG_DAY = new Date("2026-11-25T23:00:00.000Z");
const RIGHT_DAY = new Date("2026-12-14T23:00:00.000Z");
const NEW_PROOF = { storageKey: "cle/bonne", fileName: "bon.pdf" };

function mandate(over: Partial<MandateSnapshot> = {}): PaymentMandate {
  return PaymentMandate.reconstitute({
    id: "mdt_1",
    companyId: "cmp_1",
    reference: "RUM-1",
    last4: "",
    bankCode: "",
    country: "",
    status: "active",
    acceptedAt: WRONG_DAY,
    revokedAt: null,
    proofStorageKey: "cle/mauvaise",
    proofFileName: "mauvais.jpeg",
    creditorId: "ent_1",
    scheme: "B2B",
    paymentType: "recurrent",
    bankAccountId: "rib_1",
    debtor: null,
    ...over,
  });
}

const SEEN = proofRevisionOf("cle/mauvaise");

describe("PaymentMandate.correctProof — le mauvais papier d'un mandat actif", () => {
  it("🔴 change la pièce et la date, et RIEN d'autre : ni la RUM, ni l'état", () => {
    const corrected = mandate();
    const before = corrected.toSnapshot();

    const replaced = corrected.correctProof(
      { proof: NEW_PROOF, signedAt: RIGHT_DAY, proofRevision: SEEN },
      NOW,
    );

    expect(corrected.toSnapshot()).toEqual({
      ...before,
      proofStorageKey: "cle/bonne",
      proofFileName: "bon.pdf",
      acceptedAt: RIGHT_DAY,
    });
    expect(replaced).toEqual({
      proof: { storageKey: "cle/mauvaise", fileName: "mauvais.jpeg" },
      signedAt: WRONG_DAY,
    });
  });

  it("le même jour garde le même instant : un lot en cours ne voit aucun changement", () => {
    const signed = new Date("2026-11-26T09:30:00.000Z");
    const corrected = mandate({ acceptedAt: signed });
    corrected.correctProof({ proof: NEW_PROOF, signedAt: WRONG_DAY, proofRevision: SEEN }, NOW);
    expect(corrected.acceptedAt).toBe(signed);
  });

  it("refuse si la pièce n'est plus celle qu'on a vue", () => {
    expect(() =>
      mandate().correctProof(
        { proof: NEW_PROOF, signedAt: RIGHT_DAY, proofRevision: "autre" },
        NOW,
      ),
    ).toThrow(MandateProofRevisionStaleError);
  });

  it("refuse une date à venir", () => {
    const tomorrow = new Date(NOW.getTime() + 86_400_000);
    expect(() =>
      mandate().correctProof({ proof: NEW_PROOF, signedAt: tomorrow, proofRevision: SEEN }, NOW),
    ).toThrow(MandateAcceptanceInFutureError);
  });

  it.each(["draft", "pending", "failed", "revoked"] as const)(
    "refuse un mandat « %s »",
    (status) => {
      const other = mandate({ status, acceptedAt: status === "draft" ? null : WRONG_DAY });
      expect(() =>
        other.correctProof({ proof: NEW_PROOF, signedAt: RIGHT_DAY, proofRevision: SEEN }, NOW),
      ).toThrow(MandateNotCorrectableError);
    },
  );
});
