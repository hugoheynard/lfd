import { bareVariant, tarte } from "../../../shared/__tests__/audience-doubles.js";
import { MinQuantityOnWeightSaleError } from "../../errors/min-quantity-errors.js";
import {
  MinQuantityOffOrderMultipleError,
  OrderMultipleOnWeightSaleError,
} from "../../errors/order-multiple-errors.js";
import { Product } from "../product.js";

/**
 * **Le multiple de commande, par déclinaison** (`plan-multiple-de-commande.md`,
 * X1) : il s'écrit avec les minimums, dans le même geste, pour que l'agrégat
 * juge l'accord des deux (Q3) ; il suit le défaut sous la même case ; il n'a
 * pas cours au poids.
 */

const DEFAULT_ID = "prd_tarte_v1";
const SECOND_ID = "prd_tarte_v2";
const NONE = { pro: null, public: null };

function product(second: Parameters<typeof bareVariant>[0] = {}): Product {
  return Product.reconstitute(
    tarte({
      variants: [
        bareVariant(),
        bareVariant({ id: SECOND_ID, sku: "PAT-7-2", isDefault: false, position: 1, ...second }),
      ],
    }),
  );
}

function resolved(subject: Product, id: string) {
  return subject.snapshot().variants.find((variant) => variant.id === id);
}

describe("Product.changeMinQuantities — le multiple de commande", () => {
  it("pose le multiple avec les minimums, et le dit changé", () => {
    const subject = product();

    const changed = subject.changeMinQuantities(DEFAULT_ID, NONE, { pro: 12, public: null });

    expect(changed).toBe(true);
    expect(resolved(subject, DEFAULT_ID)?.orderMultiples).toEqual({ pro: 12, public: null });
  });

  it("un multiple changé seul suffit à dire « changé », le même non", () => {
    const subject = product();
    subject.changeMinQuantities(DEFAULT_ID, NONE, { pro: 12, public: null });

    expect(subject.changeMinQuantities(DEFAULT_ID, NONE, { pro: 12, public: null })).toBe(false);
    expect(subject.changeMinQuantities(DEFAULT_ID, NONE, { pro: 6, public: null })).toBe(true);
  });

  it("absent, le multiple reste celui posé : un écran d'avant ne l'efface pas", () => {
    const subject = product();
    subject.changeMinQuantities(DEFAULT_ID, NONE, { pro: 12, public: null });

    subject.changeMinQuantities(DEFAULT_ID, { pro: 24, public: null });

    expect(resolved(subject, DEFAULT_ID)).toMatchObject({
      minQuantities: { pro: 24, public: null },
      orderMultiples: { pro: 12, public: null },
    });
  });

  it("refuse un minimum qui n'est pas un multiple du multiple (15 pour 12)", () => {
    expect(() =>
      product().changeMinQuantities(
        DEFAULT_ID,
        { pro: 15, public: null },
        { pro: 12, public: null },
      ),
    ).toThrow(MinQuantityOffOrderMultipleError);
  });

  it("refuse un minimum qui ne tombe plus sur le multiple déjà posé", () => {
    const subject = product();
    subject.changeMinQuantities(DEFAULT_ID, NONE, { pro: 12, public: null });

    expect(() => subject.changeMinQuantities(DEFAULT_ID, { pro: 15, public: null })).toThrow(
      MinQuantityOffOrderMultipleError,
    );
    expect(resolved(subject, DEFAULT_ID)?.minQuantities).toEqual(NONE);
  });

  it("accepte un minimum multiple (24 pour 12)", () => {
    const subject = product();

    subject.changeMinQuantities(DEFAULT_ID, { pro: 24, public: null }, { pro: 12, public: null });

    expect(resolved(subject, DEFAULT_ID)).toMatchObject({
      minQuantities: { pro: 24, public: null },
      orderMultiples: { pro: 12, public: null },
    });
  });

  it("une déclinaison qui suit le défaut sert SON multiple, et garde le sien en dormance", () => {
    const subject = product({ orderMultiples: { pro: 6, public: null } });
    subject.changeMinQuantities(DEFAULT_ID, NONE, { pro: 12, public: null });

    subject.changeMinQuantities(SECOND_ID, "follow");

    expect(resolved(subject, SECOND_ID)?.orderMultiples).toEqual({ pro: 12, public: null });
    const own = subject.persistenceSnapshot().variants.find((v) => v.id === SECOND_ID);
    expect(own?.orderMultiples).toEqual({ pro: 6, public: null });
  });

  it("devenue le défaut, elle garde en propre le multiple qu'elle suivait", () => {
    const subject = product({ minQuantityFollowsDefault: true });
    subject.changeMinQuantities(DEFAULT_ID, NONE, { pro: 12, public: null });

    subject.makeVariantDefault(SECOND_ID);

    const own = subject.persistenceSnapshot().variants.find((v) => v.id === SECOND_ID);
    expect(own).toMatchObject({
      minQuantityFollowsDefault: false,
      orderMultiples: { pro: 12, public: null },
    });
  });

  describe("au poids", () => {
    const byWeight = { saleUnit: "weight" as const, weightStepGrams: 50 };

    it("refuse un multiple en pièces", () => {
      expect(() =>
        product(byWeight).changeMinQuantities(SECOND_ID, NONE, { pro: 12, public: null }),
      ).toThrow(OrderMultipleOnWeightSaleError);
    });

    it("refuse de suivre le défaut, multiple compris", () => {
      expect(() => product(byWeight).changeMinQuantities(SECOND_ID, "follow")).toThrow(
        MinQuantityOnWeightSaleError,
      );
    });

    it("ne sert jamais de multiple, même posé avant le passage au poids", () => {
      const subject = product({ ...byWeight, orderMultiples: { pro: 12, public: null } });

      expect(resolved(subject, SECOND_ID)?.orderMultiples).toEqual(NONE);
    });
  });
});
