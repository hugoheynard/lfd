import { UnknownCurrencyError } from "../../../../shared/domain/purchasing-shared-errors.js";
import {
  InvalidLeadDaysError,
  InvalidSupplierContactError,
  InvalidSupplierCountryError,
  InvalidSupplierNameError,
  SupplierArchivedError,
  SupplierHasOpenOrdersError,
} from "../../errors/supplier-errors.js";
import { Supplier } from "../supplier.js";
import { declaredSupplier, supplierDetails } from "./supplier-fixtures.js";

describe("Supplier.declare", () => {
  it("range les valeurs nettoyées, en service", () => {
    const supplier = Supplier.declare({
      id: "s1",
      ...supplierDetails({
        name: "  Atelier Porto ",
        countryCode: "pt",
        currencyCode: "eur",
        contact: "  ",
      }),
    });
    expect(supplier.toPersistence()).toEqual({
      id: "s1",
      name: "Atelier Porto",
      countryCode: "PT",
      contact: null,
      currencyCode: "EUR",
      manufacturingLeadDays: 30,
      transitLeadDays: 40,
      status: "active",
    });
  });

  it("additionne les délais de fabrication et de transport", () => {
    expect(declaredSupplier().leadDays).toBe(70);
  });

  it.each([
    ["un nom vide", { name: "   " }, InvalidSupplierNameError],
    ["un nom trop long", { name: "x".repeat(121) }, InvalidSupplierNameError],
    ["un pays hors de la norme", { countryCode: "UK" }, InvalidSupplierCountryError],
    ["une devise inconnue", { currencyCode: "XYZ" }, UnknownCurrencyError],
    ["un contact trop long", { contact: "x".repeat(301) }, InvalidSupplierContactError],
    ["un délai négatif", { manufacturingLeadDays: -1 }, InvalidLeadDaysError],
    ["un délai fractionnaire", { transitLeadDays: 1.5 }, InvalidLeadDaysError],
    ["un délai de plus d'un an", { transitLeadDays: 366 }, InvalidLeadDaysError],
  ])("refuse %s", (_case, overrides, error) => {
    expect(() => Supplier.declare({ id: "s1", ...supplierDetails(overrides) })).toThrow(error);
  });
});

describe("Supplier.changeDetails", () => {
  it("rend faux quand rien ne change", () => {
    const supplier = declaredSupplier();
    expect(supplier.changeDetails(supplierDetails())).toBe(false);
  });

  it("corrige la devise et les délais", () => {
    const supplier = declaredSupplier();
    expect(
      supplier.changeDetails(supplierDetails({ currencyCode: "CNY", transitLeadDays: 10 })),
    ).toBe(true);
    expect(supplier.currency.code).toBe("CNY");
    expect(supplier.leadDays).toBe(40);
  });
});

describe("Supplier.archive", () => {
  it("refuse tant qu'une commande est ouverte, et nomme les commandes", () => {
    const supplier = declaredSupplier();
    expect(() => supplier.archive(["PO-2030-0001", "PO-2030-0004"])).toThrow(
      /PO-2030-0001, PO-2030-0004/,
    );
    expect(() => supplier.archive(["PO-2030-0001"])).toThrow(SupplierHasOpenOrdersError);
    expect(supplier.status).toBe("active");
  });

  it("archive, puis ne fait plus rien ; restaurer le remet en service", () => {
    const supplier = declaredSupplier();
    expect(supplier.archive([])).toBe(true);
    expect(supplier.archive(["PO-2030-0001"])).toBe(false);
    expect(() => supplier.assertActive()).toThrow(SupplierArchivedError);
    expect(supplier.restore()).toBe(true);
    expect(supplier.restore()).toBe(false);
    expect(() => supplier.assertActive()).not.toThrow();
  });
});

describe("Supplier.rehydrate", () => {
  it("rend l'instantané qu'on lui donne", () => {
    const snapshot = { ...declaredSupplier().toPersistence(), status: "archived" as const };
    expect(Supplier.rehydrate(snapshot).toPersistence()).toEqual(snapshot);
  });
});
