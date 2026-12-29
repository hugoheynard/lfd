import { NoCanonicalPriceAtError } from "../../../../../pricing/application/pricer.js";
import { DatedPublicPriceUnsupportedError } from "../../../../domain/errors/dated-public-price.error.js";
import { SupplementNothingToBillError } from "../../../../domain/errors/supplement-order-errors.js";
import {
  DeliveredSupplementRefusedError,
  DeliveredSupplementSeenChangedError,
  SupplementHandoverNotWrittenError,
} from "../../../domain/errors/delivered-supplement-errors.js";
import type {
  DeliveredSupplementPreview,
  DeliveredSupplementRequest,
} from "../../../domain/ports/delivered-supplement.desk.js";
import {
  HANDED_OVER_AT,
  ORIGIN_LINE,
  originRecord,
  PLACED_AT,
  priorSupplementLink,
  RECEIVED_ON,
  supplementDesk,
  TODAY_PRICING,
} from "../../__tests__/supplement-doubles.js";

/**
 * **Le guichet du complément constaté après coup** (`le-pointage-et-les-rattrapages.md` révisé par le § 36) : chaque refus, avec sa phrase ; `seen` comparé
 * hors verrou puis sous verrou ; la lecture datée à l'instant de la
 * passation de l'origine ; l'ordre des écritures ; aucun fait de passation
 * ni de remise ; le rejeu scellé.
 */

const LINES = [{ sku: "CRO", quantity: 2 }] as const;

async function possible(harness: ReturnType<typeof supplementDesk>) {
  const preview = await harness.desk.preview("ord_origin", LINES);
  if (preview.kind !== "possible") {
    throw new Error(`aperçu refusé : ${preview.message}`);
  }
  return preview;
}

function requestOf(
  preview: Extract<DeliveredSupplementPreview, { kind: "possible" }>,
): DeliveredSupplementRequest {
  return {
    originOrderId: "ord_origin",
    lines: LINES,
    reasonCode: "surplus_not_declared",
    reason: "Article en plus non saisi",
    staffUserId: "staff_constat",
    proposalId: "prop_1",
    seen: preview.seen,
    intent: { actorId: "proposal:prop_1", key: "proposal:prop_1" },
  };
}

