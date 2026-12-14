import { AllergenNaming } from "../../../../reference/allergens/domain/services/allergen-naming.js";
import { Product } from "../../../../catalogue/product/domain/entities/product.js";
import {
  bareVariant,
  tarte,
} from "../../../../catalogue/product/shared/__tests__/audience-doubles.js";
import { projectVariant, type AllergenContext } from "../projection.js";

/**
 * **Le multiple de commande sur le fil** (`plan-multiple-de-commande.md`, X2) :
 * le multiple EFFECTIF de l'instantané — l'héritage du défaut résolu, rien au
 * poids.
 */

const NOTHING_ELSE: AllergenContext = { cited: [], catalogueUnion: [] };
const NAMING = AllergenNaming.from([]);
const PERCENTS = { takeaway: 5.5, eatIn: 10, b2b: 5.5 };

function projectedSecond(second: Parameters<typeof bareVariant>[0]) {
  const product = Product.reconstitute(
    tarte({
      variants: [
        bareVariant({
          orderMultiples: { pro: 12, public: null },
          allergenSheet: { declared: [], mayContain: [] },
        }),
        bareVariant({
          id: "prd_tarte_v2",
          sku: "PAT-7-2",
          isDefault: false,
          position: 1,
          allergenSheet: { declared: [], mayContain: [] },
          ...second,
        }),
      ],
    }),
  );
  const variant = product.snapshot().variants[1];
  if (variant === undefined) {
    throw new Error("la seconde déclinaison manque à la fixture");
  }
  return projectVariant(variant, 151_659, 5.5, 200, PERCENTS, NAMING, NOTHING_ELSE);
}

describe("projectVariant — le multiple de commande", () => {
  it("porte le multiple propre de la déclinaison", () => {
    expect(projectedSecond({ orderMultiples: { pro: null, public: 6 } }).orderMultiples).toEqual({
      pro: null,
      public: 6,
    });
  });

  it("porte le multiple du défaut pour une déclinaison qui le suit", () => {
    expect(projectedSecond({ minQuantityFollowsDefault: true }).orderMultiples).toEqual({
      pro: 12,
      public: null,
    });
  });

  it("porte « aucun » pour une déclinaison qui n'en dit rien", () => {
    expect(projectedSecond({}).orderMultiples).toEqual({ pro: null, public: null });
  });

  it("ne porte rien au poids, même un multiple posé avant", () => {
    const projected = projectedSecond({
      saleUnit: "weight",
      weightStepGrams: 50,
      orderMultiples: { pro: 12, public: null },
    });

    expect(projected.orderMultiples).toEqual({ pro: null, public: null });
  });
});
