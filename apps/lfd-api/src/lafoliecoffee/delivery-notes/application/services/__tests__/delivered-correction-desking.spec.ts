import { OrderNotFoundError } from "../../../../orders/domain/errors/order-errors.js";
import { settlementRegimeOf } from "../../../../orders/domain/services/settlement-regime.js";
import { DeliveryNote } from "../../../domain/entities/delivery-note.js";
import {
  DeliveredCorrectionRefusedError,
  DeliveredCorrectionSeenChangedError,
  DeliveredInputInvalidError,
} from "../../../domain/errors/delivered-correction-errors.js";
import type { DeliveredCorrectionRequest } from "../../../domain/ports/delivered-correction.desk.js";
import {
  AUTHOR,
  HANDED_OVER_AT,
  NOW,
  RECEIVED_ON,
  correctionScene,
  remittedOrder,
} from "../../__tests__/delivered-correction-doubles.js";

/**
 * Le guichet du livré corrigé (`le-pointage-et-les-rattrapages.md` révisé
 * par le § 34) : chaque refus avec sa phrase, `seen` comparé sous verrou, et,
 * quand tout tient, la correction, le bon v+1, ses parts, le solde et le fait
 * dans une seule unité.
 */

const SIX = [{ sku: "CRO", quantity: 6 }];
const SEEN = { billableBeforeCents: 2_015, billableAfterCents: 1_593 };

function request(overrides: Partial<DeliveredCorrectionRequest> = {}): DeliveredCorrectionRequest {
  return {
    orderId: "ord_1",
    departing: SIX,
    reasonCode: "shortfall_not_declared",
    reason: "Manque non déclaré au départ",
    staffUserId: AUTHOR,
    proposalId: "prop_1",
    seen: SEEN,
    intent: { actorId: "proposal:prop_1", key: "proposal:prop_1" },
    ...overrides,
  };
}

