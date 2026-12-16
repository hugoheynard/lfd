import type { ShippableItem } from "../../../shipment/domain/ports/shippable-items.js";
import { UnknownPackingListRowError } from "../errors/packing-list-errors.js";
import type { PackingListColumns } from "../value-objects/packing-list-layout.js";
import type { ArticleIndex } from "./article-index.js";
import type { PackingListRow } from "./read-packing-list.js";

/** Ce que la personne corrige d'une ligne de l'aperçu ; `null` : ce que le fichier dit. */
export interface PackingListCorrection {
  readonly line: number;
  readonly discarded: boolean;
  readonly sku: string | null;
  readonly pieces: number | null;
  readonly carton: string | null;
}

/** Pourquoi une ligne ne se rattache pas. */
export type PackingListProblem =
  | "carton_missing"
  | "pieces_invalid"
  | "article_unknown"
  | "article_ambiguous"
  | "exceeds_order"
  | "cell_unreadable";

/** Des pièces de la ligne imputées à un article de commande. */
export interface Allocation {
  readonly item: ShippableItem;
  readonly pieces: number;
}

export interface MatchedRow {
  readonly row: PackingListRow;
  readonly outcome: "matched" | "discarded" | "problem";
  readonly carton: string;
  readonly pieces: number | null;
  readonly sku: string | null;
  readonly problem: PackingListProblem | null;
  /** Une phrase pour la personne qui corrige ; `null` sans problème. */
  readonly message: string | null;
  readonly allocations: readonly Allocation[];
}

/** Un tableur écrit « 12,0 ». « 12,000 » ne se lit pas : douze ou douze mille. */
const PIECES_SHAPE = /^(\d{1,7})(?:[.,]0{1,2})?$/;
const TOTAL_SHAPE = /^(?:grand[ -]|sous[ -]?|sub[ -]?)?total\b/iu;
const CARTON_MAX_LENGTH = 64;

/**
 * **Rattache chaque ligne de la liste à ce qui reste à expédier**
 * (`plan-stock.md`, § 4.4 bis). Un SKU commandé deux fois s'impute dans
 * l'ordre de passage des commandes, chacune jusqu'à son reste ; une ligne qui
 * dépasse le total restant est un problème entier, et n'en consomme rien. Les
 * pièces d'une commande soldée déjà dans ce conteneur se reconnaissent aussi, à
 * hauteur de ce qu'il en emporte.
 *
 * Rien ne se devine : une ligne sans problème se rattache à un seul article.
 *
 * @throws {UnknownPackingListRowError} une correction vise une ligne absente.
 */
export function matchPackingList(
  rows: readonly PackingListRow[],
  articles: ArticleIndex,
  corrections: readonly PackingListCorrection[],
): readonly MatchedRow[] {
  const known = new Set(rows.map((row) => row.line));
  const byLine = new Map(corrections.map((correction) => [correction.line, correction]));
  for (const line of byLine.keys()) {
    if (!known.has(line)) {
      throw new UnknownPackingListRowError(line);
    }
  }
  const taken = new Map<string, number>();
  return rows.map((row) => matchRow(row, byLine.get(row.line) ?? null, articles, taken));
}

function matchRow(
  row: PackingListRow,
  correction: PackingListCorrection | null,
  articles: ArticleIndex,
  taken: Map<string, number>,
): MatchedRow {
  const carton = correction?.carton?.trim() ?? row.carton;
  const pieces = correction?.pieces ?? readPieces(row.pieces);
  const base = { row, carton, pieces, sku: null, problem: null, message: null, allocations: [] };
  if (correction?.discarded === true) {
    return { ...base, outcome: "discarded" };
  }
  const refused = (problem: PackingListProblem, message: string, sku: string | null = null) => ({
    ...base,
    outcome: "problem" as const,
    problem,
    message,
    sku,
  });
  const unreadable = unreadableCell(row, correction, articles);
  if (unreadable !== null) {
    return refused("cell_unreadable", unreadable);
  }
  if (carton === "" || carton.length > CARTON_MAX_LENGTH) {
    return refused("carton_missing", missingCartonMessage(row));
  }
  if (pieces === null || !Number.isInteger(pieces) || pieces < 1) {
    const typed = correction?.pieces ?? row.pieces;
    return refused(
      "pieces_invalid",
      row.faults?.pieces ?? `« ${String(typed)} » n'est pas un nombre de pièces.`,
    );
  }
  const skus = designatedSkus(row, correction?.sku ?? null, articles);
  const [sku] = skus;
  if (sku === undefined) {
    return refused("article_unknown", unknownArticleMessage(row));
  }
  if (skus.length > 1) {
    return refused("article_ambiguous", `Plusieurs articles répondent : ${skus.join(", ")}.`);
  }
  const allocations = allocate(sku, pieces, articles, taken);
  if (typeof allocations === "number") {
    return refused("exceeds_order", exceedMessage(pieces, allocations, articles.itemsOf(sku)), sku);
  }
  return { ...base, outcome: "matched", sku, allocations };
}

