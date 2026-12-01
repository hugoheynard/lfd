import { addDays, instantToLocal } from "@lfd/contracts";

import { specimenProOrderState } from "../../../../orders/application/document-specimens/specimen-data.js";
import { specimenInvoice } from "../specimen-data.js";

/**
 * La facture d'exemple : émise par le chemin de la facture du mois, sur les
 * bons d'exemple du commerce. Le jour est dérivé de maintenant.
 */
const NOW = new Date();
const TODAY = instantToLocal(NOW).day;

describe("la facture d'exemple", () => {
  it("est émise aujourd'hui, échue à trente jours, et marquée EXEMPLE", () => {
    const state = specimenInvoice(NOW).toState();

    expect(state.issuedOn).toBe(TODAY);
    expect(state.dueOn).toBe(addDays(TODAY, 30));
    expect(state.seller.name).toContain("EXEMPLE");
    expect(state.buyer?.name).toContain("EXEMPLE");
    expect(state.orders.map((order) => order.reference)).toEqual([
      "EXEMPLE-0001",
      "EXEMPLE-0002",
      "EXEMPLE-0003",
      "EXEMPLE-0004",
    ]);
  });

  it("reprend les lignes des quatre bons, deux taux et le port, sans remise de retrait", () => {
    const order = specimenProOrderState(NOW);
    const state = specimenInvoice(NOW).toState();

    expect(state.lines.map((line) => line.amountCents)).toEqual(
      order.lines.map((line) => 4 * line.lineTotalCents),
    );
    expect(new Set(state.lines.map((line) => line.vatRate))).toEqual(new Set([5.5, 20]));
    // Des bons livrés : aucune remise de retrait (V5, 2026-10-22).
    expect(order.discountCents).toBe(0);
    expect(state.vat.allowancesCents).toBe(0);
    expect(state.vat.chargesCents).toBe(4 * order.deliveryFeeCents);
  });

  /** La planche montre la page de correspondance des bons (§ 5) : deux références et un bon sans. */
  it("deux références du client, la première sur deux bons, et un bon sans référence", () => {
    const state = specimenInvoice(NOW).toState();

    expect(state.orders.map((order) => order.externalOrderNumber)).toEqual([
      "EXEMPLE-PO-0778",
      "EXEMPLE-PO-0778",
      "EXEMPLE-PO-0791",
      undefined,
    ]);
    const pretax = state.orders.map((order) => order.pretaxCents ?? Number.NaN);
    expect(pretax.reduce((total, cents) => total + cents, 0)).toBe(state.vat.taxableBaseCents);
  });

  it("au virement, échoit au jour d'émission plus le réglage par défaut, sans report", () => {
    const state = specimenInvoice(NOW, "bank_transfer").toState();

    expect(state.issuedOn).toBe(TODAY);
    expect(state.dueOn).toBe(addDays(TODAY, 15));
  });
});