describe("DeliveredSupplementDesk — l'aperçu", () => {
  it("🔴 tarife à l'instant de la passation de l'origine, au palier de la quantité totale", async () => {
    const harness = supplementDesk();

    const preview = await possible(harness);

    expect(harness.pricer.asks).toHaveLength(1);
    expect(harness.pricer.asks[0]?.origin.placedAt).toBe(PLACED_AT);
    expect(harness.pricer.asks[0]?.serviceDay).toBe(RECEIVED_ON);
    expect(harness.pricer.asks[0]?.tierQuantities).toEqual(new Map([["CRO", 12]]));
    expect(preview).toMatchObject({
      originOrderNumber: "ORD-142",
      receivedOn: RECEIVED_ON,
      pricedAsOf: PLACED_AT,
      discountCents: 0,
    });
    // 2 × 1,70 € HT, à 5,5 % : sans port.
    expect(preview.seen).toEqual({
      totalHtCents: 340,
      totalCents: 359,
      unitPrices: [{ sku: "CRO", unitPriceMillicents: 170_000 }],
    });
    expect(harness.steps.seen).toEqual(["origin"]);
  });

  it("🔴 un second complément du même article compte le premier dans son palier", async () => {
    const harness = supplementDesk();
    // Régression : le palier ne lisait que le bon de l'origine et la demande ;
    // deux compléments successifs restaient sous un palier que leur somme atteignait.
    harness.priorLinks.push(priorSupplementLink("ord_sup_1"));
    harness.notes.handedOver.set("ord_sup_1", [{ sku: "CRO", quantity: 5, saleUnit: "piece" }]);

    await possible(harness);

    expect(harness.pricer.asks[0]?.tierQuantities).toEqual(new Map([["CRO", 17]]));
  });

  it("un remplacement compte aussi ; une autre unité et un autre article, non", async () => {
    const harness = supplementDesk();
    harness.priorLinks.push(
      priorSupplementLink("ord_sup_1", "substitution"),
      priorSupplementLink("ord_sup_2"),
    );
    harness.notes.handedOver.set("ord_sup_1", [
      { sku: "CRO", quantity: 3, saleUnit: "piece" },
      { sku: "PAI", quantity: 4, saleUnit: "piece" },
    ]);
    harness.notes.handedOver.set("ord_sup_2", [{ sku: "CRO", quantity: 500, saleUnit: "weight" }]);

    await possible(harness);

    expect(harness.pricer.asks[0]?.tierQuantities).toEqual(new Map([["CRO", 15]]));
  });

  const REFUSALS: readonly (readonly [string, Parameters<typeof originRecord>[0], string])[] = [
    ["is_supplement", { supply: "after_the_fact" }, "complétez la commande d'origine"],
    ["remainder", { status: "partially_handed_over" }, "voyez avec la comptabilité"],
    [
      "not_handed_over",
      { status: "ready", handedOverAt: null, receivedOn: null },
      "enregistrez d'abord son retrait",
    ],
    [
      "regime_refused",
      { regime: "paid" },
      "seule une commande au compte, offerte ou interne reçoit un complément",
    ],
    ["regime_refused", { regime: "shop_till" }, "à régler à la caisse de la boutique"],
    ["regime_refused", { regime: "billed_outside" }, "facturée hors de l'application"],
    ["no_payer", { billedCompanyId: null }, "voyez avec la comptabilité"],
    ["no_sales_terms", { salesTerms: null }, "voyez avec la comptabilité"],
    ["unsettled", { billableSettled: false, settledOn: null }, "lancez la réconciliation des bons"],
    ["settled_elsewhere", { settledOn: "2026-11-21" }, "voyez avec la comptabilité"],
  ];

  it.each(REFUSALS)("refuse « %s », avec sa sortie", async (kind, over, exit) => {
    const harness = supplementDesk();
    harness.origins.answers.push(originRecord(over));

    const preview = await harness.desk.preview("ord_origin", LINES);

    expect(preview).toMatchObject({ kind: "refused", code: `orders.supplement.${kind}` });
    expect(preview.kind === "refused" ? preview.message : "").toContain(exit);
    expect(harness.pricer.asks).toEqual([]);
  });

  it("🔴 sans tarif au jour de l'origine, le prix d'aujourd'hui — et l'aperçu comme le fait le disent", async () => {
    const harness = supplementDesk();
    harness.pricer.fallBackToToday = true;

    const preview = await possible(harness);
    expect(preview.pricedAsOf).toBe(TODAY_PRICING);

    await harness.desk.close(requestOf(preview));
    expect(JSON.stringify(harness.events.published)).toContain(TODAY_PRICING.toISOString());
    expect(JSON.stringify(harness.events.published)).not.toContain(PLACED_AT.toISOString());
  });

  it("refuse une origine partie en plusieurs envois, ou sans bon remis", async () => {
    const harness = supplementDesk();
    harness.notes.answer = { beyondFirst: true, firstHandedOver: null };
    expect(await harness.desk.preview("ord_origin", LINES)).toMatchObject({
      code: "orders.supplement.remainder",
    });
    harness.notes.answer = { beyondFirst: false, firstHandedOver: null };
    expect(await harness.desk.preview("ord_origin", LINES)).toMatchObject({
      code: "orders.supplement.no_handed_over_note",
    });
  });

  it("🔴 refuse un devis de période en attente, en le nommant", async () => {
    const harness = supplementDesk();
    harness.quotes.current = { quoteId: "q_1", quoteNumber: "D-20261130-1" };

    const preview = await harness.desk.preview("ord_origin", LINES);

    expect(preview).toMatchObject({ kind: "refused", code: "orders.supplement.quoted" });
    expect(preview.kind === "refused" ? preview.message : "").toContain("D-20261130-1");
  });

  it("🔴 refuse une origine engagée : l'avoir de l'équipe est nommé comme la sortie", async () => {
    const harness = supplementDesk();
    harness.engagements.engaged = true;

    const preview = await harness.desk.preview("ord_origin", LINES);

    expect(preview).toMatchObject({ kind: "refused", code: "orders.supplement.engaged" });
    expect(preview.kind === "refused" ? preview.message : "").toContain(
      "l'avoir de l'équipe n'existe pas encore : voyez avec la comptabilité",
    );
  });

  it("traduit les refus de la porte datée par la phrase du geste", async () => {
    const harness = supplementDesk();
    harness.pricer.failure = new DeliveredSupplementRefusedError("ORD-142", {
      kind: "public_price",
      day: "2026-11-16",
    });
    expect(await harness.desk.preview("ord_origin", LINES)).toMatchObject({
      code: "orders.supplement.public_price",
    });
  });

  it("une erreur du domaine de la porte remonte telle quelle, jamais en refus muet", async () => {
    const harness = supplementDesk();
    harness.pricer.failure = new DatedPublicPriceUnsupportedError(PLACED_AT);

    await expect(harness.desk.preview("ord_origin", LINES)).rejects.toBeInstanceOf(
      DatedPublicPriceUnsupportedError,
    );
    harness.pricer.failure = new NoCanonicalPriceAtError("CRO", PLACED_AT, null);
    await expect(harness.desk.preview("ord_origin", LINES)).rejects.toBeInstanceOf(
      NoCanonicalPriceAtError,
    );
  });

  it("🔴 refuse un taux de TVA changé depuis l'origine", async () => {
    const harness = supplementDesk();
    harness.pricer.lines = [{ ...ORIGIN_LINE, quantity: 2, vatRate: 10 }];

    const preview = await harness.desk.preview("ord_origin", LINES);

    expect(preview).toMatchObject({ kind: "refused", code: "orders.supplement.vat_rate_changed" });
  });

  it("refuse un complément qui ne coûte rien", async () => {
    const harness = supplementDesk();
    harness.pricer.lines = [{ ...ORIGIN_LINE, quantity: 2, unitPriceMillicents: 0 }];

    const preview = await harness.desk.preview("ord_origin", LINES);

    expect(preview).toMatchObject({
      kind: "refused",
      code: new SupplementNothingToBillError().code,
    });
  });
});

