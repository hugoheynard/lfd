import { preorderWorld } from "./preorder-doubles.js";

const entered = (items: readonly { readonly sku: string; readonly pieces: number }[]) => ({
  ...{ receiptId: "re-1", warehouseId: "w", binId: "w-gen", items },
});
const reviewed = (...skus: readonly string[]) => ({
  ...{ id: "re-1", reference: "MSKU-1", warehouseId: "w", skus },
});

/** L'en-ligne tient déjà des soldes : le double ne crée pas de ligne à l'allocation. */
function world() {
  const built = preorderWorld();
  built.reservations.stock("o", "TEE", 100);
  built.reservations.stock("o", "CAP", 100);
  return built;
}

describe("PreorderReceiptAllocation — les précommandes d'abord", () => {
  it("sert par ordre d'arrivée, jusqu'à la dernière pièce, et baisse plafond et réservé ensemble", async () => {
    const { policy, open, preorder, book, postings, reservations } = world();
    open("TEE", 9);
    preorder("l1", "TEE", 2);
    preorder("l2", "TEE", 3);
    preorder("l3", "TEE", 1);
    await policy.allocate(entered([{ sku: "TEE", pieces: 4 }]));

    expect(postings.posted).toEqual([
      {
        source: { type: "preorder_service", id: "re-1" },
        lines: [
          {
            ...{ kind: "move", reason: "allocate", itemRef: "TEE", quantity: 4 },
            from: { locationId: "w", binId: "w-gen" },
            to: { locationId: "o", binId: "w-gen" },
          },
        ],
      },
    ]);
    expect(
      [...reservations.rows.values()].map(({ holder, quantity }) => [holder.id, quantity]),
    ).toEqual([
      ["l1", 2],
      ["l2", 2],
    ]);
    expect(book.quotas.get("o|TEE")).toMatchObject({ cap: 5, reserved: 2 });
    expect(book.live().map(({ orderLineRef, waiting }) => [orderLineRef, waiting])).toEqual([
      ["l2", 1],
      ["l3", 1],
    ]);
  });

  it("ne sert pas une précommande échue, et rend sa place", async () => {
    const { policy, open, preorder, book, reservations, clock } = world();
    open("TEE", 5);
    preorder("échue", "TEE", 2, clock.now());
    preorder("vivante", "TEE", 1, new Date(clock.now().getTime() + 60_000));
    await policy.allocate(entered([{ sku: "TEE", pieces: 5 }]));
    const [reservation] = [...reservations.rows.values()];
    expect(reservation).toMatchObject({ holder: { id: "vivante" }, quantity: 1 });
    // La réservation garde l'échéance que la boutique avait posée.
    expect(reservation?.expiresAt).toEqual(new Date(clock.now().getTime() + 60_000));
    expect(book.quotas.get("o|TEE")).toMatchObject({ cap: 4, reserved: 0 });
  });

  it("verrouille les contingents dans l'ordre des SKU, et ne bouge rien sans précommande", async () => {
    const { policy, open, book, postings, outbox } = world();
    open("TEE", 5);
    await policy.allocate(
      entered([
        { sku: "TEE", pieces: 5 },
        { sku: "CAP", pieces: 5 },
      ]),
    );
    expect(book.held).toEqual(["CAP", "TEE"]);
    expect(postings.posted).toEqual([]);
    expect(outbox.facts).toEqual([]);
  });

  it("un entrepôt sans en-ligne garde tout", async () => {
    const { policy, open, preorder, sources, postings } = world();
    sources.hosted = null;
    open("TEE", 5);
    preorder("l1", "TEE", 1);
    await policy.allocate(entered([{ sku: "TEE", pieces: 5 }]));
    expect(postings.posted).toEqual([]);
  });

  it("annonce les lignes servies et celles qui attendent, sans un montant", async () => {
    const { policy, open, preorder, outbox, journal } = world();
    open("TEE", 5);
    preorder("l1", "TEE", 2);
    preorder("l2", "TEE", 2);
    await policy.allocate(entered([{ sku: "TEE", pieces: 3 }]));
    expect(journal.types()).toEqual(["folie_shop_stock_preorder.served"]);
    expect(outbox.facts[0]?.payload).toMatchObject({
      ...{ subjectId: "o:TEE", receiptId: "re-1", preorderCap: 2 },
      served: [
        { orderLineRef: "l1", quantity: 2 },
        { orderLineRef: "l2", quantity: 1 },
      ],
      waiting: [{ orderLineRef: "l2", quantity: 1 }],
    });
  });

  it("signale les non servies par leur nom, une fois : le contingent trop grand les dit déjà", async () => {
    const { policy, open, preorder, supply, notifier } = world();
    open("TEE", 3);
    open("CAP", 2);
    preorder("l1", "TEE", 3);
    preorder("l2", "CAP", 2);
    supply.set("TEE", 1);
    supply.set("CAP", 8);
    await policy.review(reviewed("TEE", "CAP"));
    expect(notifier.notices.map(({ kind }) => kind)).toEqual([
      "folie_shop.preorder_overpromised",
      "folie_shop.preorder_unserved",
    ]);
    expect(notifier.notices[0]?.body).toContain("« l1 » (3)");
    expect(notifier.notices[1]?.body).toContain("« l2 » (2)");
  });

  it("ne signale ni un article étranger au conteneur, ni un contingent sans client qui tient", async () => {
    const { policy, open, preorder, supply, notifier } = world();
    open("TEE", 3);
    open("CAP", 2);
    preorder("l1", "TEE", 3);
    supply.set("CAP", 2);
    await policy.review(reviewed("CAP"));
    expect(notifier.notices).toEqual([]);
  });
});
