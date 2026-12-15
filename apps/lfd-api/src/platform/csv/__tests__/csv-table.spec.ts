import { decodeCsv, parseCsv } from "../csv-table.js";

const cells = (text: string) => parseCsv(text).records.map((record) => record.cells);

describe("parseCsv", () => {
  it.each([",", ";", "\t"])("devine le séparateur « %s »", (separator) => {
    expect(cells(`a${separator}b\n1${separator}2`)).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("ne compte pas le séparateur entre guillemets pour deviner", () => {
    expect(cells('"a,b,c";d\n1;2')).toEqual([
      ["a,b,c", "d"],
      ["1", "2"],
    ]);
  });

  it("lit guillemets doublés, séparateur et retour à la ligne dans un champ", () => {
    expect(cells('a,b\n"dit ""oui"", net","deux\nlignes"')).toEqual([
      ["a", "b"],
      ['dit "oui", net', "deux\nlignes"],
    ]);
  });

  it("garde un guillemet au milieu d'un champ nu", () => {
    expect(cells('a,b\n12" vinyle,2')).toEqual([
      ["a", "b"],
      ['12" vinyle', "2"],
    ]);
  });

  it("numérote la ligne du fichier, lignes vides et champs sur deux lignes compris", () => {
    const { records } = parseCsv('a,b\r\n\r\n"x\ny",1\r\nz,2\r\n');
    expect(records.map((record) => record.line)).toEqual([1, 3, 5]);
  });

  it("signale un guillemet jamais refermé, et rend un fichier vide sans enregistrement", () => {
    expect(parseCsv('a,"b').unterminated).toBe(true);
    expect(parseCsv("")).toEqual({ records: [], unterminated: false });
  });
});

describe("decodeCsv", () => {
  it("retire le BOM UTF-8", () => {
    expect(decodeCsv(Buffer.from("﻿é", "utf8"))).toBe("é");
  });

  it("retombe sur Windows-1252 quand l'UTF-8 est invalide", () => {
    expect(decodeCsv(Buffer.from([0x4e, 0x6f, 0x69, 0x72, 0xe9]))).toBe("Noiré");
  });
});
