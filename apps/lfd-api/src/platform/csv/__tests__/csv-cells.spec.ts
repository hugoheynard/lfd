import { CSV_BOM, CSV_SEPARATOR, csvEuros, csvQuoted } from "../csv-cells.js";
import { parseCsv } from "../csv-table.js";

describe("csv-cells — les cellules des tableurs", () => {
  it("écrit les centimes à la virgule, signe compris", () => {
    expect(csvEuros(151_648)).toBe("1516,48");
    expect(csvEuros(-1_250)).toBe("-12,50");
    expect(csvEuros(5)).toBe("0,05");
  });

  it("cite tout et double les guillemets", () => {
    expect(csvQuoted('Café "Le Zinc"; Lyon')).toBe('"Café ""Le Zinc""; Lyon"');
  });

  it.each(["=SOMME(A1:A9)", "+33 6 12", "-1+cmd|' /C calc'!A0", "@SUM(1)"])(
    "neutralise une cellule qui commence comme une formule : %s",
    (value) => {
      expect(csvQuoted(value)).toBe(`"'${value.replace(/"/gu, '""')}"`);
    },
  );

  it("ne neutralise pas un nombre écrit en texte : « -12,50 » reste un montant", () => {
    expect(csvQuoted("-12,50")).toBe('"-12,50"');
    expect(csvQuoted("+5,5")).toBe('"+5,5"');
    expect(csvQuoted("-3")).toBe('"-3"');
  });

  it("garde le BOM en séquence UTF-8", () => {
    expect(CSV_BOM.charCodeAt(0)).toBe(0xfeff);
  });
});

describe("csv-cells : les bornes des montants", () => {
  it.each([
    [0, "0,00"],
    [1, "0,01"],
    [99, "0,99"],
    [100, "1,00"],
    [-1, "-0,01"],
    [-100, "-1,00"],
    [2_147_483_647, "21474836,47"],
  ])("écrit %s centimes comme %s", (cents, expected) => {
    expect(csvEuros(cents)).toBe(expected);
  });

  it("n'écrit jamais « -0,00 » pour zéro", () => {
    expect(csvEuros(-0)).toBe("0,00");
  });
});

describe("csv-cells : ce qu'on écrit, on le relit", () => {
  // Le tableur du comptable et notre lecteur d'import s'entendent sur les
  // guillemets, le point-virgule et les retours à la ligne d'une cellule.
  it("une ligne de cellules citées se relit à l'identique", () => {
    const cells = ['Café "Le Zinc"; Lyon', "deux\nlignes", "", "é", "12,50"];
    const line = cells.map(csvQuoted).join(CSV_SEPARATOR);
    expect(parseCsv(`${line}\n${line}\n`).records.map((record) => record.cells)).toEqual([
      cells,
      cells,
    ]);
  });

  it("une cellule neutralisée se relit avec son apostrophe, pas sans", () => {
    expect(parseCsv(csvQuoted("=1+1")).records[0]?.cells).toEqual(["'=1+1"]);
  });

  it("la cellule vide reste citée : elle ne décale pas la ligne", () => {
    expect(csvQuoted("")).toBe('""');
  });
});
