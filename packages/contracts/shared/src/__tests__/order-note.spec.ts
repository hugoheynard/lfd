import { ORDER_NOTE_MAX_LENGTH, placeOrderPayloadSchema } from "../order.js";
import { placeShopOrderPayloadSchema } from "../shop-order.js";

/**
 * La note de commande est bornée au contrat : la route publique de la boutique
 * la reçoit d'un inconnu, et elle part en base comme sur la feuille de tournée.
 * Le jour est un simple texte de la charge, jamais comparé à l'horloge ici.
 */
const CONTENT = {
  idempotencyKey: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
  expectedTotalCents: 4230,
  fulfillmentMethod: "pickup",
  pickupAddressId: "pickup_1",
  requestedDeliveryDate: "2026-12-24",
  lines: [{ sku: "VIE-001", quantity: 2 }],
  salesTerms: null,
};
const GUEST = { buyer: { firstName: "Camille", email: "c@exemple.fr", phone: "0600000000" } };

describe("la note au contrat de passation", () => {
  it("garde le mot du client", () => {
    const parsed = placeOrderPayloadSchema.parse({ ...CONTENT, note: "Sonner deux fois" });
    expect(parsed.note).toBe("Sonner deux fois");
  });

  it("admet une note à la borne", () => {
    const note = "x".repeat(ORDER_NOTE_MAX_LENGTH);
    expect(placeOrderPayloadSchema.parse({ ...CONTENT, note }).note).toBe(note);
  });

  it("refuse une note au-delà, en disant la borne", () => {
    const result = placeOrderPayloadSchema.safeParse({
      ...CONTENT,
      note: "x".repeat(ORDER_NOTE_MAX_LENGTH + 1),
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      `note : ${String(ORDER_NOTE_MAX_LENGTH)} caractères au plus`,
    );
  });

  it("la passation publique du visiteur la refuse aussi", () => {
    const result = placeShopOrderPayloadSchema.safeParse({
      ...CONTENT,
      ...GUEST,
      note: "x".repeat(ORDER_NOTE_MAX_LENGTH + 1),
    });
    expect(result.success).toBe(false);
  });
});
