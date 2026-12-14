import { QuantityOffMultipleError } from "../../../../domain/errors/sale-quantity-errors.js";
import type { UnsealedCatalogItem } from "../../../../../catalog/domain/ports/product-catalog.reader.js";
import type { ReviseOrderCommand } from "../revise-order.command.js";
import type { SeenRevision } from "./revision-seen.js";
import { CATALOG, content, placedOrder, reviseScene } from "./revision-scene.js";
import { refusedEarly } from "./revision-seen.js";

/**
 * **Le multiple d'une ligne GARDÉE qu'on change**
 * (`documentation/catalogue/plan-multiple-de-commande.md`, Q5, Q7).
 *
 * La commande de la scène porte 10 croissants, passée sans multiple ; le
 * catalogue en publie un ensuite (4 pour un pro). Une ligne gardée inchangée
 * n'est pas relue ; changée, elle est tenue au multiple — par le client comme
 * par l'équipe, qui n'est dispensée que du minimum.
 */

const STAFF = { kind: "staff", staffId: "stf_1" } as const;
const CUSTOMER = { kind: "customer", userId: "usr_1" } as const;
const PRO_MULTIPLE = 4;

const BY_FOUR: readonly UnsealedCatalogItem[] = CATALOG.map((item) =>
  item.sku === "VIE-001"
    ? {
        ...item,
        saleUnit: "piece",
        weightMinGrams: null,
        weightStepGrams: null,
        orderMultiples: { pro: PRO_MULTIPLE, public: null },
      }
    : item,
);

function revise(
  asSeen: SeenRevision,
  lines: readonly { sku: string; quantity: number }[],
  actor: typeof STAFF | typeof CUSTOMER = CUSTOMER,
): Promise<ReviseOrderCommand> {
  return asSeen("ord_1", actor, 0, content({ lines: [...lines] }));
}

describe("ReviseOrderHandler — le multiple d'une ligne gardée", () => {
  it("refuse une ligne gardée changée hors du multiple, sans rien écrire", async () => {
    const { handler, revisions } = reviseScene(await placedOrder(), { catalogItems: BY_FOUR });

    await expect(
      handler.execute(await revise(refusedEarly, [{ sku: "VIE-001", quantity: 7 }])),
    ).rejects.toBeInstanceOf(QuantityOffMultipleError);
    expect(revisions.saved).toEqual([]);
  });

  it("l'équipe y est tenue aussi", async () => {
    const { handler, revisions } = reviseScene(await placedOrder(), { catalogItems: BY_FOUR });

    await expect(
      handler.execute(await revise(refusedEarly, [{ sku: "VIE-001", quantity: 7 }], STAFF)),
    ).rejects.toBeInstanceOf(QuantityOffMultipleError);
    expect(revisions.saved).toEqual([]);
  });

  it("laisse passer une ligne gardée changée sur le multiple", async () => {
    const { handler, asSeen, revisions } = reviseScene(await placedOrder(), {
      catalogItems: BY_FOUR,
    });

    await handler.execute(await revise(asSeen, [{ sku: "VIE-001", quantity: 12 }]));

    expect(revisions.saved).toHaveLength(1);
  });

  it("ne relit pas une ligne gardée inchangée, même hors du multiple du jour", async () => {
    const { handler, asSeen, revisions } = reviseScene(await placedOrder(), {
      catalogItems: BY_FOUR,
    });

    await handler.execute(
      await revise(asSeen, [
        { sku: "VIE-001", quantity: 10 },
        { sku: "PAI-001", quantity: 2 },
      ]),
    );

    expect(revisions.saved).toHaveLength(1);
  });
});
