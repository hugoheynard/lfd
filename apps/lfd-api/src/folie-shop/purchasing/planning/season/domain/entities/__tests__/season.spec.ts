import {
  InvalidReferenceProductsError,
  InvalidSeasonCodeError,
  InvalidSeasonDayError,
  InvalidTargetPiecesError,
  SeasonArchivedError,
  SeasonDaysOutOfOrderError,
  SeasonProductNotFoundError,
  SeasonTooLargeError,
} from "../../errors/season-errors.js";
import { Season } from "../season.js";
import { declaredSeason, line, PE27 } from "./season-fixtures.js";

describe("Une saison", () => {
  it("prend son code en capitales, et se relit à l'identique", () => {
    const season = declaredSeason({ code: " pe27 " });
    expect(season.code).toBe("PE27");
    expect(Season.rehydrate(season.toPersistence()).toPersistence()).toEqual(
      season.toPersistence(),
    );
  });

  it.each(["", "P", "ÉTÉ27", "PE 27", "-PE27", "PRINTEMPS-2027"])(
    "refuse le code « %s »",
    (code) => {
      expect(() => declaredSeason({ code })).toThrow(InvalidSeasonCodeError);
    },
  );

  it.each([
    { buyingTo: "2000-08-31" },
    { salesTo: "2001-01-31", buyingTo: "2001-01-01" },
    { buyingFrom: "2001-02-02", buyingTo: "2001-02-28" },
    { buyingTo: "2001-08-01" },
  ])("refuse des dates qui ne se suivent pas : %j", (days) => {
    expect(() => declaredSeason(days)).toThrow(SeasonDaysOutOfOrderError);
  });

  it.each(["2001-02-30", "01/02/2001", ""])("refuse le jour « %s »", (salesFrom) => {
    expect(() => declaredSeason({ salesFrom })).toThrow(InvalidSeasonDayError);
  });

  it("accepte une vente qui commence pendant les achats, et une saison d'un jour", () => {
    expect(declaredSeason().days.buyingTo > declaredSeason().days.salesFrom).toBe(true);
    const day = "2001-02-01";
    expect(() =>
      declaredSeason({ buyingFrom: day, buyingTo: day, salesFrom: day, salesTo: day }),
    ).not.toThrow();
  });

  it("tient un produit une seule fois, et dit quand rien ne change", () => {
    const season = declaredSeason();
    expect(season.setProduct(line("p-1", 100))).toBe(true);
    expect(season.setProduct(line("p-1", 100))).toBe(false);
    expect(season.setProduct(line("p-1", 120, true))).toBe(true);
    expect(season.products).toEqual([line("p-1", 120, true)]);
  });

  it.each([0, -1, 1.5, 1_000_001, Number.NaN])("refuse %s pièces visées", (pieces) => {
    expect(() => declaredSeason().setProduct(line("p-1", pieces))).toThrow(
      InvalidTargetPiecesError,
    );
  });

  it.each([[["p-1"]], [["p-2", "p-2"]], [Array.from({ length: 11 }, (_, n) => `r-${String(n)}`)]])(
    "refuse ces références : %j",
    (referenceProductIds) => {
      expect(() => declaredSeason().setProduct({ ...line("p-1"), referenceProductIds })).toThrow(
        InvalidReferenceProductsError,
      );
    },
  );

  it("s'arrête à cinq cents produits, mais en corrige encore un", () => {
    const season = declaredSeason();
    for (let n = 0; n < 500; n += 1) {
      season.setProduct(line(`p-${String(n)}`));
    }
    expect(() => season.setProduct(line("p-500"))).toThrow(SeasonTooLargeError);
    expect(season.setProduct(line("p-0", 5))).toBe(true);
  });

  it("archivée, elle ne change plus ; remise en service, elle change", () => {
    const season = declaredSeason();
    season.setProduct(line("p-1"));
    expect([season.archive(), season.archive()]).toEqual([true, false]);
    for (const gesture of [
      () => season.setProduct(line("p-2")),
      () => season.removeProduct("p-1"),
      () => season.changeDetails({ ...PE27, code: "AH27" }),
    ]) {
      expect(gesture).toThrow(SeasonArchivedError);
    }
    expect([season.restore(), season.restore()]).toEqual([true, false]);
    season.removeProduct("p-1");
    expect(() => season.removeProduct("p-1")).toThrow(SeasonProductNotFoundError);
  });

  it("redire les mêmes dates ne change rien", () => {
    expect(declaredSeason().changeDetails({ ...PE27, code: "pe27" })).toBe(false);
    expect(declaredSeason().changeDetails({ ...PE27, salesTo: "2001-08-31" })).toBe(true);
  });
});
