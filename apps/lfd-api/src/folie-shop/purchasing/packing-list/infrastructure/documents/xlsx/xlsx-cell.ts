import type { CellValue } from "exceljs";

/** Ce qu'une cellule porte, en texte, et pourquoi on ne peut pas s'y fier ; `null` : on peut. */
export interface CellReading {
  readonly text: string;
  readonly fault: string | null;
}

const EMPTY: CellReading = { text: "", fault: null };

/** Excel ne garde que quinze chiffres significatifs : au-delà, il a écrit des zéros. */
const EXCEL_DIGITS = 15;
const EXCEL_EXACT_MAX = 10 ** EXCEL_DIGITS;

/** Le texte d'une cellule. Une formule vaut le résultat qu'Excel a enregistré : rien ne s'évalue ici. */
export function cellReading(value: CellValue): CellReading {
  if (value === null || value === undefined) {
    return EMPTY;
  }
  if (typeof value === "number") {
    return numberReading(value);
  }
  if (typeof value === "string") {
    return plain(value);
  }
  if (typeof value === "boolean") {
    return plain(value ? "VRAI" : "FAUX");
  }
  return value instanceof Date ? dateReading(value) : objectReading(value);
}

function objectReading(value: Exclude<CellValue, string | number | boolean | Date | null>) {
  if (value === undefined) {
    return EMPTY;
  }
  if ("error" in value) {
    return {
      text: value.error,
      fault: `La cellule porte une erreur Excel (${value.error}) : écrivez la bonne valeur.`,
    };
  }
  if ("richText" in value) {
    return plain(value.richText.map(({ text }) => text).join(""));
  }
  if ("hyperlink" in value) {
    return plain(value.text);
  }
  return value.result === undefined
    ? {
        text: "",
        fault:
          "La formule de cette cellule n'a pas de résultat enregistré : écrivez la valeur, ou ouvrez le fichier dans Excel et enregistrez-le.",
      }
    : cellReading(value.result);
}

/** Un retour à la ligne ou une espace insécable dans une cellule n'est qu'une espace. */
function plain(value: string): CellReading {
  return { text: value.replace(/\s+/gu, " ").trim(), fault: null };
}

/** Tous les chiffres, jamais « 3,76E+12 » ; un reste de calcul (11,999999999999998) s'arrondit comme Excel l'affiche. */
function numberReading(value: number): CellReading {
  if (!Number.isFinite(value)) {
    return { text: "?", fault: "Le nombre de cette cellule ne se lit pas : écrivez-le." };
  }
  if (Math.abs(value) >= EXCEL_EXACT_MAX) {
    return {
      text:
        Math.abs(value) < Number.MAX_SAFE_INTEGER ? String(value) : value.toPrecision(EXCEL_DIGITS),
      fault:
        "Excel a arrondi ce nombre de plus de quinze chiffres : recopiez-le depuis l'étiquette ou le document du fournisseur.",
    };
  }
  return { text: String(Number(value.toPrecision(EXCEL_DIGITS))), fault: null };
}

/** Une date n'est jamais un carton, un code ni des pièces : c'est « 6-8 » ou « 1-5 » qu'Excel a transformé. */
function dateReading(value: Date): CellReading {
  if (Number.isNaN(value.getTime())) {
    return { text: "?", fault: "La date de cette cellule ne se lit pas : écrivez la valeur." };
  }
  const [year, month, day] = value.toISOString().slice(0, 10).split("-");
  const text = `${day}/${month}/${year}`;
  return {
    text,
    fault: `Excel a enregistré une date (${text}) : si le fournisseur avait écrit autre chose, comme « 6-8 », écrivez-le.`,
  };
}
