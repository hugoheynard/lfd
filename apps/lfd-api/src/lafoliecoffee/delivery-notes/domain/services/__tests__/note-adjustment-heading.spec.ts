import type { OrderSupplementLinkRecord } from "../../../../orders/supplement/domain/ports/order-supplement-links.reader.js";
import type { OrderCorrectionRecord } from "../../ports/order-corrections.reader.js";
import { noteAdjustmentHeadingOf, noteAdjustmentSentences } from "../note-adjustment-heading.js";

/** Les dates ne sont comparées qu'entre elles : aucune horloge n'est lue. */
const LINK: OrderSupplementLinkRecord = {
  supplementOrderId: "supp",
  supplementOrderNumber: "ORD-101",
  originOrderId: "origin",
  originOrderNumber: "ORD-48",
  originReceivedOn: "2026-11-28",
  gesture: "substitution",
  reason: "Article remplacé non saisi",
  recordedAt: new Date("2026-11-30T10:00:00.000Z"),
  recordedByStaffId: "staff",
  proposalId: "prop_1",
};

const CORRECTION: OrderCorrectionRecord = {
  orderId: "origin",
  reason: "Article remplacé non saisi",
  // 23 h 30 à Paris le 30 : le jour du papier est celui de Paris, pas d'UTC.
  recordedAt: new Date("2026-11-30T22:30:00.000Z"),
  recordedByStaffId: "staff",
  proposalId: "prop_1",
  current: true,
  departing: [{ sku: "VIE-001-1", quantity: 3 }],
};

const ORIGIN_NOTE = { orderId: "origin", rank: 1, status: "handed_over" };

describe("la tête d'un rattrapage sur le bon", () => {
  it("🔴 le bon d'un complément nomme son origine et son jour de réception, sans le motif", () => {
    const heading = noteAdjustmentHeadingOf(
      { orderId: "supp", rank: 1, status: "handed_over" },
      [LINK],
      [],
    );

    expect(heading).toEqual({ supplementOf: { orderNumber: "ORD-48", receivedOn: "2026-11-28" } });
    const sentences = noteAdjustmentSentences(heading ?? undefined);
    expect(sentences).toEqual([
      "Complément de la commande ORD-48 du 28 novembre, livré avec elle, ajouté après coup.",
    ]);
    expect(sentences.join(" ")).not.toContain(LINK.reason);
  });

  it("🔴 le bon d'un complément de geste dit « Geste commercial sur la commande … », sans le motif", () => {
    const heading = noteAdjustmentHeadingOf(
      { orderId: "supp", rank: 1, status: "handed_over" },
      [{ ...LINK, gesture: "gesture", reason: "Croissants abîmés" }],
      [],
    );

    expect(heading).toEqual({
      supplementOf: { orderNumber: "ORD-48", receivedOn: "2026-11-28", gesture: "gesture" },
    });
    const sentences = noteAdjustmentSentences(heading ?? undefined);
    expect(sentences).toEqual(["Geste commercial sur la commande ORD-48 du 28 novembre."]);
    expect(sentences.join(" ")).not.toContain("abîmés");
  });

  it("🔴 le bon remis rectifié : le jour de Paris, et le bon du complément qui porte les remplaçants", () => {
    const heading = noteAdjustmentHeadingOf(ORIGIN_NOTE, [LINK], [CORRECTION]);

    expect(noteAdjustmentSentences(heading ?? undefined)).toEqual([
      "Bon rectifié le 30 novembre : il remplace la version précédente.",
      "Les articles livrés en remplacement figurent sur le bon de la commande ORD-101.",
    ]);
  });

  it("un article en plus se dit « ajoutés »", () => {
    const heading = noteAdjustmentHeadingOf(
      ORIGIN_NOTE,
      [{ ...LINK, gesture: "supplement" }],
      [CORRECTION],
    );

    expect(noteAdjustmentSentences(heading ?? undefined)[1]).toBe(
      "Les articles ajoutés figurent sur le bon de la commande ORD-101.",
    );
  });

  it("« Corriger le livré » seul : le bon rectifié, sans renvoi", () => {
    expect(noteAdjustmentHeadingOf(ORIGIN_NOTE, [], [CORRECTION])).toEqual({
      rectifiedOn: "2026-11-30",
    });
  });

  it("un article en plus ne rectifie pas l'origine : son bon ne dit rien", () => {
    expect(
      noteAdjustmentHeadingOf(ORIGIN_NOTE, [{ ...LINK, gesture: "supplement" }], []),
    ).toBeNull();
  });

  it("une correction remplacée, un bon non remis ou d'un autre rang ne font pas un bon rectifié", () => {
    expect(
      noteAdjustmentHeadingOf(ORIGIN_NOTE, [], [{ ...CORRECTION, current: false }]),
    ).toBeNull();
    expect(
      noteAdjustmentHeadingOf({ ...ORIGIN_NOTE, status: "prepared" }, [], [CORRECTION]),
    ).toBeNull();
    expect(noteAdjustmentHeadingOf({ ...ORIGIN_NOTE, rank: 2 }, [], [CORRECTION])).toBeNull();
  });

  it("sans tête, aucune phrase", () => {
    expect(noteAdjustmentSentences(undefined)).toEqual([]);
  });
});
