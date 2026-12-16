import { shippable } from "../../../shipment/domain/entities/__tests__/shipment-fixtures.js";
import { PackingListUnresolvedError } from "../../domain/errors/packing-list-errors.js";
import { ImportPackingListCommand } from "../import-packing-list.js";
import { packingListWorld, submission } from "./packing-list-doubles.js";

const command = (...args: Parameters<typeof submission>) =>
  new ImportPackingListCommand(submission(...args), "staff-1", "k-1");

const contents = (w: ReturnType<typeof packingListWorld>) =>
  Object.fromEntries(
    (w.shipments.rows.get("sh-1")?.lines ?? []).map((line) => [line.orderItemId, line.pieces]),
  );

/** Régression : les lignes d'une commande soldée s'effaçaient à l'import, sans pouvoir revenir. */
describe("ImportPackingListHandler : une commande soldée déjà dans le conteneur", () => {
  /** Cinq sacs d'une commande soldée, dans le conteneur */
  async function world() {
    const w = packingListWorld();
    const bag = shippable({ orderItemId: "bag-1", orderReference: "PO-9", sku: "BAG" });
    const shipment = await w.shipments.load("sh-1");
    shipment?.setLine(bag, 5);
    if (shipment !== null) w.shipments.seed(shipment);
    w.items.items.set("bag-1", { ...bag, orderStatus: "closed" });
    return w;
  }

  it("confirme ses pièces ou les réduit, sans en ajouter", async () => {
    const w = await world();
    await w.handler.execute(command("CTN;SKU;QTY\nC1;MUG;10\nC2;BAG;5\n"));
    expect(contents(w)).toEqual({ "mug-old": 10, "bag-1": 5 });
    const again = (csv: string) =>
      w.handler.execute(new ImportPackingListCommand(submission(csv), "staff-1", csv));
    await expect(again("CTN;SKU;QTY\nC2;BAG;6\n")).rejects.toBeInstanceOf(
      PackingListUnresolvedError,
    );
    await again("CTN;SKU;QTY\nC1;MUG;10\nC2;BAG;2\n");
    expect(contents(w)).toEqual({ "mug-old": 10, "bag-1": 2 });
  });

  it("ne la retire que si l'aperçu l'a montrée, et nomme la commande", async () => {
    const w = await world();
    const csv = "CTN;SKU;QTY\nC1;MUG;10\n";
    await expect(w.handler.execute(command(csv))).rejects.toThrow("PO-9");
    expect(contents(w)).toEqual({ "bag-1": 5 });
    expect(w.bucket.objects.size).toBe(0);
    await w.handler.execute(command(csv, { seenRemovals: ["bag-1"] }));
    expect(contents(w)).toEqual({ "mug-old": 10 });
  });

  it("le même SKU dans une soldée et une en cours : la soldée d'abord, elle ne reviendrait pas", async () => {
    const w = await world();
    w.items.items.set(
      "bag-2",
      shippable({ orderItemId: "bag-2", orderReference: "PO-10", sku: "BAG" }),
    );
    await w.handler.execute(command("CTN;SKU;QTY\nC1;BAG;8\n"));
    expect(contents(w)).toEqual({ "bag-1": 5, "bag-2": 3 });
  });

  it("une ligne entrée pendant l'import ne part pas en silence", async () => {
    const w = await world();
    const hold = w.items.hold.bind(w.items);
    w.items.hold = async (ids) => {
      const held = await hold(ids);
      const shipment = await w.shipments.load("sh-1");
      shipment?.setLine(shippable({ orderItemId: "tee-m", sku: "TEE-M", ordered: 20 }), 3);
      if (shipment !== null) w.shipments.seed(shipment);
      return held;
    };
    await expect(w.handler.execute(command("CTN;SKU;QTY\nC1;MUG;10\nC2;BAG;5\n"))).rejects.toThrow(
      "vient de changer",
    );
  });
});
