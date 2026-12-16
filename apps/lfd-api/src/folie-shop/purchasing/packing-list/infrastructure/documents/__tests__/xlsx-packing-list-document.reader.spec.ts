import { workbookBytes, documentReader, rewritten, SHEET } from "./workbook-fixtures.js";

const read = async (bytes: Buffer, sheet: string | null = null) =>
  documentReader().read(bytes, sheet);

/** Les cellules de la première ligne d'un classeur d'une seule ligne, et leurs doutes. */
async function firstRow(bytes: Buffer) {
  const [record] = (await read(bytes)).records;
  return { cells: record?.cells, faults: [...(record?.faults ?? [])] };
}

describe("XlsxPackingListDocumentReader : les cellules", () => {
  it("lit texte, nombre, formule, texte enrichi, lien et booléen", async () => {
    const bytes = await workbookBytes((sheet) => {
      sheet.addRow([
        " CTN\n 1 ",
        12,
        { formula: "B1*2", result: 24 },
        { richText: [{ text: "FS-", font: { bold: true } }, { text: "MUG" }] },
        { text: "FS-TEE", hyperlink: "http://127.0.0.1:1/" },
        true,
        { formula: 'A1&"x"', result: "C-9" },
      ]);
    });
    expect(await firstRow(bytes)).toEqual({
      cells: ["CTN 1", "12", "24", "FS-MUG", "FS-TEE", "VRAI", "C-9"],
      faults: [],
    });
  });

  it("garde chaque chiffre d'un code saisi comme nombre, et n'invente pas le zéro perdu", async () => {
    const bytes = await workbookBytes((sheet) => {
      sheet.addRow([
        3760000000017,
        36000291452,
        99999999999999,
        12.5,
        0.1 * 3 * 10,
        4 * 2.999999999999999,
      ]);
      sheet.getRow(1).numFmt = "0.00E+00";
    });
    expect((await firstRow(bytes)).cells).toEqual([
      "3760000000017",
      "36000291452",
      "99999999999999",
      "12.5",
      "3",
      "12",
    ]);
  });

  it("signale un nombre arrondi par Excel, une erreur, une date, une formule sans résultat", async () => {
    const bytes = await workbookBytes((sheet) => {
      const date = new Date(Date.UTC(2000, 5, 8));
      sheet.addRow([
        Number("340123450000000018"),
        { error: "#N/A" },
        date,
        { formula: "VLOOKUP(A1,Z:Z,1)" },
        { formula: "1/0", result: { error: "#DIV/0!" } },
        "C1",
      ]);
      sheet.getCell("C1").numFmt = "dd/mm/yyyy";
    });
    const { cells, faults } = await firstRow(bytes);
    expect(cells?.slice(1)).toEqual(["#N/A", "08/06/2000", "", "#DIV/0!", "C1"]);
    expect(faults.map(([index]) => index)).toEqual([0, 1, 2, 3, 4]);
    expect(faults.map(([, fault]) => fault).join()).toMatch(/arrondi.*#N\/A.*date.*formule.*#DIV/u);
  });

  // `0 \p\c\s` : `exceljs` lit le « s » comme des secondes, et rendait 12 pièces en date.
  it("ne prend pas une quantité au format « 12 pcs » pour une date", async () => {
    const bytes = await workbookBytes((sheet) => {
      sheet.addRow([12, 30]);
      sheet.getCell("A1").numFmt = "0\\ \\p\\c\\s";
      sheet.getCell("B1").numFmt = '#,##0.00\\ "jours"';
    });
    expect(await firstRow(bytes)).toEqual({ cells: ["12", "30"], faults: [] });
  });

  it("lit les textes écrits dans la cellule, et un texte partagé vide", async () => {
    const bytes = await workbookBytes((sheet) => {
      sheet.addRow(["a", "b"]);
    });
    const inline = rewritten(bytes, SHEET, (xml) =>
      xml.replace(
        /<c r="A1"[^>]*>.*?<\/c>/u,
        '<c r="A1" t="inlineStr"><is><r><t>FS-</t></r><r><t>MUG</t></r></is></c>',
      ),
    );
    expect((await firstRow(inline)).cells).toEqual(["FS-MUG", "b"]);
    const hollow = rewritten(bytes, "xl/sharedStrings.xml", (xml) =>
      xml.replace("<si><t>a</t></si>", "<si/>"),
    );
    expect((await firstRow(hollow)).cells).toEqual(["", "b"]);
  });
});

describe("XlsxPackingListDocumentReader : les lignes et les fusions", () => {
  it("saute les lignes vides sans décaler les numéros", async () => {
    const bytes = await workbookBytes((sheet) => {
      sheet.getCell("A3").value = "CTN";
      sheet.getCell("B3").value = "SKU";
      sheet.getCell("A5").font = { bold: true };
      sheet.getCell("A7").value = "C1";
    });
    const { records } = await read(bytes);
    expect(records.map(({ line }) => line)).toEqual([3, 7]);
  });

  it("recopie un carton fusionné sur ses lignes remplies, et sur elles seules", async () => {
    const bytes = await workbookBytes((sheet) => {
      sheet.addRows([
        ["CTN", "SKU", "QTY"],
        ["C1", "A", 1],
        [null, "B", 2],
        [null, null, null],
        ["C2", "C", 3],
      ]);
      sheet.mergeCells("A2:A4");
    });
    const { records } = await read(bytes);
    expect(records.map(({ line, cells }) => [line, cells[0]])).toEqual([
      [1, "CTN"],
      [2, "C1"],
      [3, "C1"],
      [5, "C2"],
    ]);
    expect(records.map(({ merged }) => [...(merged ?? [])])).toEqual([[], [0], [0], []]);
  });

  it("n'étale pas une fusion à droite : elle écrirait sous un autre en-tête", async () => {
    const bytes = await workbookBytes((sheet) => {
      sheet.addRows([["TOTAL", null, 5]]);
      sheet.mergeCells("A1:B1");
    });
    expect((await firstRow(bytes)).cells).toEqual(["TOTAL", "", "5"]);
  });
});

describe("XlsxPackingListDocumentReader : les feuilles", () => {
  const several = () =>
    workbookBytes((first, workbook) => {
      first.getCell("A1").font = { bold: true };
      workbook.addWorksheet("Liste & cartons").addRow(["deuxième"]);
      workbook.addWorksheet("Caché", { state: "hidden" }).addRow(["masqué"]);
      workbook.addWorksheet("Autre").addRow(["quatrième"]);
    });

  it("prend la première remplie, propose les autres, et lit celle qu'on choisit", async () => {
    const bytes = await several();
    expect(await read(bytes)).toMatchObject({
      format: "xlsx",
      sheets: ["Liste & cartons", "Autre"],
      sheet: "Liste & cartons",
      records: [{ cells: ["deuxième"] }],
    });
    expect((await read(bytes, "Autre")).records[0]?.cells).toEqual(["quatrième"]);
  });

  it("refuse une feuille absente, masquée, et un classeur sans feuille remplie", async () => {
    const bytes = await several();
    await expect(read(bytes, "Caché")).rejects.toThrow(/Liste & cartons, Autre/u);
    const empty = await workbookBytes(() => undefined);
    await expect(read(empty)).rejects.toThrow(/n'est remplie/u);
  });
});
