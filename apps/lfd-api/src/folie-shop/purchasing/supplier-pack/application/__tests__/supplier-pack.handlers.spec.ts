import {
  purchasingWorld,
  type PurchasingWorld,
} from "../../../purchase-order/application/__tests__/purchasing-doubles.js";
import { UnknownSkuError } from "../../../shared/domain/purchasing-shared-errors.js";
import { declaredSupplier } from "../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import { SupplierNotFoundError } from "../../../supplier/domain/errors/supplier-errors.js";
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
