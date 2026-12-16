import type { Worksheet } from "exceljs";

import { InvalidPackingListLayoutError } from "../../domain/errors/packing-list-errors.js";
import { workbookBytes } from "../../infrastructure/documents/__tests__/workbook-fixtures.js";
import { ImportPackingListCommand } from "../import-packing-list.js";
import { COLUMNS, packingListWorld, submission } from "./packing-list-doubles.js";

/** Un logo et une adresse, les en-têtes en ligne 4, un carton fusionné, une seconde feuille. */
const supplierWorkbook = () =>
  workbookBytes((cover, workbook) => {
    cover.addRow(["Ningbo Textile Co., packing list"]);
    cover.addRow(["Voir la feuille suivante"]);
    fill(workbook.addWorksheet("Cartons"));
  });

function fill(sheet: Worksheet): void {
  sheet.getCell("A1").value = "Ningbo Textile Co.";
  sheet.getRow(4).values = ["CTN", "SKU", "QTY"];
  sheet.getRow(5).values = [1, "MUG", { formula: "5*14", result: 70 }];
  sheet.getRow(6).values = [null, "TEE-S", 20];
  sheet.mergeCells("A5:A6");
}

const command = (more: Parameters<typeof submission>[1]) =>
  new ImportPackingListCommand(submission("", more), "staff-1", "k-1");

describe("Un classeur Excel, sur le chemin du CSV", () => {
  it("lit la feuille et la ligne d'en-têtes désignées, et garde le fichier sous son type", async () => {
    const w = packingListWorld();
    const bytes = await supplierWorkbook();
    const id = await w.handler.execute(
      command({ bytes, fileName: "liste.csv", sheet: "Cartons", headerLine: 4 }),
    );
    expect(w.lists.lists[0]?.toPersistence().cartons).toMatchObject([{ number: "1" }]);
    expect(w.lists.lists[0]?.pieces).toBe(90);
    expect(w.bucket.objects.get(`folie-shop/packing-lists/${id}.xlsx`)).toEqual({
      bytes,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  });

  it("des colonnes retenues étrangères à ce fichier se redésignent, et l'import les refuse", async () => {
    const w = packingListWorld();
    await w.handler.execute(
      new ImportPackingListCommand(
        submission("Box;SKU;QTY\nC1;MUG;1\n", { columns: { ...COLUMNS, carton: "Box" } }),
        "staff-1",
        "k-0",
      ),
    );
    const more = { bytes: await supplierWorkbook(), sheet: "Cartons", columns: null };
    const { layout, misfit, source, rows } = await w.analyser.analyse(submission("", more));
    expect(layout).toBeNull();
    expect(misfit?.message).toContain("« Box »");
    expect(source).toMatchObject({ headerLine: 4, headers: ["CTN", "SKU", "QTY"] });
    expect(rows).toEqual([]);
    await expect(w.handler.execute(command(more))).rejects.toBeInstanceOf(
      InvalidPackingListLayoutError,
    );
    expect(w.lists.lists).toHaveLength(1);
  });
});