describe("DeliveredSupplementDesk — le geste", () => {
  it("🔴 verrouille l'origine, rejuge, puis place, remet, fait naître le bon, lie et journalise", async () => {
    const harness = supplementDesk();
    const preview = await possible(harness);
    harness.steps.seen.length = 0;

    const placed = await harness.desk.close(requestOf(preview));

    expect(placed).toEqual({
      supplementOrderId: "ord_supplement",
      supplementOrderNumber: "ORD-160",
    });
    expect(harness.steps.seen).toEqual([
      "origin",
      "lock:ord_origin",
      "origin",
      "place",
      // Le lien avant le bon : sa version figée dit de quelle commande il est le complément.
      "link",
      "fulfilled",
      "note:ord_supplement",
    ]);
    expect(harness.orders.fulfilled).toEqual([
      {
        reference: "ORD-160",
        at: HANDED_OVER_AT,
        by: "staff_constat",
        via: "manual",
        on: RECEIVED_ON,
      },
    ]);
    expect(harness.orders.placed[0]?.toPersistence()).toMatchObject({
      supply: "after_the_fact",
      placedByStaffId: "staff_constat",
      deliveryOffered: true,
    });
    expect(harness.links.added[0]?.state).toMatchObject({
      orderId: "ord_supplement",
      originOrderId: "ord_origin",
      kind: "supplement",
      proposalId: "prop_1",
      recordedByStaffId: "staff_constat",
    });
    // Le seul fait : ni passation, ni remise annoncées.
    expect(harness.events.factTypes()).toEqual(["order.supplement_recorded"]);
    expect(harness.events.published).toHaveLength(1);
  });

  it("🔴 un `seen` qui n'est plus celui de l'aperçu refuse hors verrou, sans rien écrire", async () => {
    const harness = supplementDesk();
    const preview = await possible(harness);
    harness.steps.seen.length = 0;
    harness.pricer.lines = [{ ...ORIGIN_LINE, quantity: 2, unitPriceMillicents: 180_000 }];

    await expect(harness.desk.close(requestOf(preview))).rejects.toBeInstanceOf(
      DeliveredSupplementSeenChangedError,
    );
    expect(harness.steps.seen).toEqual(["origin"]);
  });

  it("🔴 une origine changée sous le verrou refuse, sans rien écrire", async () => {
    const harness = supplementDesk();
    const preview = await possible(harness);
    harness.steps.seen.length = 0;
    // Hors verrou, l'origine d'avant ; sous verrou, un bon remis corrigé entre-temps.
    harness.origins.answers.push(originRecord(), originRecord({ placedAt: new Date(0) }));

    await expect(harness.desk.close(requestOf(preview))).rejects.toBeInstanceOf(
      DeliveredSupplementSeenChangedError,
    );
    expect(harness.steps.seen).toEqual(["origin", "lock:ord_origin", "origin"]);
  });

  it("🔴 un autre complément écrit pendant l'attente du verrou refuse, sans rien écrire", async () => {
    const harness = supplementDesk();
    const preview = await possible(harness);
    harness.lock.meanwhile = () => {
      harness.priorLinks.push(priorSupplementLink("ord_sup_1"));
      harness.notes.handedOver.set("ord_sup_1", [{ sku: "CRO", quantity: 5, saleUnit: "piece" }]);
    };

    await expect(harness.desk.close(requestOf(preview))).rejects.toBeInstanceOf(
      DeliveredSupplementSeenChangedError,
    );
    expect(harness.orders.placed).toEqual([]);
  });

  it("une origine engagée sous le verrou refuse, sans rien écrire", async () => {
    const harness = supplementDesk();
    const preview = await possible(harness);
    harness.origins.answers.push(originRecord(), originRecord({ billableSettled: false }));

    await expect(harness.desk.close(requestOf(preview))).rejects.toBeInstanceOf(
      DeliveredSupplementRefusedError,
    );
    expect(harness.orders.placed).toEqual([]);
  });

  it("une remise qui n'écrit rien est une incohérence, et lève", async () => {
    const harness = supplementDesk();
    const preview = await possible(harness);
    harness.orders.handed = false;

    await expect(harness.desk.close(requestOf(preview))).rejects.toBeInstanceOf(
      SupplementHandoverNotWrittenError,
    );
  });

  it("🔴 rejoué sous la même intention, il rend le même complément sans le refaire", async () => {
    const harness = supplementDesk();
    const preview = await possible(harness);
    const first = await harness.desk.close(requestOf(preview));

    const again = await harness.desk.close(requestOf(preview));

    expect(again).toEqual(first);
    expect(harness.orders.placed).toHaveLength(1);
    expect(harness.links.added).toHaveLength(1);
  });
});