describe("DeliveredCorrectionDesk — l'aperçu", () => {
  it("rend les deux totaux et le bon ligne à ligne, sans rien écrire", async () => {
    const scene = await correctionScene();

    const preview = await scene.desk.preview("ord_1", SIX);

    expect(preview).toEqual({
      kind: "correctable",
      noteNumber: "BL-7-1",
      seen: SEEN,
      // Au compte : la correction porte de l'argent, aucune valeur offerte n'est dite.
      withoutMoney: null,
      lines: [
        {
          sku: "CRO",
          productName: "Croissant",
          saleUnit: "piece",
          quantityBefore: 10,
          quantityAfter: 6,
          lineTotalBeforeCents: 1_000,
          lineTotalAfterCents: 600,
        },
      ],
    });
    expect(scene.corrections.rows.size).toBe(0);
    expect(scene.notes.forOrder("ord_1")[0]?.contentVersion).toBe(1);
  });

  it("une commande inconnue est introuvable", async () => {
    const scene = await correctionScene();

    await expect(scene.desk.preview("ord_x", SIX)).rejects.toThrow(OrderNotFoundError);
  });

  it("une saisie qui oublie un article est refusée avant tout calcul (400)", async () => {
    const scene = await correctionScene();

    await expect(scene.desk.preview("ord_1", [{ sku: "PAC", quantity: 1 }])).rejects.toThrow(
      DeliveredInputInvalidError,
    );
  });

  it.each([
    ["pas remise", { status: "ready" as const }, "not_handed_over"],
    ["un reliquat", { status: "partially_handed_over" as const }, "remainder"],
    [
      "un jour de réception qui n'est pas celui du bon",
      { receivedOn: "2030-01-11" },
      "received_on_mismatch",
    ],
  ])("refuse une commande %s, en disant le cas", async (_label, overrides, kind) => {
    const scene = await correctionScene(remittedOrder(overrides));

    const preview = await scene.desk.preview("ord_1", SIX);

    expect(preview).toMatchObject({ kind: "refused", code: `delivery_notes.correction.${kind}` });
  });

  it("refuse une commande sans bon remis : le rapprochement d'abord", async () => {
    const scene = await correctionScene();
    scene.notes.rows.clear();

    expect(await scene.desk.preview("ord_1", SIX)).toMatchObject({
      kind: "refused",
      code: "delivery_notes.correction.no_handed_over_note",
    });
  });

  it("refuse un envoi de rang supérieur à 1", async () => {
    const scene = await correctionScene();
    const order = remittedOrder();
    const second = DeliveryNote.planFromOrder("dn_2", order, new Date(1_000));
    await scene.notes.save(
      DeliveryNote.rehydrate({ ...second.toState(), rank: 2, number: "BL-7-2" }),
    );

    expect(await scene.desk.preview("ord_1", SIX)).toMatchObject({
      kind: "refused",
      code: "delivery_notes.correction.remainder",
    });
  });

  it.each([
    ["payée par carte", { settlementRegime: "paid" as const }, "regime_refused"],
    ["en attente de la carte", { settlementRegime: "due" as const }, "regime_refused"],
    ["à régler en boutique", { settlementRegime: "shop_till" as const }, "regime_refused"],
    [
      "facturée hors de l'application",
      { settlementRegime: "billed_outside" as const },
      "regime_refused",
    ],
    ["avec une décision de départ", { decided: true }, "departure_decided"],
    ["avec un bon de fidélité", { voucherDiscountCents: 300 }, "voucher"],
    [
      "aux termes trop anciens",
      { frozenTerms: [{ amountCents: 120, hasAdjustment: false }] },
      "terms_too_old",
    ],
  ])("refuse une commande %s", async (_label, subject, kind) => {
    const scene = await correctionScene();
    scene.subjects.subject = { ...scene.subjects.subject, ...subject };

    expect(await scene.desk.preview("ord_1", SIX)).toMatchObject({
      kind: "refused",
      code: `delivery_notes.correction.${kind}`,
    });
  });

  it.each([
    ["voulue au compte, se corrige", "account" as const, "correctable"],
    ["sans règlement voulu, reste « sans montant »", null, "refused"],
  ])("une commande à zéro %s (lot Z2)", async (_label, intended, kind) => {
    const scene = await correctionScene();
    // Le régime tel que le lecteur le déduit : `not_required`, total nul.
    const settlementRegime = settlementRegimeOf("not_required", 0, null, false, intended);
    scene.subjects.subject = { ...scene.subjects.subject, settlementRegime };

    expect(await scene.desk.preview("ord_1", SIX)).toMatchObject({ kind });
  });

  it("refuse une commande dans un devis de période en attente, et nomme le devis", async () => {
    const scene = await correctionScene();
    scene.quotes.byOrder.set("ord_1", { quoteId: "q_1", quoteNumber: "D-20300131-1" });

    const preview = await scene.desk.preview("ord_1", SIX);

    expect(preview).toMatchObject({ kind: "refused", code: "delivery_notes.correction.quoted" });
    expect(preview.kind === "refused" ? preview.message : "").toContain("D-20300131-1");
  });

  it("refuse une commande engagée : l'avoir de l'équipe n'existe pas encore", async () => {
    const scene = await correctionScene();
    scene.engagements.invoiced.add("ord_1");

    const preview = await scene.desk.preview("ord_1", SIX);

    expect(preview).toMatchObject({ kind: "refused", code: "delivery_notes.correction.engaged" });
    expect(preview.kind === "refused" ? preview.message : "").toContain(
      "l'avoir émis par l'équipe n'existe pas encore",
    );
  });

  it("refuse tout à zéro, et un livré qui ne change rien", async () => {
    const scene = await correctionScene();

    expect(await scene.desk.preview("ord_1", [{ sku: "CRO", quantity: 0 }])).toMatchObject({
      kind: "refused",
      code: "delivery_notes.correction.nothing_departed",
    });
    expect(await scene.desk.preview("ord_1", [{ sku: "CRO", quantity: 10 }])).toMatchObject({
      kind: "refused",
      code: "delivery_notes.correction.unchanged",
    });
  });
});

