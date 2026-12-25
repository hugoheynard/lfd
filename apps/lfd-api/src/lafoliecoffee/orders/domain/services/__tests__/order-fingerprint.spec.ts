import { orderFingerprint, type OrderFingerprintMaterial } from "../order-fingerprint.js";

const BASKET: OrderFingerprintMaterial = {
  fulfillmentMethod: "pickup",
  pickupAddressId: "pickup_1",
  deliveryAddressId: null,
  deliveryAddress: null,
  requestedDeliveryDate: "2026-09-01",
  lines: [{ sku: "VIE-001", quantity: 2 }],
};

describe("orderFingerprint — le bon de fidélité", () => {
  /**
   * Plan des points, §11 bis S5 : sans le bon dans l'empreinte, rejouer la clé
   * avec un AUTRE bon rendrait la première commande comme un rejeu.
   */
  it("deux bons différents font deux empreintes", () => {
    expect(orderFingerprint({ ...BASKET, voucherId: "v1" }, null)).not.toBe(
      orderFingerprint({ ...BASKET, voucherId: "v2" }, null),
    );
  });

  it("un bon, ou aucun, font deux empreintes", () => {
    expect(orderFingerprint({ ...BASKET, voucherId: "v1" }, null)).not.toBe(
      orderFingerprint(BASKET, null),
    );
  });

  /** Une clé en vol au déploiement reste un rejeu : sans bon, l'empreinte ne change pas de forme. */
  it("sans bon, l'empreinte est celle d'avant le lot C", () => {
    expect(orderFingerprint(BASKET, null)).toBe(
      orderFingerprint({ ...BASKET, voucherId: undefined }, null),
    );
  });

  it("les lignes réordonnées gardent la même empreinte", () => {
    const two = {
      ...BASKET,
      lines: [
        { sku: "A", quantity: 1 },
        { sku: "B", quantity: 2 },
      ],
    };
    const swapped = {
      ...BASKET,
      lines: [
        { sku: "B", quantity: 2 },
        { sku: "A", quantity: 1 },
      ],
    };
    expect(orderFingerprint(two, null)).toBe(orderFingerprint(swapped, null));
  });
});

describe("orderFingerprint — le total vu (plan total vu, T2)", () => {
  /**
   * Après un refus `orders.total_changed`, le client renvoie le même panier
   * avec le nouveau total sous la même clé : la même demande, pas une clé réutilisée.
   */
  it("le total vu ne change pas l'empreinte", () => {
    const seenBefore = { ...BASKET, expectedTotalCents: 4230 };
    const seenAfter = { ...BASKET, expectedTotalCents: 4730 };
    expect(orderFingerprint(seenBefore, null)).toBe(orderFingerprint(seenAfter, null));
    expect(orderFingerprint(seenAfter, null)).toBe(orderFingerprint(BASKET, null));
  });
});

describe("orderFingerprint — le cadeau attendu (plan des cadeaux de commande, C6)", () => {
  /**
   * Après `orders.gift_exhausted`, le client renvoie le même panier sans cadeau
   * sous la même clé ; et une réponse perdue se rejoue après que l'offre a
   * quitté l'écran. Dans les deux cas, c'est la même demande.
   */
  it("ne change pas l'empreinte", () => {
    const expecting = { ...BASKET, expectedGiftOfferId: "01JOFFRE", expectedGiftQuantity: 3 };
    expect(orderFingerprint(expecting, null)).toBe(orderFingerprint(BASKET, null));
  });
});
