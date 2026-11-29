import { cancellationSubject } from "../../commands/__tests__/cancellation-doubles.js";
import { OPEN_SHEET, PACKED_AT, READY, scene } from "./observed-closing-scene.js";

/**
 * L'aperçu de l'annulation constatée : l'issue, `seen` compris, et — hors de
 * `seen` — l'étape des ateliers et le sort de la marchandise, sans rien écrire.
 */

describe("ObservedOrderClosing.preview — l'aperçu, sans rien écrire", () => {
  it("l'issue, `seen` compris, par la fonction que le geste compare", async () => {
    const { closing, trace, rows } = scene();

    await expect(closing.preview("ord_1", "customer_absent", null)).resolves.toEqual({
      kind: "closable",
      outcome: {
        seen: { regime: "due", totalCents: 2_110, capturedCents: 0 },
        refundCents: 0,
        closesCollection: false,
        carriesVoucher: false,
      },
      workshop: { workshopStage: "not_produced", packedAt: null },
      goods: "returned_to_stock",
    });
    expect(trace).not.toContain("stripe:ord_1");
    expect(rows.records).toEqual([]);
  });

  it.each([
    ["jamais inscrite", {}, OPEN_SHEET, { workshopStage: "not_produced", packedAt: null }],
    [
      "inscrite, feuille ouverte",
      { ord_1: "2026-10-13" },
      OPEN_SHEET,
      { workshopStage: "produced", packedAt: null },
    ],
    [
      "inscrite, feuille fermée",
      { ord_1: "2026-10-13" },
      { ...OPEN_SHEET, packedAt: PACKED_AT },
      { workshopStage: "packed", packedAt: PACKED_AT },
    ],
  ] as const)(
    "%s → l'étape des ateliers le dit",
    async (_, inscribed, packingPreview, workshop) => {
      const { closing } = scene({ inscribed, packingPreview });

      await expect(closing.preview("ord_1", "not_delivered_by_us", null)).resolves.toMatchObject({
        kind: "closable",
        workshop,
      });
    },
  );

  it.each(["returned_to_stock", "set_aside"] as const)(
    "le sort de la marchandise, dit par le colisage : %s",
    async (goods) => {
      const { closing } = scene({
        inscribed: { ord_1: "2026-10-13" },
        packingPreview: { ...OPEN_SHEET, goods },
      });

      await expect(closing.preview("ord_1", "customer_absent", null)).resolves.toMatchObject({
        goods,
      });
    },
  );

  it("`workshop` et `goods` n'entrent pas dans `seen`", async () => {
    const { closing } = scene({
      inscribed: { ord_1: "2026-10-13" },
      packingPreview: { verdict: "closable", packedAt: PACKED_AT, goods: "set_aside" },
    });

    const preview = await closing.preview("ord_1", "customer_absent", null);

    expect(preview.kind === "closable" ? Object.keys(preview.outcome.seen) : []).toEqual([
      "regime",
      "totalCents",
      "capturedCents",
    ]);
  });

  it("une commande de vitrine n'a rien au colisage : jamais inscrite, rien de mis de côté", async () => {
    const { closing, packingPreview } = scene({ subject: { ...READY, supply: "shelf" } });

    await expect(closing.preview("ord_1", "customer_absent", null)).resolves.toMatchObject({
      workshop: { workshopStage: "not_produced" },
      goods: "returned_to_stock",
    });
    expect(packingPreview.asked).toEqual([]);
  });

  it("le colisage est interrogé pour une commande inscrite, et son refus est dit", async () => {
    const { closing, packingPreview } = scene({
      inscribed: { ord_1: "2026-10-13" },
      packingPreview: { ...OPEN_SHEET, verdict: "counted_sheet" },
    });

    const preview = await closing.preview("ord_1", "not_delivered_by_us", null);

    expect(packingPreview.asked).toEqual(["2026-10-13:ord_1"]);
    expect(preview).toMatchObject({
      kind: "refused",
      code: "orders.observed_cancel.counted_sheet",
    });
  });

  it("le refus de la règle est dit, comme le geste le dirait", async () => {
    const { closing } = scene({ subject: cancellationSubject({ status: "fulfilled" }) });

    await expect(closing.preview("ord_1", "customer_absent", null)).resolves.toMatchObject({
      kind: "refused",
      code: "orders.cancel.fulfilled",
    });
  });
});
