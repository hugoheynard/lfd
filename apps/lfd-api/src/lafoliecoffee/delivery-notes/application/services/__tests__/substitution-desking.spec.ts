import type { SubstitutionReadPricing } from "@lfd/contracts";

import { IntentKeyReusedError } from "../../../../../platform/intent/intent-errors.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import { TechnicalError } from "../../../../../platform/shared/errors/app-error.js";
import { SubstitutionSeenChangedError } from "../../../domain/errors/substitution-errors.js";
import type {
  SubstitutionPreview,
  SubstitutionRequest,
} from "../../../domain/ports/substitution.desk.js";
import { AUTHOR } from "../../__tests__/delivered-correction-doubles.js";
import { substitutionScene } from "../../__tests__/substitution-doubles.js";
import { SUBSTITUTE_ARTICLE_GESTURE } from "../substitution-desking.js";

/**
 * **Le remplacement d'un article** (`le-pointage-et-les-rattrapages.md`,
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

/** Une ligne : deux croissants remplacés par deux pains. */
const LINE = {
  replaced: { sku: "CRO", quantity: 2 },
  replacement: { sku: "PAI-CAMPAGNE", quantity: 2, saleUnit: "piece" as const },
};

const ARTICLES = { lines: [LINE] };

type Possible = Extract<SubstitutionPreview, { kind: "possible" }>;

/** Les cas d'hier : une proposition rangée avant le choix du prix. */
const LEGACY: SubstitutionReadPricing = "legacy_ceiling";

async function possible(
  scene: Awaited<ReturnType<typeof substitutionScene>>,
  pricing: SubstitutionReadPricing = LEGACY,
): Promise<Possible> {
  const preview = await scene.substitution.preview("ord_1", ARTICLES, pricing);
  if (preview.kind !== "possible") {
    throw new TypeError(`aperçu refusé : ${preview.message}`);
  }
  return preview;
}

