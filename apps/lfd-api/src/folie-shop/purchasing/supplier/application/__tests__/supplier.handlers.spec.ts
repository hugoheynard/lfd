import {
  purchasingWorld,
  type PurchasingWorld,
} from "../../../purchase-order/application/__tests__/purchasing-doubles.js";
import { draftOrder } from "../../../purchase-order/domain/entities/__tests__/purchase-order-fixtures.js";
import {
  declaredSupplier,
  supplierDetails,
} from "../../domain/entities/__tests__/supplier-fixtures.js";
import {
  SupplierHasOpenOrdersError,
  SupplierNameTakenError,
  SupplierNotFoundError,
} from "../../domain/errors/supplier-errors.js";
import { ArchiveSupplierCommand, ArchiveSupplierHandler } from "../archive-supplier.js";
import {
  ChangeSupplierDetailsCommand,
  ChangeSupplierDetailsHandler,
} from "../change-supplier-details.js";
import { DeclareSupplierCommand, DeclareSupplierHandler } from "../declare-supplier.js";
import { RestoreSupplierCommand, RestoreSupplierHandler } from "../restore-supplier.js";

const declare = (w: PurchasingWorld) =>
  new DeclareSupplierHandler(w.suppliers, w.names, w.journal, w.uow, w.ids, w.intents);
const change = (w: PurchasingWorld) =>
  new ChangeSupplierDetailsHandler(w.suppliers, w.names, w.journal, w.uow);
const archive = (w: PurchasingWorld) =>
  new ArchiveSupplierHandler(w.suppliers, w.openOrders, w.journal, w.uow);
const restore = (w: PurchasingWorld) =>
  new RestoreSupplierHandler(w.suppliers, w.names, w.journal, w.uow);

describe("DeclareSupplierHandler", () => {
  it("déclare le fournisseur et journalise son pays et sa devise", async () => {
    const world = purchasingWorld();
    const id = await declare(world).execute(
      new DeclareSupplierCommand(supplierDetails(), "staff-1", "k1"),
    );
    expect(world.suppliers.rows.get(id)).toMatchObject({
      name: "Atelier Ningbo",
      status: "active",
    });
    expect(world.journal.facts).toEqual([
      expect.objectContaining({
        type: "folie_shop_supplier.declared",
        subjectId: id,
        payload: { subjectLabel: "Atelier Ningbo", countryCode: "CN", currencyCode: "USD" },
      }),
    ]);
  });

  it("le double clic, même clé d'intention, ne déclare qu'un fournisseur", async () => {
    const world = purchasingWorld();
    const command = new DeclareSupplierCommand(supplierDetails(), "staff-1", "k1");
    const first = await declare(world).execute(command);
    expect(await declare(world).execute(command)).toBe(first);
    expect(world.suppliers.rows.size).toBe(1);
  });

  it("refuse un nom déjà porté par un fournisseur en service, sans égard à la casse", async () => {
    const world = purchasingWorld();
    world.suppliers.seed(declaredSupplier("s1"));
    await expect(
      declare(world).execute(
        new DeclareSupplierCommand(supplierDetails({ name: "ATELIER NINGBO" }), "staff-1", "k1"),
      ),
    ).rejects.toThrow(SupplierNameTakenError);
    expect(world.journal.facts).toEqual([]);
  });

  it("accepte le nom d'un fournisseur archivé", async () => {
    const world = purchasingWorld();
    const old = declaredSupplier("s1");
    old.archive([]);
    world.suppliers.seed(old);
    await declare(world).execute(new DeclareSupplierCommand(supplierDetails(), "staff-1", "k1"));
    expect(world.suppliers.rows.size).toBe(2);
  });
});

describe("ChangeSupplierDetailsHandler", () => {
  it("n'écrit rien quand rien ne change", async () => {
    const world = purchasingWorld();
    world.suppliers.seed(declaredSupplier("s1"));
    await change(world).execute(new ChangeSupplierDetailsCommand("s1", supplierDetails()));
    expect(world.suppliers.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });

  it("corrige, et refuse le nom d'un AUTRE fournisseur en service", async () => {
    const world = purchasingWorld();
    world.suppliers.seed(declaredSupplier("s1"));
    world.suppliers.seed(declaredSupplier("s2", { name: "Atelier Porto" }));
    await change(world).execute(
      new ChangeSupplierDetailsCommand(
        "s1",
        supplierDetails({ name: "atelier ningbo", transitLeadDays: 5 }),
      ),
    );
    expect(world.journal.types()).toEqual(["folie_shop_supplier.details_changed"]);
    await expect(
      change(world).execute(
        new ChangeSupplierDetailsCommand("s1", supplierDetails({ name: "Atelier Porto" })),
      ),
    ).rejects.toThrow(SupplierNameTakenError);
  });

  it("rend 404 pour un fournisseur inconnu", async () => {
    await expect(
      change(purchasingWorld()).execute(new ChangeSupplierDetailsCommand("x", supplierDetails())),
    ).rejects.toThrow(SupplierNotFoundError);
  });
});

describe("ArchiveSupplierHandler et RestoreSupplierHandler", () => {
  it("refuse d'archiver un fournisseur dont une commande est ouverte", async () => {
    const world = purchasingWorld();
    world.suppliers.seed(declaredSupplier("sup-1"));
    const order = draftOrder();
    await world.orders.save(order);
    await expect(archive(world).execute(new ArchiveSupplierCommand("sup-1"))).rejects.toThrow(
      SupplierHasOpenOrdersError,
    );
    order.cancel();
    await world.orders.save(order);
    await archive(world).execute(new ArchiveSupplierCommand("sup-1"));
    await archive(world).execute(new ArchiveSupplierCommand("sup-1"));
    expect(world.journal.types()).toEqual(["folie_shop_supplier.archived"]);
  });

  it("ne restaure pas un fournisseur dont le nom a été repris entre-temps", async () => {
    const world = purchasingWorld();
    const old = declaredSupplier("s1");
    old.archive([]);
    world.suppliers.seed(old);
    world.suppliers.seed(declaredSupplier("s2"));
    await expect(restore(world).execute(new RestoreSupplierCommand("s1"))).rejects.toThrow(
      SupplierNameTakenError,
    );
    expect(world.suppliers.rows.get("s1")?.status).toBe("archived");
  });
});