describe("DeliveredCorrectionDesk — le geste", () => {
  it("écrit la correction, réécrit le bon remis, corrige le solde et le dit au journal", async () => {
    const scene = await correctionScene();

    await scene.desk.close(request());

    expect([...scene.corrections.rows.values()]).toEqual([
      {
        id: "cor_000001",
        orderId: "ord_1",
        departing: SIX,
        gestures: [],
        reasonCode: "shortfall_not_declared",
        reason: "Manque non déclaré au départ",
        recordedByStaffId: AUTHOR,
        recordedAt: NOW,
        proposalId: "prop_1",
        replacesId: null,
        replacedAt: null,
      },
    ]);
    const [note] = scene.notes.forOrder("ord_1");
    expect(note).toMatchObject({
      status: "handed_over",
      handedOverAt: HANDED_OVER_AT,
      receivedOn: RECEIVED_ON,
      contentVersion: 2,
    });
    expect(note?.lines.map((line) => line.quantity)).toEqual([6]);
    expect(scene.billings.rows.get("ord_1")?.billable?.totalCents).toBe(1_593);
    expect(scene.billings.writes).toEqual(["corrected:ord_1"]);
    expect(scene.settlement.aligned).toEqual([{ orderId: "ord_1", amountCents: 1_593 }]);
    expect(scene.progress.locked).toEqual(["ord_1"]);
    expect(scene.events.factTypes()).toEqual(["order.delivered_corrected"]);
    expect(scene.events.traced[0]?.journalFact()).toMatchObject({
      subjectType: "order",
      subjectId: "ord_1",
      payload: {
        subjectLabel: "ORD-7",
        proposalId: "prop_1",
        noteNumber: "BL-7-1",
        contentVersion: 2,
        departing: SIX,
        billableBeforeCents: 2_015,
        billableAfterCents: 1_593,
        reasonCode: "shortfall_not_declared",
        replaced: false,
      },
    });
  });

  it("refuse un `seen` qui n'est plus celui du bon, sans rien écrire", async () => {
    const scene = await correctionScene();

    await expect(
      scene.desk.close(request({ seen: { ...SEEN, billableAfterCents: 1_600 } })),
    ).rejects.toThrow(DeliveredCorrectionSeenChangedError);

    expect(scene.corrections.rows.size).toBe(0);
    expect(scene.notes.forOrder("ord_1")[0]?.contentVersion).toBe(1);
    expect(scene.billings.writes).toEqual([]);
    expect(scene.events.traced).toEqual([]);
  });

  it("refuse une commande devenue engagée sous verrou, sans rien écrire", async () => {
    const scene = await correctionScene();
    scene.engagements.invoiced.add("ord_1");

    await expect(scene.desk.close(request())).rejects.toThrow(DeliveredCorrectionRefusedError);

    expect(scene.corrections.rows.size).toBe(0);
    expect(scene.notes.forOrder("ord_1")[0]?.contentVersion).toBe(1);
  });

  it("une fois par intention : rejouée, elle ne refait rien", async () => {
    const scene = await correctionScene();
    await scene.desk.close(request());

    await scene.desk.close(request());

    expect(scene.corrections.rows.size).toBe(1);
    expect(scene.notes.forOrder("ord_1")[0]?.contentVersion).toBe(2);
    expect(scene.events.traced).toHaveLength(1);
  });

  it("la refaire avant la facture : la neuve remplace l'ancienne, le solde suit la seconde", async () => {
    const scene = await correctionScene();
    await scene.desk.close(request());
    const eight = [{ sku: "CRO", quantity: 8 }];
    const preview = await scene.desk.preview("ord_1", eight);
    const seen = preview.kind === "correctable" ? preview.seen : SEEN;

    await scene.desk.close(
      request({
        departing: eight,
        proposalId: "prop_2",
        seen,
        intent: { actorId: "proposal:prop_2", key: "proposal:prop_2" },
      }),
    );

    const rows = [...scene.corrections.rows.values()];
    expect(rows.map((row) => [row.id, row.replacesId, row.replacedAt])).toEqual([
      ["cor_000001", null, NOW],
      ["cor_000002", "cor_000001", null],
    ]);
    expect(seen).toEqual({ billableBeforeCents: 1_593, billableAfterCents: 1_804 });
    expect(scene.billings.rows.get("ord_1")?.billable?.totalCents).toBe(1_804);
    expect(scene.notes.forOrder("ord_1")[0]?.contentVersion).toBe(3);
    expect(scene.events.traced[1]?.journalFact().payload).toMatchObject({ replaced: true });
  });
});
