import { TechnicalError } from "../../../../../platform/shared/errors/app-error.js";
import { SubstitutionSeenChangedError } from "../../../domain/errors/substitution-errors.js";
import type {
  SubstitutionPreview,
  SubstitutionRequest,
} from "../../../domain/ports/substitution.desk.js";
import { AUTHOR } from "../../__tests__/delivered-correction-doubles.js";
import { substitutionScene } from "../../__tests__/substitution-doubles.js";

/**
 * **Le remplacement d'un article** (`plan-pointage-avant-facture.md`, § 35,
 * partie 7) : une seule intention, une seule unité — la correction du bon
 * remis, puis le complément qui la nomme, puis le bon d'origine et son solde.
 *
 * La scène : 10 croissants à 1,00 € HT (5,5 %), 8,00 € de port (20 %), soit
 * 20,15 € TTC ; deux croissants remplacés par deux pains à 2,00 € HT. Le bon
 * corrigé vaut 18,04 € : il baisse de 2,11 €, et les pains (4,22 € TTC) sont
 * ramenés à 2,11 €.
 */

/** Une panne du complément, après la correction : technique, elle reprendrait. */
class SupplementDown extends TechnicalError {
  constructor() {
    super("orders.supplement.down", "panne du complément");
  }
}

const ARTICLES = {
  replaced: { sku: "CRO", quantity: 2 },
  replacement: { sku: "PAI-CAMPAGNE", quantity: 2, saleUnit: "piece" as const },
};

type Possible = Extract<SubstitutionPreview, { kind: "possible" }>;

async function possible(scene: Awaited<ReturnType<typeof substitutionScene>>): Promise<Possible> {
  const preview = await scene.substitution.preview("ord_1", ARTICLES);
  if (preview.kind !== "possible") {
    throw new TypeError(`aperçu refusé : ${preview.message}`);
  }
  return preview;
}

function requestOf(preview: Possible, key = "proposal:prop_1"): SubstitutionRequest {
  return {
    orderId: "ord_1",
    articles: ARTICLES,
    reasonCode: "substitution_not_declared",
    reason: "Article remplacé non saisi — plus de croissants",
    staffUserId: AUTHOR,
    proposalId: "prop_1",
    seen: preview.seen,
    intent: { actorId: key, key },
  };
}

describe("SubstitutionDesk — l'aperçu", () => {
  it("🔴 dit le bon avant et après, le complément ramené à la baisse du bon, et ce que le client paiera", async () => {
    const scene = await substitutionScene();

    const preview = await possible(scene);

    expect(preview.seen.correction).toEqual({
      billableBeforeCents: 2_015,
      billableAfterCents: 1_804,
    });
    expect(preview.seen.ceilingCents).toBe(200);
    expect(preview.seen.supplement.totalCents).toBe(211);
    expect(preview.totalAfterCents).toBe(2_015);
    expect(preview.correctionLines).toEqual([
      expect.objectContaining({ sku: "CRO", quantityBefore: 10, quantityAfter: 8 }),
    ]);
    expect(preview.supplementLines).toEqual([
      expect.objectContaining({ sku: "PAI-CAMPAGNE", quantity: 2 }),
    ]);
    expect(scene.corrections.rows.size).toBe(0);
    expect(scene.placing.placed).toEqual([]);
  });

  it("un remplaçant moins cher : aucune remise de plafond", async () => {
    const scene = await substitutionScene();
    scene.placing.unitCents = 50;

    const preview = await possible(scene);

    expect(preview.seen.ceilingCents).toBe(0);
    expect(preview.totalAfterCents).toBeLessThan(2_015);
  });

  it.each([
    [
      "un remplaçant à un autre taux",
      () => ({ vatRate: 20, replaced: ARTICLES.replaced }),
      "vat_rate_differs",
    ],
    [
      "un article absent du bon",
      () => ({ vatRate: 5.5, replaced: { sku: "PAI", quantity: 1 } }),
      "replaced_not_on_note",
    ],
  ])("refuse %s, avec la phrase du refus", async (_label, setup, kind) => {
    const scene = await substitutionScene();
    const { vatRate, replaced } = setup();
    scene.placing.vatRate = vatRate;

    const preview = await scene.substitution.preview("ord_1", { ...ARTICLES, replaced });

    expect(preview).toMatchObject({ kind: "refused", code: `delivery_notes.substitution.${kind}` });
  });

  it("les refus de la correction s'appliquent : une commande engagée refuse", async () => {
    const scene = await substitutionScene();
    scene.engagements.invoiced.add("ord_1");

    const preview = await scene.substitution.preview("ord_1", ARTICLES);

    expect(preview).toMatchObject({ kind: "refused", code: "delivery_notes.correction.engaged" });
  });
});

