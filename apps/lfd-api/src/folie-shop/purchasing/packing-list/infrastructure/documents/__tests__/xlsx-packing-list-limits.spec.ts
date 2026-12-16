import { strToU8, zipSync } from "fflate";

import { UnreadablePackingListError } from "../../../domain/errors/packing-list-errors.js";
import { documentReader, rewritten, SHEET, workbookBytes } from "./workbook-fixtures.js";

const MEGABYTE = 1_048_576;

const small = () =>
  workbookBytes((sheet) => {
    sheet.addRows([
      ["CTN", "SKU"],
      ["C1", "A"],
    ]);
  });

/** Le refus, dans ses mots ; un autre échec que celui du domaine fait rougir le test. */
async function refusal(bytes: Buffer): Promise<string> {
  const error: unknown = await documentReader()
    .read(bytes, null)
    .catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(UnreadablePackingListError);
  return error instanceof Error ? error.message : "";
}

const inSheet = async (change: (xml: string) => string) => rewritten(await small(), SHEET, change);

describe("Un fichier qui n'est pas un classeur lisible", () => {
  const compound = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);

  it.each([
    ["l'ancien format", compound, /ancien format.*\.xlsx/u],
    [
      "un mot de passe",
      Buffer.concat([compound, Buffer.from("EncryptedPackage", "utf16le")]),
      /mot de passe/u,
    ],
    [
      "un autre zip",
      Buffer.from(zipSync({ "word/document.xml": strToU8("<w/>") })),
      /pas un class/u,
    ],
    ["un .xlsb", Buffer.from(zipSync({ "xl/workbook.bin": strToU8("x") })), /\.xlsb/u],
    ["des macros", Buffer.from(zipSync({ "xl/vbaProject.bin": strToU8("x") })), /macros/u],
    ["une tête de zip seule", Buffer.from([0x50, 0x4b, 3, 4, 0]), /abîmé/u],
    [
      "trop lourd",
      Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(5 * MEGABYTE)]),
      /5 Mo/u,
    ],
  ])("refuse %s, avec le geste", async (_case, bytes, message) => {
    expect(await refusal(bytes)).toMatch(message);
  });

  it("refuse un classeur coupé ou dont le XML est cassé", async () => {
    const bytes = await small();
    await refusal(bytes.subarray(0, bytes.length / 3));
    const broken = await inSheet((xml) => xml.replace("</sheetData>", "<"));
    expect(await refusal(broken)).toMatch(/abîmé/u);
    expect(await refusal(rewritten(bytes, SHEET, () => "pas du XML"))).toMatch(/n'est remplie/u);
  });
});

describe("Un classeur hostile se refuse vite, avant d'être bâti", () => {
  it("une bombe zip : 200 Mo de zéros, arrêtée à la borne", async () => {
    const bomb = Buffer.from(
      zipSync({
        "xl/workbook.xml": strToU8("<workbook/>"),
        "xl/sharedStrings.xml": new Uint8Array(200 * MEGABYTE),
      }),
    );
    expect(bomb.length).toBeLessThan(MEGABYTE);
    const before = process.memoryUsage().arrayBuffers;
    expect(await refusal(bomb)).toMatch(/trop gros/u);
    expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(64 * MEGABYTE);
  });

  it("ne déroule ni fusion, ni liste déroulante, ni nom défini de la feuille entière", async () => {
    const whole = "A1:XFD1048576";
    const bytes = rewritten(
      await inSheet((xml) =>
        xml.replace(
          "</sheetData>",
          `</sheetData><mergeCells count="1"><mergeCell ref="${whole}"/></mergeCells><dataValidations count="1"><dataValidation type="list" sqref="${whole}"><formula1>"a"</formula1></dataValidation></dataValidations>`,
        ),
      ),
      "xl/workbook.xml",
      (xml) =>
        xml.replace(
          "</sheets>",
          `</sheets><definedNames><definedName name="_xlnm.Print_Area">Packing!$A$1:$XFD$1048576</definedName></definedNames>`,
        ),
    );
    expect((await documentReader().read(bytes, null)).records).toHaveLength(2);
  });

  it.each([
    ["une ligne hors d'Excel", '<row r="99999999"/>', /abîmé/u],
    ["un numéro caché dans un autre attribut", `<row x=" r='3'" r="4294967295"/>`, /abîmé/u],
    ["une balise qui échappe au comptage", '<row r="3" x=a/>', /abîmé/u],
    [
      "une cellule au bout du monde",
      '<row r="3"><c r="XFD3"><v>1</v></c></row>',
      /dernière colonne/u,
    ],
    ["trop de lignes", '<row r="3"/>'.repeat(20_000), /20000 lignes/u],
    ["trop de cellules", `<row r="3">${'<c r="A3"/>'.repeat(200_000)}</row>`, /200000 cellules/u],
  ])("refuse %s", async (_case, extra, message) => {
    const bytes = await inSheet((xml) => xml.replace("</sheetData>", `${extra}</sheetData>`));
    expect(await refusal(bytes)).toMatch(message);
  });

  it("compte un texte partagé autant de fois qu'il sert", async () => {
    const long = "x".repeat(100_000);
    const rows = Array.from({ length: 60 }, (_, index) => index + 3).map(
      (line) => `<row r="${line}"><c r="A${line}" t="s"><v>0</v></c></row>`,
    );
    const used = rewritten(
      await inSheet((xml) => xml.replace("</sheetData>", `${rows.join("")}</sheetData>`)),
      "xl/sharedStrings.xml",
      (xml) => xml.replace("<t>CTN</t>", `<t>${long}</t>`),
    );
    expect(await refusal(used)).toMatch(/trop de texte/u);
  });

  it("refuse une entité déclarée par le fichier, au lieu de la dérouler", async () => {
    const bytes = rewritten(await small(), "xl/sharedStrings.xml", (xml) =>
      xml
        .replace("<sst", '<!DOCTYPE sst [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]><sst')
        .replace("<t>CTN</t>", "<t>&b;</t>"),
    );
    await refusal(bytes);
  });
});
