import { z, type ZodType } from "zod";

import { dayFilter, flagFilter, idFilter, inlineFilter, instantFilter } from "../query-filters.js";
import { InvalidPayloadError, ZodPublicQuery, ZodQuery } from "../zod-body.pipe.js";

const read = <T>(schema: ZodType<T>, value: unknown): T => new ZodQuery(schema).transform(value);

describe("les filtres d'une route", () => {
  const filters = z.strictObject({ companyId: idFilter.optional(), overdue: flagFilter });

  it("rend les filtres posés, et le défaut des absents", () => {
    expect(read(filters, { companyId: " c_1 " })).toEqual({ companyId: "c_1", overdue: false });
    expect(read(filters, {})).toEqual({ overdue: false });
  });

  it("refuse un filtre mal orthographié, en citant ceux qui sont admis", () => {
    expect(() => read(filters, { companyID: "c_1" })).toThrow(
      "filtre inconnu : companyID (admis : companyId, overdue)",
    );
  });

  it("le refuse même si le schéma l'ignorerait, raffiné ou transformé compris", () => {
    const loose = z.object({ page: z.string().optional() });
    const refusal = "filtre inconnu : pge (admis : page)";

    expect(() => read(loose, { pge: "2" })).toThrow(refusal);
    expect(() =>
      read(
        loose.refine(() => true),
        { pge: "2" },
      ),
    ).toThrow(refusal);
    expect(() =>
      read(
        loose.transform(({ page }) => page),
        { pge: "2" },
      ),
    ).toThrow(refusal);
  });

  it("ignore un paramètre en trop sur une route publique, et y valide les valeurs", () => {
    const publicRead = new ZodPublicQuery(z.object({ day: dayFilter }));

    expect(publicRead.transform({ day: "2026-12-16", utm: "x" })).toEqual({ day: "2026-12-16" });
    expect(() => publicRead.transform({ day: "demain" })).toThrow("day : jour attendu");
  });

  it("nomme le filtre fautif", () => {
    expect(() => read(filters, { overdue: "1" })).toThrow("overdue : `true` ou `false` attendu");
  });

  it.each([[""], ["   "], [["a", "b"]]])("refuse l'identifiant %j", (companyId) => {
    expect(() => read(filters, { companyId })).toThrow(InvalidPayloadError);
  });

  it("dit ce qui manque quand un filtre obligatoire est absent", () => {
    expect(() => read(z.strictObject({ companyId: idFilter }), {})).toThrow(
      "companyId : identifiant attendu",
    );
  });
});

describe("ZodQuery sur un filtre nommé", () => {
  it("cite le nom donné au décorateur", () => {
    expect(() => new ZodQuery(dayFilter).transform("hier", { data: "jour" })).toThrow(
      "jour : jour attendu",
    );
  });
});

describe("les valeurs", () => {
  it("lit un drapeau sur sa valeur, jamais sur sa présence", () => {
    expect(read(flagFilter, "true")).toBe(true);
    expect(read(flagFilter, "false")).toBe(false);
    expect(read(inlineFilter, "1")).toBe(true);
    expect(read(inlineFilter, "0")).toBe(false);
    expect(read(inlineFilter, undefined)).toBe(false);
  });

  it("refuse un jour qui n'existe pas", () => {
    expect(read(dayFilter, "2028-02-29")).toBe("2028-02-29");
    expect(() => read(dayFilter, "2026-02-30")).toThrow("AAAA-MM-JJ");
    expect(() => read(dayFilter, "2026-02-01T00:00:00Z")).toThrow("AAAA-MM-JJ");
  });

  it("accepte un instant en UTC ou décalé, et refuse un jour nu", () => {
    expect(read(instantFilter, "2026-01-31T23:00:00.000Z")).toBe("2026-01-31T23:00:00.000Z");
    expect(read(instantFilter, "2026-02-01T00:00:00+01:00")).toBe("2026-02-01T00:00:00+01:00");
    expect(() => read(instantFilter, "2026-02-01")).toThrow("format ISO");
  });
});
