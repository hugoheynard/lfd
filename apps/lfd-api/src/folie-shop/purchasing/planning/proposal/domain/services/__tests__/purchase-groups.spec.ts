import { sourceOf, type Sourcing } from "../article-source.js";
import { purchaseGroups, type PurchaseNeed } from "../purchase-groups.js";

const NINGBO = { id: "sup-1", name: "Atelier Ningbo", leadDays: 70 };
const PORTO = { id: "sup-2", name: "Porto Têxtil", leadDays: 20 };
const LYON = { id: "wh-1", name: "Lyon" };
const ANNECY = { id: "wh-2", name: "Annecy" };
const offer = (supplierId: string, sku: string, pieces: number) => ({
  ...{ packId: `pk-${supplierId}-${sku}`, supplierId, reference: `${sku}-${String(pieces)}` },
  lines: [{ sku, pieces }],
});
const sourcing = (overrides: Partial<Sourcing> = {}): Sourcing => ({
  ...{ lastOrders: new Map(), packs: [], warehouses: [LYON] },
  suppliers: new Map([NINGBO, PORTO].map((supplier) => [supplier.id, supplier])),
  ...overrides,
});

describe("D'où vient un article", () => {
  it("comme la dernière fois, même si un autre le vend en carton", () => {
    const known = sourcing({
      lastOrders: new Map([["MUG", { supplierId: "sup-2", warehouseId: "wh-2" }]]),
      packs: [offer("sup-1", "MUG", 12)],
      warehouses: [LYON, ANNECY],
    });
    expect(sourceOf("MUG", known)).toEqual({ supplier: PORTO, warehouse: ANNECY });
  });

  it("jamais commandé : le seul qui le vend en carton, le seul entrepôt", () => {
    const packs = [offer("sup-1", "MUG", 12), offer("sup-1", "MUG", 6)];
    expect(sourceOf("MUG", sourcing({ packs }))).toEqual({ supplier: NINGBO, warehouse: LYON });
  });

  it("deux réponses possibles n'en font aucune", () => {
    const known = sourcing({
      packs: [offer("sup-1", "MUG", 12), offer("sup-2", "MUG", 12)],
      warehouses: [LYON, ANNECY],
    });
    expect(sourceOf("MUG", known)).toEqual({ supplier: null, warehouse: null });
    expect(sourceOf("TEE", sourcing({ warehouses: [] }))).toEqual({
      ...{ supplier: null, warehouse: null },
    });
  });

  it("un entrepôt archivé depuis ne se repropose pas", () => {
    const known = sourcing({
      lastOrders: new Map([["MUG", { supplierId: "sup-1", warehouseId: "wh-9" }]]),
      warehouses: [LYON, ANNECY],
    });
    expect(sourceOf("MUG", known).warehouse).toBeNull();
  });
});

const need = (sku: string, pieces: number, source: PurchaseNeed["source"]): PurchaseNeed => ({
  ...{ sku, need: pieces, source },
  basis: {
    ...{ kind: "season", planned: pieces, sold: 0, available: 0, incoming: 0, drafted: 0 },
  },
});

describe("Les commandes proposées", () => {
  it("une par fournisseur et par entrepôt, l'inconnu à la fin, chacune à ses cartons", () => {
    const orders = purchaseGroups(
      [
        need("X", 5, { supplier: null, warehouse: LYON }),
        need("MUG", 5, { supplier: PORTO, warehouse: LYON }),
        need("TEE", 5, { supplier: NINGBO, warehouse: ANNECY }),
        need("CAP", 5, { supplier: NINGBO, warehouse: LYON }),
      ],
      [offer("sup-1", "MUG", 12), offer("sup-1", "X", 12), offer("sup-2", "MUG", 6)],
    );
    expect(
      orders.map(({ supplier, warehouse, lines }) => [
        supplier?.id ?? null,
        warehouse?.id ?? null,
        ...lines.map((line) => [line.sku, line.orderedPieces, line.roundingPieces]),
      ]),
    ).toEqual([
      ["sup-1", "wh-2", ["TEE", 5, 0]],
      ["sup-1", "wh-1", ["CAP", 5, 0]],
      ["sup-2", "wh-1", ["MUG", 6, 1]],
      [null, "wh-1", ["X", 5, 0]],
    ]);
  });

  it("dit l'article qui ne vient qu'avec l'assortiment : besoin nul, tout en arrondi", () => {
    const assortment = {
      ...{ packId: "pk-a", supplierId: "sup-1", reference: "A" },
      lines: [
        { sku: "M", pieces: 2 },
        { sku: "L", pieces: 1 },
      ],
    };
    const [order] = purchaseGroups(
      [need("M", 4, { supplier: NINGBO, warehouse: LYON })],
      [assortment],
    );
    expect(order?.lines).toMatchObject([
      { sku: "L", need: 0, orderedPieces: 2, roundingPieces: 2, basis: null },
      { sku: "M", need: 4, orderedPieces: 4, roundingPieces: 0 },
    ]);
  });

  it("rien à commander : aucune commande", () => {
    expect(purchaseGroups([], [])).toEqual([]);
  });
});
