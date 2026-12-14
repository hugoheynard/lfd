import {
  CATALOG_SNAPSHOT_VERSION,
  storedCatalogSnapshotSchema,
  syncOrderMultiplesSchema,
  syncVariantSchema,
} from "../snapshot.js";

/**
 * **Le multiple de commande sur le fil, depuis la v20**
 * (`documentation/catalogue/plan-multiple-de-commande.md`, X2) : obligatoire
 * pour l'émetteur, toléré absent d'une arrivée stockée d'avant.
 */

const variant = {
  id: "var_1",
  sku: "BRD-LOB-1",
  name: "Pain lobster",
  priceMillicents: 200,
  weightGrams: 60,
  isDefault: true,
  position: 0,
  vatRatePercent: 5.5,
  publicTtcCents: 250,
  publicByContext: {},
  allergens: [],
  allergenLabels: null,
  proPricePerKgMillicents: null,
  publicPricePerKgTtcCents: null,
  saleUnit: "piece",
  weightMinGrams: null,
  weightStepGrams: null,
  minQuantities: { pro: 24, public: null },
  orderMultiples: { pro: 12, public: null },
  customRecipe: false,
  optionGroups: [],
};

describe("syncOrderMultiplesSchema", () => {
  it("le fil est en v20", () => {
    expect(CATALOG_SNAPSHOT_VERSION).toBe(20);
  });

  it("accepte un multiple par audience, et `null` — aucun multiple", () => {
    expect(syncOrderMultiplesSchema.safeParse(variant.orderMultiples).success).toBe(true);
    expect(syncOrderMultiplesSchema.safeParse({ pro: null, public: null }).success).toBe(true);
  });

  it("refuse 1, zéro, une fraction : 1 ne dit rien", () => {
    for (const bad of [1, 0, -12, 2.5]) {
      expect(syncOrderMultiplesSchema.safeParse({ pro: bad, public: null }).success).toBe(false);
    }
  });

  it("l'émetteur qui l'oublie échoue", () => {
    const { orderMultiples, ...rest } = variant;
    void orderMultiples;
    expect(syncVariantSchema.safeParse(variant).success).toBe(true);
    expect(syncVariantSchema.safeParse(rest).success).toBe(false);
  });

  it("une arrivée stockée v19 se relit sans lui", () => {
    const { orderMultiples, ...rest } = variant;
    void orderMultiples;
    const parsed = storedCatalogSnapshotSchema.safeParse({
      version: 19,
      generatedAt: "2026-08-17T09:00:00+02:00",
      categories: [],
      products: [
        {
          id: "prd_1",
          sku: "BRD-LOB",
          name: "Pain lobster",
          categoryId: "cat_pain",
          kind: "daily",
          variants: [rest],
          note: null,
          image: null,
          thumbnail: null,
          operationOnly: false,
          requiresCold: false,
        },
      ],
      orderTimeLimits: [],
      operations: [],
    });

    expect(parsed.success).toBe(true);
    expect(parsed.data?.products[0]?.variants[0]?.orderMultiples).toBeUndefined();
  });
});
