import type {
  EventArticleView,
  EventLinePayload,
  EventLineView,
  EventSupplierView,
} from '@lfd/backoffice-contracts';
import type { OrderSaleUnit } from '@lfd/contracts';

/** Une ligne en cours de saisie. `key` la suit à l'écran, enregistrée ou non. */
export interface EventLineDraft {
  readonly key: string;
  /** `null` : pas encore enregistrée. */
  readonly id: string | null;
  readonly section: string;
  readonly label: string;
  readonly sku: string | null;
  /** L'unité du catalogue ; `null` pour un libellé libre. */
  readonly saleUnit: OrderSaleUnit | null;
  readonly quantity: number | null;
  /** L'unité d'un libellé libre ; ne sert pas avec un produit du catalogue. */
  readonly unit: string;
  readonly note: string;
  readonly incomplete: boolean;
  readonly supplierId: string | null;
}

export type EventLineChange = Partial<Omit<EventLineDraft, 'key' | 'id'>>;

/** Ce que les règles des lignes lisent des fournisseurs. */
export type SupplierFacts = Pick<EventSupplierView, 'id' | 'name' | 'kind' | 'archivedAt'>;

const PIECE = 'pièce';
const GRAMS = 'g';

export function draftsOf(lines: readonly EventLineView[]): readonly EventLineDraft[] {
  return lines.map((line) => ({
    key: line.id,
    id: line.id,
    section: line.section ?? '',
    label: line.label,
    sku: line.sku,
    saleUnit: line.saleUnit,
    quantity: line.quantity,
    unit: line.unit ?? '',
    note: line.note ?? '',
    incomplete: line.incomplete,
    supplierId: line.supplierId,
  }));
}

/** Une ligne neuve ; elle reprend la rubrique de celle qu'elle suit. */
export function emptyLine(key: string, section = ''): EventLineDraft {
  return {
    key,
    id: null,
    section,
    label: '',
    sku: null,
    saleUnit: null,
    quantity: null,
    unit: PIECE,
    note: '',
    incomplete: false,
    supplierId: null,
  };
}

export function changeLine(
  lines: readonly EventLineDraft[],
  key: string,
  change: EventLineChange,
): readonly EventLineDraft[] {
  return lines.map((line) => (line.key === key ? { ...line, ...change } : line));
}

/** Pose `added` juste après `key`, ou à la fin si `key` est `null`. */
export function insertAfter(
  lines: readonly EventLineDraft[],
  key: string | null,
  added: EventLineDraft,
): readonly EventLineDraft[] {
  const index = lines.findIndex((line) => line.key === key);
  return index === -1
    ? [...lines, added]
    : [...lines.slice(0, index + 1), added, ...lines.slice(index + 1)];
}

/** La même ligne, à enregistrer comme une neuve. */
export function copyOfLine(line: EventLineDraft, key: string): EventLineDraft {
  return { ...line, key, id: null };
}

/** Un rang plus haut ou plus bas ; au bord, rien ne bouge. */
export function moveLine(
  lines: readonly EventLineDraft[],
  key: string,
  offset: -1 | 1,
): readonly EventLineDraft[] {
  const from = lines.findIndex((line) => line.key === key);
  const line = lines[from];
  const to = from + offset;
  if (line === undefined || to < 0 || to >= lines.length) {
    return lines;
  }
  const others = lines.filter((entry) => entry !== line);
  return [...others.slice(0, to), line, ...others.slice(to)];
}

/**
 * Un produit du catalogue choisi : son nom et son unité se posent, et l'atelier
 * devient le fournisseur. Une quantité de pièces ne devient jamais des grammes :
 * elle redevient à saisir.
 */
export function withArticle(
  line: EventLineDraft,
  article: EventArticleView,
  workshopId: string | null,
): EventLineDraft {
  const sameMeasure = countsGrams(line) === (article.saleUnit === 'weight');
  return {
    ...line,
    label: article.name,
    sku: article.sku,
    saleUnit: article.saleUnit,
    unit: '',
    quantity: sameMeasure ? line.quantity : null,
    supplierId: workshopId ?? line.supplierId,
  };
}

/** Le texte tapé : il ne nomme plus un produit du catalogue, la mesure reste la même. */
export function withFreeLabel(line: EventLineDraft, label: string): EventLineDraft {
  return line.sku === null
    ? { ...line, label }
    : {
        ...line,
        label,
        sku: null,
        saleUnit: null,
        unit: line.saleUnit === 'weight' ? GRAMS : PIECE,
      };
}

function countsGrams(line: EventLineDraft): boolean {
  return line.sku === null ? line.unit.trim() === GRAMS : line.saleUnit === 'weight';
}

/** L'atelier en vigueur : il n'y en a qu'un. */
export function workshopOf(suppliers: readonly SupplierFacts[]): string | null {
  return (
    suppliers.find(({ kind, archivedAt }) => kind === 'workshop' && archivedAt === null)?.id ?? null
  );
}

