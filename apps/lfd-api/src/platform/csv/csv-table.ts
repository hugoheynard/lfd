/**
 * **Lire un CSV venu d'ailleurs** : le séparateur se devine, l'encodage aussi,
 * et chaque enregistrement garde le numéro de la ligne où il commence, pour
 * qu'un refus désigne la ligne que la personne voit dans son tableur.
 */

/** Un enregistrement et la ligne du fichier où il commence, à partir de 1. */
export interface CsvRecord {
  readonly line: number;
  readonly cells: readonly string[];
}

export interface CsvTable {
  readonly records: readonly CsvRecord[];
  /** `true` : un guillemet ouvert ne se referme jamais, le fichier est coupé ou abîmé. */
  readonly unterminated: boolean;
}

const SEPARATORS = [",", ";", "\t"] as const;

/**
 * UTF-8 (avec ou sans BOM), sinon Windows-1252, ce qu'un tableur enregistre
 * par défaut sous Windows. Un texte accentué en Windows-1252 n'est presque
 * jamais de l'UTF-8 valide : le premier décodage tranche.
 */
export function decodeCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Lit un CSV RFC 4180 (guillemets doublés, retour à la ligne entre guillemets) ; les lignes vides sautent. */
export function parseCsv(text: string): CsvTable {
  const separator = separatorOf(text);
  const reading = new CsvReading();
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charAt(index);
    const next = text.charAt(index + 1);
    if (reading.quoted) {
      index += reading.insideQuotes(char, next);
    } else if (char === '"' && reading.atFieldStart) {
      reading.quoted = true;
    } else if (char === separator) {
      reading.endField();
    } else if (char === "\n" || char === "\r") {
      index += char === "\r" && next === "\n" ? 1 : 0;
      reading.endRecord();
    } else {
      reading.field += char;
    }
  }
  return reading.finish();
}

/** Le séparateur le plus fréquent de la première ligne remplie, hors guillemets ; la virgule à égalité. */
function separatorOf(text: string): string {
  const firstLine = text.split(/\r\n|\r|\n/u).find((line) => line.trim() !== "") ?? "";
  const bare = firstLine.replace(/"[^"]*"/gu, "");
  const counts = SEPARATORS.map((separator) => bare.split(separator).length);
  return SEPARATORS[counts.indexOf(Math.max(...counts))] ?? SEPARATORS[0];
}

class CsvReading {
  quoted = false;
  field = "";
  private cells: string[] = [];
  private readonly records: CsvRecord[] = [];
  private line = 1;
  private startLine = 1;

  get atFieldStart(): boolean {
    return this.field === "";
  }

  /** Un caractère entre guillemets ; rend combien de caractères de plus ont été lus. */
  insideQuotes(char: string, next: string): number {
    if (char === '"' && next === '"') {
      this.field += '"';
      return 1;
    }
    if (char === '"') {
      this.quoted = false;
      return 0;
    }
    this.line += char === "\n" ? 1 : 0;
    this.field += char;
    return 0;
  }

  endField(): void {
    this.cells.push(this.field);
    this.field = "";
  }

  endRecord(): void {
    this.endField();
    if (this.cells.some((cell) => cell.trim() !== "")) {
      this.records.push({ line: this.startLine, cells: this.cells });
    }
    this.cells = [];
    this.line += 1;
    this.startLine = this.line;
  }

  finish(): CsvTable {
    this.endRecord();
    return { records: this.records, unterminated: this.quoted };
  }
}
