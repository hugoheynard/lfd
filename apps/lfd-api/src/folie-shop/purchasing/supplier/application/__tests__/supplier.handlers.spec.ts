import {
  purchasingWorld,
  type PurchasingWorld,
} from "../../../purchase-order/application/__tests__/purchasing-doubles.js";
import {
  draftOrder,
  DRAFTED_AT,
  STANDINGS,
} from "../../../purchase-order/domain/entities/__tests__/purchase-order-fixtures.js";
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
  new ArchiveSupplierHandler(
    ...([w.suppliers, w.openOrders, w.openInvoices, w.openReturns, w.journal, w.uow] as const),
  );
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
    old.archive([], [], []);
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
    old.archive([], [], []);
    world.suppliers.seed(old);
    world.suppliers.seed(declaredSupplier("s2"));
    await expect(restore(world).execute(new RestoreSupplierCommand("s1"))).rejects.toThrow(
      SupplierNameTakenError,
    );
    expect(world.suppliers.rows.get("s1")?.status).toBe("archived");
  });
});

describe("ce qui retient un fournisseur, et ce qui le laisse partir", () => {
  // Une commande PASSÉE est aussi ouverte : seule une commande soldée ou annulée libère.
  it("refuse tant qu'une commande est passée, nomme chaque commande ouverte, n'écrit rien", async () => {
    const world = purchasingWorld();
    world.suppliers.seed(declaredSupplier("sup-1"));
    const placed = draftOrder({ id: "po-2", reference: "PO-2000-0002" });
    placed.addPieceLine({
      lineId: "l1",
      itemId: "i1",
      sku: "MUG",
      pieces: 1,
      standings: STANDINGS,
    });
    placed.priceLine("l1", 0);
    placed.place(DRAFTED_AT);
    await world.orders.save(placed);
    await world.orders.save(draftOrder());
    const before = world.suppliers.rows.get("sup-1");
    await expect(archive(world).execute(new ArchiveSupplierCommand("sup-1"))).rejects.toThrow(
      /PO-2000-0001, PO-2000-0002/,
    );
    expect(world.suppliers.rows.get("sup-1")).toEqual(before);
    expect(world.suppliers.saves).toBe(0);
    expect(world.journal.types()).toEqual([]);
    placed.close();
    await world.orders.save(placed);
    await expect(archive(world).execute(new ArchiveSupplierCommand("sup-1"))).rejects.toThrow(
      /PO-2000-0001/,
    );
  });

  it("laisse partir un fournisseur dont toutes les commandes sont soldées ou annulées", async () => {
    const world = purchasingWorld();
    world.suppliers.seed(declaredSupplier("sup-1"));
    const closed = draftOrder({ id: "po-2", reference: "PO-2000-0002" });
    closed.addPieceLine({
      lineId: "l1",
      itemId: "i1",
      sku: "MUG",
      pieces: 1,
      standings: STANDINGS,
    });
    closed.priceLine("l1", 5);
    closed.place(DRAFTED_AT);
    closed.close();
    const cancelled = draftOrder();
    cancelled.cancel();
    await world.orders.save(closed);
    await world.orders.save(cancelled);
    await archive(world).execute(new ArchiveSupplierCommand("sup-1"));
    expect(world.suppliers.rows.get("sup-1")?.status).toBe("archived");
  });

  it("rend 404 pour un fournisseur inconnu à archiver, à restaurer", async () => {
    const world = purchasingWorld();
    await expect(archive(world).execute(new ArchiveSupplierCommand("x"))).rejects.toThrow(
      SupplierNotFoundError,
    );
    await expect(restore(world).execute(new RestoreSupplierCommand("x"))).rejects.toThrow(
      SupplierNotFoundError,
    );
  });
});

describe("RestoreSupplierHandler", () => {
  it("remet en service une fois, et ne trace pas la restauration d'un fournisseur en service", async () => {
    const world = purchasingWorld();
    const old = declaredSupplier("s1");
    old.archive([], [], []);
    world.suppliers.seed(old);
    await restore(world).execute(new RestoreSupplierCommand("s1"));
    await restore(world).execute(new RestoreSupplierCommand("s1"));
    expect(world.suppliers.rows.get("s1")?.status).toBe("active");
    expect(world.journal.types()).toEqual(["folie_shop_supplier.restored"]);
    expect(world.suppliers.saves).toBe(1);
  });
});

