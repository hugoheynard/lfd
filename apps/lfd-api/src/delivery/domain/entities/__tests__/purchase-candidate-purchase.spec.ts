import {
  PurchaseCandidateAlreadyPurchasedError,
  PurchaseCandidateArchivedNotPurchasableError,
} from "../../errors/delivery-purchase-errors.js";
import type { DeliveryAuthor } from "../departure-choice.js";
import { PurchaseBinCandidate } from "../purchase-bin-candidate.js";
import { PurchaseVehicleCandidate } from "../purchase-vehicle-candidate.js";

/** L'achat d'un candidat (`plan-bibliotheque-d-achat.md`, B-D2, lot B6). */

const AT = new Date(0);
const LATER = new Date(60_000);
const ANNE: DeliveryAuthor = { staffUserId: "staff_1", name: "Anne B", role: "admin" };
const BRUNO: DeliveryAuthor = { staffUserId: "staff_2", name: "Bruno C", role: "comptoir" };

function vehicleCandidate(): PurchaseVehicleCandidate {
  return PurchaseVehicleCandidate.declare({
    name: "Kangoo L2",
    cargo: { lengthCm: 220, widthCm: 150, heightCm: 125 },
    priceCentsExclVat: 2_500_000,
    id: "pvc_1",
    at: AT,
    author: ANNE,
  });
}

function binCandidate(): PurchaseBinCandidate {
  return PurchaseBinCandidate.declare({
    name: "Caisse Dupont 50",
    outer: { lengthMm: 600, widthMm: 400, heightMm: 300 },
    inner: { lengthMm: 560, widthMm: 360, heightMm: 270 },
    isotherm: true,
    maxStack: 5,
    id: "pbc_1",
    at: AT,
    author: ANNE,
  });
}

describe("PurchaseVehicleCandidate.markPurchased", () => {
  it("se marque acheté, reste dans la bibliothèque, sa fiche intacte", () => {
    const candidate = vehicleCandidate();
    const before = candidate.specification;

    candidate.markPurchased(LATER, BRUNO, "veh_1");

    expect(candidate.purchase).toEqual({ at: LATER, realId: "veh_1" });
    expect(candidate.inLibrary).toBe(true);
    expect(candidate.specification).toEqual(before);
    expect(candidate.toState()).toMatchObject({ updatedAt: LATER, updatedBy: BRUNO });
  });

  it("n'est pas acheté à sa déclaration", () => {
    expect(vehicleCandidate().purchase).toBeNull();
  });

  it("refuse un second achat, sans réécrire le premier", () => {
    const candidate = vehicleCandidate();
    candidate.markPurchased(LATER, BRUNO, "veh_1");

    expect(() => candidate.markPurchased(LATER, ANNE, "veh_2")).toThrow(
      PurchaseCandidateAlreadyPurchasedError,
    );
    expect(candidate.purchase).toEqual({ at: LATER, realId: "veh_1" });
  });

  it("refuse un candidat archivé, en disant de le réactiver", () => {
    const candidate = vehicleCandidate();
    candidate.archive(LATER, ANNE);

    expect(() => candidate.markPurchased(LATER, BRUNO, "veh_1")).toThrow(
      /archivé : réactivez-le dans la bibliothèque d'achat avant de l'ajouter à la flotte/,
    );
    expect(candidate.purchase).toBeNull();
  });

  it("garde l'achat à la réhydratation", () => {
    const candidate = vehicleCandidate();
    candidate.markPurchased(LATER, BRUNO, "veh_1");

    const state = candidate.toState();
    expect(PurchaseVehicleCandidate.restore(state).toState()).toEqual(state);
  });
});

describe("PurchaseBinCandidate.markPurchased", () => {
  it("se marque mis en service, reste dans la bibliothèque", () => {
    const candidate = binCandidate();

    candidate.markPurchased(LATER, BRUNO, "bt_1");

    expect(candidate.purchase).toEqual({ at: LATER, realId: "bt_1" });
    expect(candidate.inLibrary).toBe(true);
  });

  it("refuse un second achat", () => {
    const candidate = binCandidate();
    candidate.markPurchased(LATER, BRUNO, "bt_1");

    expect(() => candidate.markPurchased(LATER, BRUNO, "bt_2")).toThrow(
      /a déjà été acheté : retrouvez le type de bac/,
    );
  });

  it("refuse un candidat archivé", () => {
    const candidate = binCandidate();
    candidate.archive(LATER, ANNE);

    expect(() => candidate.markPurchased(LATER, BRUNO, "bt_1")).toThrow(
      PurchaseCandidateArchivedNotPurchasableError,
    );
  });
});