function requestOf(
  preview: Possible,
  key = "proposal:prop_1",
  singleStored = false,
): SubstitutionRequest {
  return {
    orderId: "ord_1",
    articles: ARTICLES,
    singleStored,
    reasonCode: "substitution_not_declared",
    reason: "Article remplacé non saisi — plus de croissants",
    staffUserId: AUTHOR,
    proposalId: "prop_1",
    pricing: preview.seen.pricing,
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
      () => ({ vatRate: 20, replaced: LINE.replaced }),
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

    const preview = await scene.substitution.preview(
      "ord_1",
      { lines: [{ ...LINE, replaced }] },
      LEGACY,
    );

    expect(preview).toMatchObject({ kind: "refused", code: `delivery_notes.substitution.${kind}` });
  });

  it("🔴 refuse un même remplaçant sur deux lignes avant de le coter : additionnez les quantités", async () => {
    const scene = await substitutionScene();
    const half = { ...LINE, replaced: { sku: "CRO", quantity: 1 } };

    const preview = await scene.substitution.preview(
      "ord_1",
      { lines: [half, { ...half, replaced: { sku: "CRO", quantity: 1 } }] },
      "as_ordered",
    );

    expect(preview).toMatchObject({
      kind: "refused",
      code: "delivery_notes.substitution.replacement_twice",
    });
    expect(scene.steps).not.toContain("quote");
  });

  it("refuse un même article remplacé sur deux lignes", async () => {
    const scene = await substitutionScene();
    const one = { sku: "CRO", quantity: 1 };

    const preview = await scene.substitution.preview(
      "ord_1",
      {
        lines: [
          { ...LINE, replaced: one },
          { replaced: one, replacement: { ...LINE.replacement, sku: "BRI" } },
        ],
      },
      "as_ordered",
    );

    expect(preview).toMatchObject({
      kind: "refused",
      code: "delivery_notes.substitution.replaced_not_on_note",
    });
  });

  it("les refus de la correction s'appliquent : une commande engagée refuse", async () => {
    const scene = await substitutionScene();
    scene.engagements.invoiced.add("ord_1");

    const preview = await scene.substitution.preview("ord_1", ARTICLES, "as_ordered");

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
          pairs: [
            {
              replaced: { sku: "CRO", quantity: 2, saleUnit: "piece" },
              replacement: { sku: "PAI-CAMPAGNE", quantity: 2, saleUnit: "piece" },
            },
          ],
          correctionId: correction?.id,
          ceilingCents: 200,
          pricing: "legacy_ceiling",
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

describe("SubstitutionDesk — le prix choisi", () => {
  it("🔴 au prix d'origine : les pains sont ramenés à la base HT que le bon perd (2,00 €), le port ne bouge pas", async () => {
    const scene = await substitutionScene();

    const preview = await possible(scene, "as_ordered");

    expect(preview.seen.pricing).toBe("as_ordered");
    expect(preview.seen.ceilingCents).toBe(200);
    expect(preview.seen.supplement.totalHtCents).toBe(200);
  });

  it("au prix du remplacement : aucun plafond, le client paie plus qu'avant", async () => {
    const scene = await substitutionScene();

    const preview = await possible(scene, "replacement");

    expect(preview.seen.ceilingCents).toBe(0);
    expect(preview.seen.supplement.totalHtCents).toBe(400);
    expect(preview.totalAfterCents).toBeGreaterThan(2_015);
  });

  it("le prix choisi passe au complément, qui le dit dans son fait", async () => {
    const scene = await substitutionScene();
    const preview = await possible(scene, "as_ordered");

    await scene.substitution.close(requestOf(preview));

    expect(scene.placing.placed.map((request) => request.substitution)).toEqual([
      expect.objectContaining({ ceilingCents: 200, pricing: "as_ordered" }),
    ]);
  });

  it("un `seen` vu à un autre prix refuse avant toute écriture", async () => {
    const scene = await substitutionScene();
    const preview = await possible(scene, "as_ordered");
    const request = requestOf(preview);

    await expect(
      scene.substitution.close({ ...request, pricing: "replacement" }),
    ).rejects.toBeInstanceOf(SubstitutionSeenChangedError);
    expect(scene.placing.placed).toEqual([]);
  });

  it("🔴 une proposition d'avant le choix garde le sujet de son intention : la reprise rend le remplacement déjà scellé", async () => {
    const scene = await substitutionScene();
    const preview = await possible(scene);
    const request = requestOf(preview, "proposal:prop_1", true);
    const { correction, supplement, ceilingCents } = request.seen;
    // Le sujet tel que le guichet le scellait avant le choix du prix, à une ligne.
    const intent = {
      actorId: request.intent.actorId,
      key: request.intent.key,
      gesture: SUBSTITUTE_ARTICLE_GESTURE,
      subject: intentSubject(
        request.orderId,
        LINE,
        request.reasonCode,
        request.reason,
        request.staffUserId,
        request.proposalId,
        { correction, supplement, ceilingCents },
      ),
    };
    await scene.ledger.claim(intent, new Date(0));
    await scene.ledger.resolve(intent, {
      supplementOrderId: "ord_scelle",
      supplementOrderNumber: "ORD-150",
    });

    await expect(scene.substitution.close(request)).resolves.toEqual({
      supplementOrderId: "ord_scelle",
      supplementOrderNumber: "ORD-150",
    });
    expect(scene.placing.placed).toEqual([]);
  });

  it("🔴 une proposition rangée à une ligne, au prix choisi, garde l'empreinte `{ replaced, replacement }`", async () => {
    const scene = await substitutionScene();
    const preview = await possible(scene, "as_ordered");
    const request = requestOf(preview, "proposal:prop_1", true);
    // Le sujet tel que le guichet le scellait avant les lignes.
    const intent = {
      actorId: request.intent.actorId,
      key: request.intent.key,
      gesture: SUBSTITUTE_ARTICLE_GESTURE,
      subject: intentSubject(
        request.orderId,
        LINE,
        request.reasonCode,
        request.reason,
        request.staffUserId,
        request.proposalId,
        request.seen,
        request.pricing,
      ),
    };
    await scene.ledger.claim(intent, new Date(0));
    await scene.ledger.resolve(intent, {
      supplementOrderId: "ord_scelle",
      supplementOrderNumber: "ORD-150",
    });

    await expect(scene.substitution.close(request)).resolves.toEqual({
      supplementOrderId: "ord_scelle",
      supplementOrderNumber: "ORD-150",
    });
    expect(scene.placing.placed).toEqual([]);
  });

  it("une proposition à lignes s'empreinte sur ses lignes : le sujet d'une ligne ne la rend pas", async () => {
    const scene = await substitutionScene();
    const preview = await possible(scene, "as_ordered");
    const single = requestOf(preview, "proposal:prop_1", true);
    await scene.substitution.close(single);

    // Même clé, forme à lignes : une autre empreinte, refusée comme une autre demande.
    await expect(
      scene.substitution.close(requestOf(preview, "proposal:prop_1", false)),
    ).rejects.toBeInstanceOf(IntentKeyReusedError);
    expect(scene.placing.placed).toHaveLength(1);
  });
});