describe("l'unicité du nom parmi les fournisseurs en service", () => {
  it("refuse le nom d'un fournisseur en service même écrit avec des espaces autour", async () => {
    const world = purchasingWorld();
    world.suppliers.seed(declaredSupplier("s1"));
    await expect(
      declare(world).execute(
        new DeclareSupplierCommand(
          supplierDetails({ name: "  atelier ningbo  " }),
          "staff-1",
          "k1",
        ),
      ),
    ).rejects.toThrow(SupplierNameTakenError);
    expect(world.suppliers.rows.size).toBe(1);
  });

  // Un fournisseur archivé n'est pas « en service » : le renommer sur le nom d'un
  // autre est permis ; c'est sa RESTAURATION qui refuse, et il reste archivé.
  it("laisse renommer un archivé sur un nom pris, puis refuse de le restaurer", async () => {
    const world = purchasingWorld();
    const old = declaredSupplier("s1", { name: "Ancien nom" });
    old.archive([], [], []);
    world.suppliers.seed(old);
    world.suppliers.seed(declaredSupplier("s2"));
    await change(world).execute(
      new ChangeSupplierDetailsCommand("s1", supplierDetails({ name: "Atelier Ningbo" })),
    );
    await expect(restore(world).execute(new RestoreSupplierCommand("s1"))).rejects.toThrow(
      SupplierNameTakenError,
    );
    expect(world.suppliers.rows.get("s1")?.status).toBe("archived");
  });

  it("refuse la correction sans rien écrire ni tracer quand le nom est pris", async () => {
    const world = purchasingWorld();
    world.suppliers.seed(declaredSupplier("s1"));
    world.suppliers.seed(declaredSupplier("s2", { name: "Atelier Porto" }));
    const before = world.suppliers.rows.get("s1");
    await expect(
      change(world).execute(
        new ChangeSupplierDetailsCommand("s1", supplierDetails({ name: "ATELIER PORTO" })),
      ),
    ).rejects.toThrow(SupplierNameTakenError);
    expect(world.suppliers.rows.get("s1")).toEqual(before);
    expect(world.journal.types()).toEqual([]);
  });

  it("reposer son propre nom sous une autre casse n'est pas un conflit", async () => {
    const world = purchasingWorld();
    world.suppliers.seed(declaredSupplier("s1"));
    await change(world).execute(
      new ChangeSupplierDetailsCommand("s1", supplierDetails({ name: "ATELIER NINGBO" })),
    );
    expect(world.suppliers.rows.get("s1")?.name).toBe("ATELIER NINGBO");
    expect(world.journal.types()).toEqual(["folie_shop_supplier.details_changed"]);
  });
});

describe("ArchiveSupplierHandler — les factures du fournisseur", () => {
  it("refuse tant qu'une facture n'est pas validée, et la nomme", async () => {
    const world = purchasingWorld();
    world.suppliers.seed(declaredSupplier("sup-1"));
    world.openInvoices.bySupplier.set("sup-1", ["NB-001", "NB-007"]);
    await expect(archive(world).execute(new ArchiveSupplierCommand("sup-1"))).rejects.toThrow(
      /NB-001, NB-007/,
    );
    expect(world.suppliers.rows.get("sup-1")?.status).toBe("active");
    expect(world.journal.types()).toEqual([]);
  });
});

describe("ArchiveSupplierHandler — les retours du fournisseur", () => {
  it("refuse tant qu'un retour est ouvert, et le nomme", async () => {
    const world = purchasingWorld();
    world.suppliers.seed(declaredSupplier("sup-1"));
    world.openReturns.bySupplier.set("sup-1", ["RF-2000-0004"]);
    await expect(archive(world).execute(new ArchiveSupplierCommand("sup-1"))).rejects.toThrow(
      /RF-2000-0004/,
    );
    expect(world.suppliers.rows.get("sup-1")?.status).toBe("active");
  });
});