describe("SubstitutionDesk — le geste", () => {
  it("🔴 une seule unité : la correction, le complément qui la nomme, puis le bon d'origine et son solde", async () => {
    const scene = await substitutionScene();
    const preview = await possible(scene);
    scene.steps.length = 0;

    const placed = await scene.substitution.close(requestOf(preview));

    expect(placed).toEqual({
      supplementOrderId: "ord_supplement",
      supplementOrderNumber: "ORD-160",
    });
    expect(scene.steps).toEqual(["quote", "begin", "prepare", "place", "end"]);
    const [correction] = [...scene.corrections.rows.values()];
    expect(correction).toMatchObject({
      orderId: "ord_1",
      departing: [{ sku: "CRO", quantity: 8 }],
      reasonCode: "substitution_not_declared",
      proposalId: "prop_1",
      recordedByStaffId: AUTHOR,
    });
    expect(scene.placing.placed).toEqual([
      {
        staffUserId: AUTHOR,
        proposalId: "prop_1",
        reasonCode: "substitution_not_declared",
        reason: "Article remplacé non saisi — plus de croissants",
        substitution: {
          replacedSku: "CRO",
          replacedQuantity: 2,
          replacedSaleUnit: "piece",
          correctionId: correction?.id,
          ceilingCents: 200,
        },
      },
    ]);
    const [note] = await scene.notes.loadForOrders(["ord_1"]);
    expect(note?.toState()).toMatchObject({ contentVersion: 2, status: "handed_over" });
    expect(note?.toState().terms?.totalCents).toBe(1_804);
    expect(scene.events.factTypes()).toEqual(["order.delivered_corrected"]);
  });

  it("🔴 un échec de la moitié complément arrive dans l'unité de la correction : rien n'est scellé, tout est annulé", async () => {
    const scene = await substitutionScene();
    const preview = await possible(scene);
    scene.steps.length = 0;
    scene.placing.failure = new SupplementDown();

    await expect(scene.substitution.close(requestOf(preview))).rejects.toThrow(
      "panne du complément",
    );

    expect(scene.steps).toEqual(["quote", "begin", "prepare", "place", "abort"]);
    expect(scene.events.factTypes()).toEqual([]);
    // Reprise sous la même intention : rien n'avait été scellé.
    scene.placing.failure = null;
    scene.corrections.rows.clear();
    await expect(scene.substitution.close(requestOf(preview))).resolves.toMatchObject({
      supplementOrderId: "ord_supplement",
    });
  });

  it("un `seen` qui n'est plus vrai refuse sous le verrou, avant toute écriture", async () => {
    const scene = await substitutionScene();
    const preview = await possible(scene);
    scene.steps.length = 0;
    const request = requestOf(preview);

    await expect(
      scene.substitution.close({ ...request, seen: { ...request.seen, ceilingCents: 199 } }),
    ).rejects.toBeInstanceOf(SubstitutionSeenChangedError);

    expect(scene.steps).toEqual(["quote", "begin", "prepare", "abort"]);
    expect(scene.corrections.rows.size).toBe(0);
    expect(scene.placing.placed).toEqual([]);
  });

  it("rejoué sous la même intention, il rend le même complément sans rien refaire", async () => {
    const scene = await substitutionScene();
    const preview = await possible(scene);
    const first = await scene.substitution.close(requestOf(preview));

    const again = await scene.substitution.close(requestOf(preview));

    expect(again).toEqual(first);
    expect(scene.placing.placed).toHaveLength(1);
    expect(scene.corrections.rows.size).toBe(1);
  });
});
