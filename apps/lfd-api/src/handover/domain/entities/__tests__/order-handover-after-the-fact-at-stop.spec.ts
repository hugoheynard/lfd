import type { HandoverSubject } from "../../../channels/commerce/handover-subject.reader.js";
import {
  AfterTheFactDeclarationError,
  HandoverRefusedError,
} from "../../errors/handover-errors.js";
import { OrderHandover, type HandoverStanding } from "../order-handover.js";

/**
 * La remise à la porte constatée après coup, depuis l'arrêt resté ouvert d'une
 * tournée partie (`le-pointage-et-les-rattrapages.md`) : la
 * règle de la PORTE — une livraison est admise, le manque à décider ne se
 * relit pas —, et sans heure, l'instant du départ de la tournée. Le comptoir,
 * lui, refuse toujours une livraison. Dates absolues comparées entre elles
 * seulement, jamais à l'horloge.
 */
const PLACED_AT = new Date("2026-11-20T09:00:00.000Z");
const DEPARTED_AT = new Date("2026-11-22T06:30:00.000Z");
const DECLARED = new Date("2026-11-22T09:15:00.000Z");
const RECORDED_AT = new Date("2026-11-24T10:00:00.000Z");
const FREE: HandoverStanding = { handedOverAt: null, qualityHold: false };
const REASON = "Livreur sans réseau";

function delivery(overrides: Partial<HandoverSubject> = {}): HandoverSubject {
  return {
    orderId: "ord_1",
    orderNumber: "ORD-ABCD-1234",
    placedByUserId: "usr_1",
    customerLabel: "Chalet des Tournées",
    placedAt: PLACED_AT,
    requestedDeliveryDate: new Date("2026-11-22T00:00:00.000Z"),
    pickupLabel: null,
    status: "confirmed",
    settled: true,
    awaitingShortfallDecision: false,
    settleAtShopTill: null,
    settledOutside: null,
    fulfillmentMethod: "delivery",
    note: "",
    lines: [{ sku: "VIE-001", productName: "Croissant", quantity: 2, saleUnit: "piece" }],
    ...overrides,
  };
}

function atStop(
  over: Partial<HandoverSubject> = {},
  handedOverAt: Date | null = DECLARED,
  standing: HandoverStanding = FREE,
) {
  return OrderHandover.attestAfterTheFactAtStop(
    delivery(over),
    standing,
    { handedOverAt, reason: REASON },
    "staff-compta",
    RECORDED_AT,
    DEPARTED_AT,
  );
}

describe("OrderHandover.attestAfterTheFactAtStop — l'origine « arrêt »", () => {
  it("🔴 admet une livraison : la remise est gravée à l'heure déclarée, saisie à la main, avec sa marque", () => {
    const handover = atStop();

    expect(handover).toMatchObject({
      orderId: "ord_1",
      rank: 1,
      reference: "ORD-ABCD-1234",
      handedOverAt: DECLARED,
      handedOverBy: "staff-compta",
      via: "manual",
    });
    expect(handover.afterTheFact).toMatchObject({
      recordedAt: RECORDED_AT,
      reason: REASON,
      timeKnown: true,
    });
  });

  it("🔴 sans heure : datée du DÉPART de la tournée, pas de l'enregistrement — heure non connue", () => {
    const handover = atStop({}, null);

    expect(handover.handedOverAt).toBe(DEPARTED_AT);
    expect(handover.afterTheFact).toMatchObject({ recordedAt: RECORDED_AT, timeKnown: false });
  });

  it("la règle de la porte : un manque qui attend sa décision ne refuse pas", () => {
    expect(atStop({ awaitingShortfallDecision: true }).handedOverAt).toBe(DECLARED);
  });

  it("refuse ce que la porte refuse : annulée, déjà retirée, non réglée, retenue, sans auteur", () => {
    expect(() => atStop({ status: "cancelled" })).toThrow(HandoverRefusedError);
    expect(() => atStop({}, DECLARED, { handedOverAt: DECLARED, qualityHold: false })).toThrow(
      /déjà été retirée/u,
    );
    expect(() => atStop({ settled: false })).toThrow(/pas réglée/u);
    expect(() => atStop({}, DECLARED, { handedOverAt: null, qualityHold: true })).toThrow(
      /vérification/u,
    );
    expect(() =>
      OrderHandover.attestAfterTheFactAtStop(
        delivery(),
        FREE,
        { handedOverAt: DECLARED, reason: REASON },
        "",
        RECORDED_AT,
        DEPARTED_AT,
      ),
    ).toThrow(/sans auteur/u);
  });

  it("refuse une heure antérieure au départ de la tournée, en 400 : la commande était au dépôt", () => {
    const refusal = () => atStop({}, new Date(DEPARTED_AT.getTime() - 1));

    expect(refusal).toThrow(AfterTheFactDeclarationError);
    expect(refusal).toThrow(/antérieure au départ de la tournée/u);
  });

  it("refuse une heure future, et un motif vide", () => {
    expect(() => atStop({}, new Date(RECORDED_AT.getTime() + 1))).toThrow(/dans le futur/u);
    expect(() =>
      OrderHandover.attestAfterTheFactAtStop(
        delivery(),
        FREE,
        { handedOverAt: null, reason: "  " },
        "staff-compta",
        RECORDED_AT,
        DEPARTED_AT,
      ),
    ).toThrow(AfterTheFactDeclarationError);
  });

  it("dit l'état avant les bornes : une commande déjà retirée ne parle pas de l'heure", () => {
    expect(() =>
      atStop({}, new Date(DEPARTED_AT.getTime() - 1), {
        handedOverAt: DECLARED,
        qualityHold: false,
      }),
    ).toThrow(HandoverRefusedError);
  });
});

describe("OrderHandover.attestAfterTheFact — l'origine « comptoir »", () => {
  it("🔴 refuse une livraison qui a été sur une tournée : elle se rattrape par son arrêt", () => {
    expect(() =>
      OrderHandover.attestAfterTheFact(
        delivery(),
        FREE,
        { handedOverAt: DECLARED, reason: REASON },
        "staff-compta",
        RECORDED_AT,
        true,
      ),
    ).toThrow(/se rattrape par l'arrêt de sa tournée/u);
  });
});
