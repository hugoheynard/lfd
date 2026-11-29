import { DeliveredCorrection } from "../delivered-correction.js";
import { DeliveredCorrectionAlreadyReplacedError } from "../../errors/delivered-correction-errors.js";

/**
 * Le livré corrigé (`plan-pointage-avant-facture.md`, § 34) : une seule
 * correction vit par commande ; la refaire en écrit une neuve qui nomme
 * l'ancienne, marquée remplacée à l'instant de la neuve. Instants comparés
 * entre eux seulement.
 */

const FIRST_AT = new Date(1_000);
const SECOND_AT = new Date(2_000);

function recorded(id: string, at: Date, live: DeliveredCorrection | null = null) {
  return DeliveredCorrection.record(
    {
      id,
      orderId: "ord_1",
      departing: [{ sku: "CRO", quantity: 3 }],
      reasonCode: "shortfall_not_declared",
      reason: "Manque non déclaré au départ",
      recordedByStaffId: "fiche-auteur",
      recordedAt: at,
      proposalId: `prop_${id}`,
    },
    live,
  );
}

describe("DeliveredCorrection", () => {
  it("la première vit, ne remplace rien", () => {
    const first = recorded("cor_1", FIRST_AT);

    expect(first.isLive).toBe(true);
    expect(first.toState()).toMatchObject({ replacesId: null, replacedAt: null });
    expect(first.departing).toEqual([{ sku: "CRO", quantity: 3 }]);
  });

  it("la refaire : la neuve nomme l'ancienne, l'ancienne est remplacée à l'instant de la neuve", () => {
    const first = recorded("cor_1", FIRST_AT);

    const second = recorded("cor_2", SECOND_AT, first);

    expect(second.toState()).toMatchObject({ replacesId: "cor_1", replacedAt: null });
    expect(second.isLive).toBe(true);
    expect(first.isLive).toBe(false);
    expect(first.toState().replacedAt).toEqual(SECOND_AT);
  });

  it("refuse de remplacer une correction déjà remplacée", () => {
    const first = recorded("cor_1", FIRST_AT);
    recorded("cor_2", SECOND_AT, first);

    expect(() => recorded("cor_3", SECOND_AT, first)).toThrow(
      DeliveredCorrectionAlreadyReplacedError,
    );
  });

  it("garde sa propre copie du livré", () => {
    const departing = [{ sku: "CRO", quantity: 3 }];
    const correction = DeliveredCorrection.record(
      {
        id: "cor_1",
        orderId: "ord_1",
        departing,
        reasonCode: "other",
        reason: "Autre — deux écrasés",
        recordedByStaffId: "fiche-auteur",
        recordedAt: FIRST_AT,
        proposalId: "prop_1",
      },
      null,
    );
    departing.push({ sku: "PAC", quantity: 1 });

    expect(correction.departing).toEqual([{ sku: "CRO", quantity: 3 }]);
  });
});
