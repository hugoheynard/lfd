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
    expect(() => supplier.archive(["PO-2030-0001", "PO-2030-0004"], [], [])).toThrow(
      /PO-2030-0001, PO-2030-0004/,
    );
    expect(() => supplier.archive(["PO-2030-0001"], [], [])).toThrow(SupplierHasOpenOrdersError);
    expect(supplier.status).toBe("active");
  });

  it("archive, puis ne fait plus rien ; restaurer le remet en service", () => {
    const supplier = declaredSupplier();
    expect(supplier.archive([], [], [])).toBe(true);
    expect(supplier.archive(["PO-2030-0001"], [], [])).toBe(false);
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

describe("les bornes d'un fournisseur", () => {
  // La colonne tient 120 caractères, le contact 300 et le délai 365 jours :
  // la dernière valeur permise passe, la suivante est refusée (refus ci-dessus).
  it("accepte la dernière valeur permise de chaque champ", () => {
    const supplier = declaredSupplier("s1", {
      name: "x".repeat(120),
      contact: "y".repeat(300),
      manufacturingLeadDays: 365,
      transitLeadDays: 365,
    });
    expect(supplier.name).toHaveLength(120);
    expect(supplier.leadDays).toBe(730);
  });

  // Un fournisseur sans délai est livré le jour même : zéro est une valeur, pas une absence.
  it("accepte des délais nuls", () => {
    expect(declaredSupplier("s1", { manufacturingLeadDays: 0, transitLeadDays: 0 }).leadDays).toBe(
      0,
    );
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])("refuse le délai %s", (days) => {
    expect(() => declaredSupplier("s1", { manufacturingLeadDays: days })).toThrow(
      InvalidLeadDaysError,
    );
  });

  it.each(["toString", "__proto__", "FRA", ""])("refuse le pays « %s »", (code) => {
    expect(() => declaredSupplier("s1", { countryCode: code })).toThrow(
      InvalidSupplierCountryError,
    );
  });

  it("garde la taille du nom APRÈS nettoyage : 120 caractères entourés d'espaces passent", () => {
    expect(declaredSupplier("s1", { name: ` ${"x".repeat(120)} ` }).name).toHaveLength(120);
  });
});

describe("le contact : rien déclaré, effacé, une valeur", () => {
  it("passe d'une valeur à l'absence quand on le vide, et le dit", () => {
    const supplier = declaredSupplier();
    expect(supplier.changeDetails(supplierDetails({ contact: "" }))).toBe(true);
    expect(supplier.toPersistence().contact).toBeNull();
  });

  it("ne change rien quand l'absence est reposée sous une autre forme", () => {
    const supplier = declaredSupplier("s1", { contact: null });
    expect(supplier.changeDetails(supplierDetails({ contact: "   " }))).toBe(false);
    expect(supplier.changeDetails(supplierDetails({ contact: null }))).toBe(false);
  });
});

describe("Supplier.changeDetails, reposé à l'identique sous une autre graphie", () => {
  it("ne change rien quand seuls les espaces, ou la casse du code, diffèrent", () => {
    const supplier = declaredSupplier();
    expect(
      supplier.changeDetails(
        supplierDetails({ name: "  Atelier Ningbo ", countryCode: "cn", currencyCode: "usd" }),
      ),
    ).toBe(false);
  });

  it("garde l'ancien état quand la correction est refusée en route", () => {
    const supplier = declaredSupplier();
    const before = supplier.toPersistence();
    expect(() =>
      supplier.changeDetails(supplierDetails({ name: "Nouveau nom", currencyCode: "XYZ" })),
    ).toThrow(UnknownCurrencyError);
    expect(supplier.toPersistence()).toEqual(before);
  });
});

describe("Supplier.rehydrate revalide", () => {
  it("refuse une ligne rangée dont la devise n'a plus d'exposant connu", () => {
    const snapshot = { ...declaredSupplier().toPersistence(), currencyCode: "XYZ" };
    expect(() => Supplier.rehydrate(snapshot)).toThrow(UnknownCurrencyError);
  });
});