/** Un produit du catalogue confié à un autre que l'atelier, ou à personne. */
export function breaksWorkshopRule(
  line: EventLineDraft,
  suppliers: readonly SupplierFacts[],
): boolean {
  return (
    line.sku !== null &&
    !suppliers.some(({ id, kind }) => id === line.supplierId && kind === 'workshop')
  );
}

export interface Assignment {
  readonly lines: readonly EventLineDraft[];
  readonly assigned: number;
  /** Les produits du catalogue laissés à l'atelier. */
  readonly kept: number;
}

/**
 * Donne un fournisseur aux lignes choisies. Les produits du catalogue restent à
 * l'atelier : un geste groupé ne les rend pas impossibles à enregistrer.
 */
export function assignSupplier(
  lines: readonly EventLineDraft[],
  keys: ReadonlySet<string>,
  supplierId: string | null,
  suppliers: readonly SupplierFacts[],
): Assignment {
  let assigned = 0;
  let kept = 0;
  const next = lines.map((line) => {
    if (!keys.has(line.key)) {
      return line;
    }
    const changed = { ...line, supplierId };
    if (breaksWorkshopRule(changed, suppliers)) {
      kept += 1;
      return line;
    }
    assigned += 1;
    return changed;
  });
  return { lines: next, assigned, kept };
}

/** Ce qui empêche d'enregistrer cette ligne, nommé. */
export function lineIssues(
  line: EventLineDraft,
  suppliers: readonly SupplierFacts[],
): readonly string[] {
  const issues: string[] = [];
  if (line.label.trim() === '') issues.push('le produit ou le libellé');
  if (line.quantity === null || !Number.isInteger(line.quantity) || line.quantity <= 0) {
    issues.push('une quantité entière, plus grande que zéro');
  }
  if (breaksWorkshopRule(line, suppliers)) issues.push('l’atelier comme fournisseur');
  return issues;
}

function textOrNull(text: string): string | null {
  const trimmed = text.trim();
  return trimmed === '' ? null : trimmed;
}

/** Ce qui part au serveur, ou `null` tant qu'une ligne ne peut pas s'enregistrer. */
export function linesPayloadOf(
  lines: readonly EventLineDraft[],
  suppliers: readonly SupplierFacts[],
): EventLinePayload[] | null {
  const payload: EventLinePayload[] = [];
  for (const line of lines) {
    if (line.quantity === null || lineIssues(line, suppliers).length > 0) {
      return null;
    }
    payload.push({
      id: line.id,
      section: textOrNull(line.section),
      label: line.label.trim(),
      sku: line.sku,
      quantity: line.quantity,
      unit: line.sku === null ? textOrNull(line.unit) : null,
      note: textOrNull(line.note),
      incomplete: line.incomplete,
      supplierId: line.supplierId,
    });
  }
  return payload;
}

/** Deux saisies disent-elles la même chose, dans le même ordre ? */
export function sameLines(
  left: readonly EventLineDraft[],
  right: readonly EventLineDraft[],
): boolean {
  return JSON.stringify(left.map(contentOf)) === JSON.stringify(right.map(contentOf));
}

function contentOf(line: EventLineDraft): readonly unknown[] {
  return [
    line.id,
    line.section.trim(),
    line.label.trim(),
    line.sku,
    line.quantity,
    line.unit.trim(),
    line.note.trim(),
    line.incomplete,
    line.supplierId,
  ];
}

export interface SupplierSummary {
  /** `null` : les lignes que personne ne fournit. */
  readonly supplierId: string | null;
  readonly count: number;
  readonly incomplete: number;
}

/** Combien de lignes par fournisseur, dans l'ordre d'apparition ; sans fournisseur en dernier. */
export function summaryOf(
  lines: readonly Pick<EventLineDraft, 'supplierId' | 'incomplete'>[],
): readonly SupplierSummary[] {
  const ids = [...new Set(lines.map(({ supplierId }) => supplierId))];
  return [...ids.filter((id) => id !== null), ...ids.filter((id) => id === null)].map(
    (supplierId) => {
      const own = lines.filter((line) => line.supplierId === supplierId);
      return {
        supplierId,
        count: own.length,
        incomplete: own.filter(({ incomplete }) => incomplete).length,
      };
    },
  );
}

/** Les rubriques saisies, dans l'ordre d'apparition, avec leurs lignes. */
export function sectionsOf(
  lines: readonly EventLineDraft[],
): readonly { readonly name: string; readonly keys: readonly string[] }[] {
  const names = [...new Set(lines.map(({ section }) => section.trim()))];
  return names.map((name) => ({
    name,
    keys: lines.filter(({ section }) => section.trim() === name).map(({ key }) => key),
  }));
}

/** « 12 lignes, dont 2 à compléter ». */
export function linesCountLabel(count: number, incomplete: number): string {
  if (count === 0) {
    return 'Aucune ligne';
  }
  const total = count === 1 ? '1 ligne' : `${String(count)} lignes`;
  return incomplete === 0 ? total : `${total}, dont ${String(incomplete)} à compléter`;
}
