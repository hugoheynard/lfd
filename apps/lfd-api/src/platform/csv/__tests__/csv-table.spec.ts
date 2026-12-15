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

describe("parseCsv : les cas d'un vrai export", () => {
  it("rend une cellule entre guillemets vide comme un champ vide, pas comme un guillemet", () => {
    expect(cells('a,b\n"",x\ny,""')).toEqual([
      ["a", "b"],
      ["", "x"],
      ["y", ""],
    ]);
  });

  // Les tableurs écrivent `;;;` pour une ligne que l'on a vidée : ce n'est pas
  // un enregistrement, et son numéro compte quand même.
  it("saute une ligne de séparateurs seuls, ou de blancs, et garde les numéros", () => {
    const { records } = parseCsv("a;b\n;;\n   ;  \n1;2");
    expect(records.map(({ line, cells: row }) => [line, row])).toEqual([
      [1, ["a", "b"]],
      [4, ["1", "2"]],
    ]);
  });

  it("lit un dernier enregistrement sans fin de ligne, et des fins de ligne mélangées", () => {
    expect(cells("a;b\r\n1;2\r3;4\n5;6")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
      ["5", "6"],
    ]);
  });

  it("devine le séparateur sur la première ligne remplie, après des lignes vides", () => {
    expect(cells("\n\n  \na;b\n1;2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("devine le point-virgule d'un export entièrement entre guillemets", () => {
    expect(cells('"Carton";"SKU";"QTY"\n"C1";"MUG";"5"')).toEqual([
      ["Carton", "SKU", "QTY"],
      ["C1", "MUG", "5"],
    ]);
  });

  it("à égalité de séparateurs, ou quand il n'y en a aucun, prend la virgule", () => {
    expect(cells("a,b;c\n1,2;3")).toEqual([
      ["a", "b;c"],
      ["1", "2;3"],
    ]);
    expect(cells("seule\nautre")).toEqual([["seule"], ["autre"]]);
  });

  it("garde une tabulation et un point-virgule entre guillemets, séparateur tabulation", () => {
    expect(cells('a\tb\n"x\ty;z"\t2')).toEqual([
      ["a", "b"],
      ["x\ty;z", "2"],
    ]);
  });

  it("n'oublie pas un champ vide en fin de ligne, ni en début", () => {
    expect(cells("a;b;c\n;2;\n1;;")).toEqual([
      ["a", "b", "c"],
      ["", "2", ""],
      ["1", "", ""],
    ]);
  });

  it("garde l'espace d'un champ tel quel : c'est à celui qui lit de nettoyer", () => {
    expect(cells("a;b\n x ;y ")).toEqual([
      ["a", "b"],
      [" x ", "y "],
    ]);
  });

  it("le guillemet jamais refermé garde le reste du fichier dans sa cellule et le signale", () => {
    const table = parseCsv('a,b\n1,"2\n3,4\n');
    expect(table.unterminated).toBe(true);
    expect(table.records).toHaveLength(2);
  });

  it("un fichier de blancs seuls n'a pas d'enregistrement", () => {
    expect(parseCsv("  \n\r\n \t \n")).toEqual({ records: [], unterminated: false });
  });
});

describe("decodeCsv : les octets d'un tableur", () => {
  it("rend une chaîne vide pour aucun octet", () => {
    expect(decodeCsv(new Uint8Array())).toBe("");
  });

  it("garde l'accent d'un fichier UTF-8, avec ou sans BOM", () => {
    expect(decodeCsv(Buffer.from("Qté;N°\n", "utf8"))).toBe("Qté;N°\n");
    expect(decodeCsv(Buffer.from("\uFEFFQté\n", "utf8"))).toBe("Qté\n");
  });

  it("lit l'euro et l'apostrophe typographique de Windows-1252", () => {
    expect(decodeCsv(Uint8Array.from([0x80, 0x92]))).toBe("€’");
  });

  it("un BOM ne fait pas entrer ses guillemets dans l'en-tête une fois décodé", () => {
    const bytes = Buffer.from('\uFEFF"CTN";"SKU"\n"C1";"MUG"', "utf8");
    expect(parseCsv(decodeCsv(bytes)).records[0]?.cells).toEqual(["CTN", "SKU"]);
  });
});
