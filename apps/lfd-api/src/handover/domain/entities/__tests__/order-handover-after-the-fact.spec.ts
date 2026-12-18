import type { HandoverSubject } from "../../../channels/commerce/handover-subject.reader.js";
import {
  AfterTheFactDeclarationError,
  HandoverRefusedError,
} from "../../errors/handover-errors.js";
import { OrderHandover, type HandoverStanding } from "../order-handover.js";

/**
 * Le retrait enregistré après coup par la comptabilité : la règle du comptoir,
 * sa propre phrase pour le manque, et la marque qui ne le laisse jamais passer
 * pour un geste fait à l'heure. Dates absolues comparées entre elles seulement.
 */
const PLACED_AT = new Date("2026-11-20T09:00:00.000Z");
const RECORDED_AT = new Date("2026-11-23T10:00:00.000Z");
const DECLARED = new Date("2026-11-22T15:00:00.000Z");
const FREE: HandoverStanding = { handedOverAt: null, qualityHold: false };
const DECLARATION = { handedOverAt: DECLARED, reason: "Scan raté" } as const;

function subject(overrides: Partial<HandoverSubject> = {}): HandoverSubject {
  return {
    orderId: "ord_1",
    orderNumber: "ORD-ABCD-1234",
    placedByUserId: "usr_1",
    customerLabel: "Les Halles",
    placedAt: PLACED_AT,
    requestedDeliveryDate: null,
    pickupLabel: "Le labo",
    status: "confirmed",
    settled: true,
    awaitingShortfallDecision: false,
    settleAtShopTill: null,
    settledOutside: null,
    fulfillmentMethod: "pickup",
    note: "",
    lines: [{ sku: "VIE-001", productName: "Croissant", quantity: 2, saleUnit: "piece" }],
    ...overrides,
  };
}

function attest(
  over: Partial<HandoverSubject> = {},
  standing = FREE,
  by = "staff-1",
  everOnRound = true,
) {
  return OrderHandover.attestAfterTheFact(
    subject(over),
    standing,
    DECLARATION,
    by,
    RECORDED_AT,
    everOnRound,
  );
}

describe("OrderHandover.attestAfterTheFact", () => {
  it("grave la commande (rang 1), saisie à la main, à l'heure déclarée, avec sa marque", () => {
    const handover = attest();

    expect(handover).toMatchObject({
      orderId: "ord_1",
      rank: 1,
      reference: "ORD-ABCD-1234",
      handedOverAt: DECLARED,
      handedOverBy: "staff-1",
      via: "manual",
    });
    expect(handover.afterTheFact).toMatchObject({
      recordedAt: RECORDED_AT,
      reason: "Scan raté",
      timeKnown: true,
    });
  });

  it("sans heure : datée de l'enregistrement, heure non connue", () => {
    const handover = OrderHandover.attestAfterTheFact(
      subject(),
      FREE,
      { handedOverAt: null, reason: "Livreur sans réseau" },
      "staff-1",
      RECORDED_AT,
      false,
    );

    expect(handover.handedOverAt).toBe(RECORDED_AT);
    expect(handover.afterTheFact?.timeKnown).toBe(false);
  });

  it("refuse une commande déjà retirée, en le nommant", () => {
    expect(() => attest({}, { handedOverAt: DECLARED, qualityHold: false })).toThrow(
      /déjà été retirée/u,
    );
  });

  it("refuse une commande annulée, non réglée ou retenue au contrôle", () => {
    expect(() => attest({ status: "cancelled" })).toThrow(/annulée/u);
    expect(() => attest({ settled: false })).toThrow(/pas réglée/u);
    expect(() => attest({}, { handedOverAt: null, qualityHold: true })).toThrow(/vérification/u);
  });

  it("refuse un manque qui attend sa décision, en disant de décider le départ d'abord", () => {
    const refusal = () => attest({ awaitingShortfallDecision: true });

    expect(refusal).toThrow(HandoverRefusedError);
    expect(refusal).toThrow(/Décidez d'abord le départ incomplet/u);
  });

  it("refuse une livraison qui a été sur une tournée partie : elle se rattrape par son arrêt", () => {
    const refusal = () => attest({ fulfillmentMethod: "delivery" });

    expect(refusal).toThrow(HandoverRefusedError);
    expect(refusal).toThrow(
      "Cette commande est partie en livraison : son retrait se rattrape par l'arrêt de sa tournée, onglet Arrêts ouverts (« Constater l'arrêt »). Le jour de réception doit être celui de la tournée.",
    );
  });

  it("une livraison qu'aucune tournée partie n'a emportée s'enregistre au jour déclaré, avec sa marque", () => {
    const handover = attest({ fulfillmentMethod: "delivery" }, FREE, "staff-1", false);

    expect(handover).toMatchObject({ handedOverAt: DECLARED, via: "manual" });
    expect(handover.afterTheFact).toMatchObject({ recordedAt: RECORDED_AT, timeKnown: true });
  });

  it("une livraison sans tournée garde les refus de tout retrait", () => {
    expect(() =>
      attest({ fulfillmentMethod: "delivery", status: "cancelled" }, FREE, "staff-1", false),
    ).toThrow(/annulée/u);
    expect(() =>
      attest(
        { fulfillmentMethod: "delivery", awaitingShortfallDecision: true },
        FREE,
        "staff-1",
        false,
      ),
    ).toThrow(/Décidez d'abord le départ incomplet/u);
  });

  it("une livraison déjà retirée dit d'abord qu'elle l'est", () => {
    expect(() =>
      attest({ fulfillmentMethod: "delivery" }, { handedOverAt: DECLARED, qualityHold: false }),
    ).toThrow(/déjà été retirée/u);
  });

  it("refuse un retrait sans auteur", () => {
    expect(() => attest({}, FREE, "")).toThrow(/sans auteur/u);
  });

  it("dit l'état avant les bornes : une commande déjà retirée ne parle pas de l'heure", () => {
    const refusal = () =>
      OrderHandover.attestAfterTheFact(
        subject(),
        { handedOverAt: DECLARED, qualityHold: false },
        { handedOverAt: new Date(RECORDED_AT.getTime() + 1), reason: "Scan raté" },
        "staff-1",
        RECORDED_AT,
        false,
      );

    expect(refusal).toThrow(HandoverRefusedError);
  });

  it("refuse une heure hors bornes en 400, pas en refus d'état", () => {
    expect(() =>
      OrderHandover.attestAfterTheFact(
        subject(),
        FREE,
        { handedOverAt: new Date(PLACED_AT.getTime() - 1), reason: "Scan raté" },
        "staff-1",
        RECORDED_AT,
        false,
      ),
    ).toThrow(AfterTheFactDeclarationError);
  });
});

describe("OrderHandover.attest", () => {
  it("un retrait au comptoir ne porte aucune marque d'après coup", () => {
    expect(
      OrderHandover.attest(subject(), 1, FREE, RECORDED_AT, "staff-1", "scan").afterTheFact,
    ).toBeNull();
  });
});
