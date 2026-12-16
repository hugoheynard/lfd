import {
  purchasingWorld,
  type PurchasingWorld,
} from "../../../purchase-order/application/__tests__/purchasing-doubles.js";
import {
  DiscontinuedSkuError,
  UnknownSkuError,
} from "../../../shared/domain/purchasing-shared-errors.js";
import { declaredSupplier } from "../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import {
  SupplierArchivedError,
  SupplierNotFoundError,
} from "../../../supplier/domain/errors/supplier-errors.js";
import { SupplierPackNotFoundError } from "../../domain/errors/supplier-pack-errors.js";
import {
  ArchiveSupplierPackCommand,
  ArchiveSupplierPackHandler,
} from "../archive-supplier-pack.js";
import {
  DeclareSupplierPackCommand,
  DeclareSupplierPackHandler,
  type DeclareSupplierPackPayload,
} from "../declare-supplier-pack.js";

const declare = (w: PurchasingWorld) =>
  new DeclareSupplierPackHandler(
    w.packs,
    w.suppliers,
    w.catalogue,
    w.journal,
    w.uow,
    w.ids,
    w.intents,
  );
const archive = (w: PurchasingWorld) =>
  new ArchiveSupplierPackHandler(w.packs, w.suppliers, w.journal, w.uow);

const PAYLOAD: DeclareSupplierPackPayload = {
  supplierId: "sup-1",
  reference: "UNI-MUG-12",
  barcode: null,
  lines: [{ sku: "MUG", pieces: 12 }],
};

function world(): PurchasingWorld {
  const w = purchasingWorld();
  w.suppliers.seed(declaredSupplier());
  w.catalogue.active.add("MUG");
  return w;
}

describe("DeclareSupplierPackHandler", () => {
  it("déclare le carton, et journalise son contenu figé", async () => {
    const w = world();
    const id = await declare(w).execute(new DeclareSupplierPackCommand(PAYLOAD, "staff-1", "k1"));
    expect(w.packs.rows.get(id)).toMatchObject({
      reference: "UNI-MUG-12",
      lines: [{ sku: "MUG", pieces: 12 }],
    });
    expect(w.journal.facts[0]).toMatchObject({
      type: "folie_shop_supplier_pack.declared",
      payload: { supplier: "Atelier Ningbo", lines: [{ sku: "MUG", pieces: 12 }] },
    });
  });

  it("lit chaque SKU au catalogue, et refuse un SKU inconnu", async () => {
    const w = world();
    await expect(
      declare(w).execute(
        new DeclareSupplierPackCommand(
          { ...PAYLOAD, lines: [{ sku: "INCONNU", pieces: 1 }] },
          "s",
          "k1",
        ),
      ),
    ).rejects.toThrow(UnknownSkuError);
    expect(w.catalogue.asked).toEqual([["INCONNU"]]);
    expect(w.packs.rows.size).toBe(0);
  });

  it("rend 404 pour un fournisseur inconnu", async () => {
    const w = world();
    await expect(
      declare(w).execute(
        new DeclareSupplierPackCommand({ ...PAYLOAD, supplierId: "x" }, "s", "k1"),
      ),
    ).rejects.toThrow(SupplierNotFoundError);
  });
});

describe("ArchiveSupplierPackHandler", () => {
  it("archive une fois et journalise une fois", async () => {
    const w = world();
    const id = await declare(w).execute(new DeclareSupplierPackCommand(PAYLOAD, "staff-1", "k1"));
    await archive(w).execute(new ArchiveSupplierPackCommand(id));
    await archive(w).execute(new ArchiveSupplierPackCommand(id));
    expect(w.packs.rows.get(id)?.status).toBe("archived");
    expect(w.journal.types()).toEqual([
      "folie_shop_supplier_pack.declared",
      "folie_shop_supplier_pack.archived",
    ]);
  });
});

describe("les refus de DeclareSupplierPackHandler n'écrivent rien", () => {
  it("refuse un SKU arrêté : ni carton, ni trace", async () => {
    const w = world();
    w.catalogue.discontinued.add("OLD");
    await expect(
      declare(w).execute(
        new DeclareSupplierPackCommand(
          { ...PAYLOAD, lines: [{ sku: "OLD", pieces: 1 }] },
          "s",
          "k1",
        ),
      ),
    ).rejects.toBeInstanceOf(DiscontinuedSkuError);
    expect(w.packs.rows.size).toBe(0);
    expect(w.journal.types()).toEqual([]);
  });

  it("refuse le carton d'un fournisseur archivé : ni carton, ni trace", async () => {
    const w = purchasingWorld();
    const archived = declaredSupplier();
    archived.archive([], [], []);
    w.suppliers.seed(archived);
    w.catalogue.active.add("MUG");
    await expect(
      declare(w).execute(new DeclareSupplierPackCommand(PAYLOAD, "staff-1", "k1")),
    ).rejects.toBeInstanceOf(SupplierArchivedError);
    expect(w.packs.rows.size).toBe(0);
    expect(w.journal.types()).toEqual([]);
  });

  it("lit au catalogue le SKU nettoyé, et range le SKU nettoyé", async () => {
    const w = world();
    const id = await declare(w).execute(
      new DeclareSupplierPackCommand(
        { ...PAYLOAD, lines: [{ sku: " MUG ", pieces: 12 }] },
        "s",
        "k1",
      ),
    );
    expect(w.catalogue.asked).toEqual([["MUG"]]);
    expect(w.packs.rows.get(id)?.lines).toEqual([{ sku: "MUG", pieces: 12 }]);
  });

  it("le double clic, même clé d'intention, ne déclare qu'un carton et ne trace qu'une fois", async () => {
    const w = world();
    const command = new DeclareSupplierPackCommand(PAYLOAD, "staff-1", "k1");
    const first = await declare(w).execute(command);
    expect(await declare(w).execute(command)).toBe(first);
    expect(w.packs.rows.size).toBe(1);
    expect(w.journal.types()).toEqual(["folie_shop_supplier_pack.declared"]);
  });
});

describe("ArchiveSupplierPackHandler, les cas qui ne tracent pas", () => {
  it("rend 404 pour un carton inconnu, sans rien tracer", async () => {
    const w = world();
    await expect(archive(w).execute(new ArchiveSupplierPackCommand("x"))).rejects.toBeInstanceOf(
      SupplierPackNotFoundError,
    );
    expect(w.journal.types()).toEqual([]);
  });

  it("garde le contenu du carton en l'archivant, et nomme le fournisseur au journal", async () => {
    const w = world();
    const id = await declare(w).execute(new DeclareSupplierPackCommand(PAYLOAD, "staff-1", "k1"));
    await archive(w).execute(new ArchiveSupplierPackCommand(id));
    expect(w.packs.rows.get(id)?.lines).toEqual([{ sku: "MUG", pieces: 12 }]);
    expect(w.journal.facts[1]?.payload).toMatchObject({ supplier: "Atelier Ningbo" });
  });
});