/**
 * Ce qui, dans les cellules dont la ligne dépend, porte une valeur à ne pas
 * croire (une erreur de formule, une date écrite par Excel). Une correction la
 * lève ; un code qui suffit rend les autres indifférentes. Une cellule vide n'y
 * est pas : son absence se dit plus bas, si elle manque vraiment.
 */
function unreadableCell(
  row: PackingListRow,
  correction: PackingListCorrection | null,
  articles: ArticleIndex,
): string | null {
  const fault = (field: keyof PackingListColumns) =>
    row[field] === "" ? null : (row.faults?.[field] ?? null);
  const article = () =>
    fault("code") ??
    (articles.skusOfCode(row.code).length > 0
      ? null
      : (fault("supplierReference") ?? fault("size") ?? fault("colour")));
  return (
    ((correction?.carton ?? null) === null ? fault("carton") : null) ??
    ((correction?.pieces ?? null) === null ? fault("pieces") : null) ??
    ((correction?.sku ?? null) === null ? article() : null)
  );
}

/** Une ligne de total se reconnaît, mais ne s'écarte pas seule : la personne la voit et décide. */
function looksLikeTotal({
  carton,
  code,
  supplierReference,
  size,
  colour,
}: PackingListRow): boolean {
  const texts = [carton, code, supplierReference, size, colour].filter((cell) => cell !== "");
  return texts.length === 0 || texts.some((cell) => TOTAL_SHAPE.test(cell));
}

const TOTAL_MESSAGE = "On dirait une ligne de total : si c'en est une, écartez-la.";

function missingCartonMessage(row: PackingListRow): string {
  return (
    row.faults?.carton ??
    (looksLikeTotal(row)
      ? TOTAL_MESSAGE
      : "Écrivez le numéro de son carton, en 64 caractères au plus.")
  );
}

function unknownArticleMessage(row: PackingListRow): string {
  return (
    row.faults?.code ??
    (looksLikeTotal(row)
      ? TOTAL_MESSAGE
      : "Aucun article des commandes en cours de ce fournisseur ne porte ce code.")
  );
}

/** Une commande soldée n'a plus de reste : le refus dit ce qui peut encore se charger d'elle. */
function exceedMessage(
  announced: number,
  available: number,
  open: readonly { readonly item: ShippableItem }[],
): string {
  return open.some(({ item }) => item.orderStatus !== "placed")
    ? `${announced} pièces annoncées, ${available} peuvent se charger : d'une commande soldée, seules les pièces déjà dans ce conteneur y restent.`
    : `${announced} pièces annoncées, ${available} restent à expédier dans les commandes en cours.`;
}

function readPieces(value: string): number | null {
  const whole = PIECES_SHAPE.exec(value)?.[1];
  return whole === undefined ? null : Number(whole);
}

function designatedSkus(
  row: PackingListRow,
  corrected: string | null,
  articles: ArticleIndex,
): readonly string[] {
  if (corrected === null) {
    return articles.skusOf(row);
  }
  const sku = articles.bySku(corrected);
  return sku === null ? [] : [sku];
}

/** Les imputations, ou ce qui reste quand les pièces dépassent. */
function allocate(
  sku: string,
  pieces: number,
  articles: ArticleIndex,
  taken: Map<string, number>,
): readonly Allocation[] | number {
  const open = articles.itemsOf(sku).map(({ item, remaining }) => ({
    item,
    left: remaining - (taken.get(item.orderItemId) ?? 0),
  }));
  const available = open.reduce((sum, { left }) => sum + left, 0);
  if (pieces > available) {
    return available;
  }
  const allocations: Allocation[] = [];
  let rest = pieces;
  for (const { item, left } of open) {
    const share = Math.min(rest, left);
    if (share > 0) {
      allocations.push({ item, pieces: share });
      taken.set(item.orderItemId, (taken.get(item.orderItemId) ?? 0) + share);
      rest -= share;
    }
  }
  return allocations;
}
