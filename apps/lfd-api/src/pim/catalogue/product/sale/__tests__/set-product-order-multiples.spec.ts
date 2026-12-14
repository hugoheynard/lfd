import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingJournal } from "../../../../journal/__tests__/recording-journal.js";
import { RecordingCatalogEmitter } from "../../../../shared/__tests__/catalog-emitter-doubles.js";
import {
  InvalidOrderMultipleError,
  MinQuantityOffOrderMultipleError,
  OrderMultipleOnWeightSaleError,
} from "../../domain/errors/order-multiple-errors.js";
import type { MinQuantities } from "../../domain/value-objects/min-quantities.js";
import type { OrderMultiples } from "../../domain/value-objects/order-multiples.js";
import {
  SetProductMinQuantitiesCommand,
  SetProductMinQuantitiesHandler,
} from "../set-product-min-quantities.js";
import {
  OneProduct,
  PRODUCT_ID,
  bareVariant,
  tarte,
} from "../../shared/__tests__/audience-doubles.js";

/**
 * Le multiple de commande, posé par le geste des options du commerce
 * (`plan-multiple-de-commande.md`, X1) : une seule écriture pour les minimums
 * et les multiples, que l'agrégat juge ensemble.
 */

const SECOND_ID = "prd_tarte_v2";
const NONE = { pro: null, public: null };

function twoVariants(second: Parameters<typeof bareVariant>[0] = {}): OneProduct {
  return new OneProduct(
    tarte({
      variants: [
        bareVariant(),
        bareVariant({
          id: SECOND_ID,
          sku: "PAT-7-2",
          name: { fr: "Plaque" },
          isDefault: false,
          position: 1,
          ...second,
        }),
      ],
    }),
  );
}

async function setting(
  products: OneProduct,
  journal: RecordingJournal,
  next: MinQuantities | "follow",
  multiples?: OrderMultiples,
  emitter = new RecordingCatalogEmitter(),
): Promise<void> {
  await new SetProductMinQuantitiesHandler(
    products,
    journal,
    new DirectUnitOfWork(),
    emitter,
  ).execute(new SetProductMinQuantitiesCommand(PRODUCT_ID, SECOND_ID, next, multiples));
}

function stored(products: OneProduct) {
  return products.stored?.variants.find((variant) => variant.id === SECOND_ID);
}

describe("SetProductMinQuantitiesHandler — le multiple de commande", () => {
  it("pose minimum et multiple en un geste, journalise les deux et réémet", async () => {
    const products = twoVariants();
    const journal = new RecordingJournal();
    const emitter = new RecordingCatalogEmitter();

    await setting(products, journal, { pro: 24, public: null }, { pro: 12, public: null }, emitter);

    expect(stored(products)).toMatchObject({
      minQuantities: { pro: 24, public: null },
      orderMultiples: { pro: 12, public: null },
    });
    expect(journal.entries[0]?.payload).toEqual({
      subjectLabel: "Tarte au citron",
      variant: { id: SECOND_ID, name: "Plaque" },
      minQuantities: {
        from: { followsDefault: false, pro: null, public: null },
        to: { followsDefault: false, pro: 24, public: null },
      },
      orderMultiples: { from: NONE, to: { pro: 12, public: null } },
    });
    expect(emitter.products).toEqual([[PRODUCT_ID]]);
  });

  it("un multiple changé seul est un changement journalisé", async () => {
    const products = twoVariants();
    const journal = new RecordingJournal();

    await setting(products, journal, NONE, { pro: null, public: 6 });

    expect(journal.types()).toEqual(["product.min_quantities_changed"]);
  });

  it("l'ancien payload, sans multiples, ne les efface pas et ne les journalise pas", async () => {
    const products = twoVariants({ orderMultiples: { pro: 12, public: null } });
    const journal = new RecordingJournal();

    await setting(products, journal, { pro: 36, public: null });

    expect(stored(products)?.orderMultiples).toEqual({ pro: 12, public: null });
    expect(journal.entries[0]?.payload).not.toHaveProperty("orderMultiples");
  });

  it("refuse un minimum hors du multiple avant toute écriture", async () => {
    const products = twoVariants();
    const journal = new RecordingJournal();

    await expect(
      setting(products, journal, { pro: 15, public: null }, { pro: 12, public: null }),
    ).rejects.toBeInstanceOf(MinQuantityOffOrderMultipleError);
    expect(journal.types()).toEqual([]);
    expect(stored(products)?.minQuantities).toEqual(NONE);
  });

  it("refuse un multiple sous 2", async () => {
    await expect(
      setting(twoVariants(), new RecordingJournal(), NONE, { pro: 1, public: null }),
    ).rejects.toBeInstanceOf(InvalidOrderMultipleError);
  });

  it("refuse un multiple sur une déclinaison au poids", async () => {
    await expect(
      setting(
        twoVariants({ saleUnit: "weight", weightStepGrams: 50 }),
        new RecordingJournal(),
        NONE,
        { pro: 12, public: null },
      ),
    ).rejects.toBeInstanceOf(OrderMultipleOnWeightSaleError);
  });
});
