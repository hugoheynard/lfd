import type {
  CatalogItemView,
  DeliveredSupplementReasonCode,
  OrderSaleUnit,
  SupplementLinesPayload,
} from '@lfd/contracts';
import type { SupplementDraftLinePayload, SupplementDraftPayload } from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

/**
 * **Une ligne de la saisie de « Des articles en plus »** : l'article parti en
 * plus, son unité et sa quantité. `key` ne sert qu'à suivre la ligne à
 * l'écran.
 */
export interface SupplementLineInput {
  readonly key: number;
  readonly sku: string;
  readonly saleUnit: OrderSaleUnit;
  readonly quantity: number | null;
}

/** La saisie du geste entier, telle que le brouillon la range. */
export interface SupplementInputState {
  readonly lines: readonly SupplementLineInput[];
  readonly reasonCode: DeliveredSupplementReasonCode | null;
  readonly reason: string;
}

export function emptySupplementLine(key: number): SupplementLineInput {
  return { key, sku: '', saleUnit: 'piece', quantity: null };
}

/**
 * Les références saisies sur plus d'une ligne. Le serveur refuse un article
 * dit deux fois dans un complément : l'écran le dit avant.
 */
export function repeatedSkus(lines: readonly SupplementLineInput[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const line of lines) {
    const sku = line.sku.trim();
    if (sku === '') {
      continue;
    }
    if (seen.has(sku)) {
      repeated.add(sku);
    }
    seen.add(sku);
  }
  return repeated;
}

/** Une ligne de la saisie, et ce que l'écran en tire. */
export interface SupplementLineRow {
  readonly line: SupplementLineInput;
  readonly position: number;
  /** Le catalogue, où un article déjà sur une autre ligne est grisé. */
  readonly options: readonly FoldSelectOption<string>[];
  /** L'article est aussi sur une autre ligne. */
  readonly repeated: boolean;
}

export function supplementRowsOf(
  lines: readonly SupplementLineInput[],
  catalog: readonly CatalogItemView[],
): readonly SupplementLineRow[] {
  const repeated = repeatedSkus(lines);
  return lines.map((line, index) => {
    const elsewhere = new Set(
      lines.filter((other) => other.key !== line.key).map((other) => other.sku.trim()),
    );
    return {
      line,
      position: index + 1,
      options: catalog.map((item) => ({
        value: item.sku,
        label: `${item.name} (${item.sku})`,
        disabled: elsewhere.has(item.sku),
      })),
      repeated: repeated.has(line.sku.trim()),
    };
  });
}

/**
 * Les articles que l'aperçu lit ; `null` tant qu'une ligne est incomplète ou
 * qu'un article est dit deux fois.
 */
export function supplementLinesOf(
  lines: readonly SupplementLineInput[],
): SupplementLinesPayload | null {
  if (lines.length === 0 || repeatedSkus(lines).size > 0) {
    return null;
  }
  const payload: SupplementLinesPayload = [];
  for (const line of lines) {
    const sku = line.sku.trim();
    if (sku === '' || !positive(line.quantity)) {
      return null;
    }
    payload.push({ sku, quantity: line.quantity, saleUnit: line.saleUnit });
  }
  return payload;
}

/**
 * La saisie rangée au brouillon : chaque champ absent tant qu'il n'est pas
 * saisi (le schéma souple refuse une valeur mal formée, jamais un manque).
 */
export function supplementDraftPayloadOf(state: SupplementInputState): SupplementDraftPayload {
  const reason = state.reason.trim();
  return {
    lines: state.lines.map(draftLineOf),
    ...(state.reasonCode === null ? {} : { reasonCode: state.reasonCode }),
    ...(reason === '' ? {} : { reason: state.reason }),
  };
}

/**
 * Une saisie qui ne dit encore rien : aucune ligne avec un article ou une
 * quantité, ni motif ni précision. Elle ne s'enregistre pas — ouvrir la
 * fenêtre n'écrit rien. L'unité a toujours une valeur, celle par défaut :
 * seule, elle n'est pas une saisie.
 */
export function isEmptySupplementDraft(payload: SupplementDraftPayload): boolean {
  return (
    payload.reasonCode === undefined &&
    payload.reason === undefined &&
    (payload.lines ?? []).every((line) => line.sku === undefined && line.quantity === undefined)
  );
}

/** Le brouillon relu en saisie. Un brouillon sans ligne rouvre une ligne vide. */
export function supplementInputOfDraft(
  payload: SupplementDraftPayload,
  firstKey: number,
): SupplementInputState {
  const stored = payload.lines ?? [];
  const lines = (stored.length === 0 ? [{}] : stored).map(
    (line: SupplementDraftLinePayload, index): SupplementLineInput => ({
      key: firstKey + index,
      sku: line.sku ?? '',
      saleUnit: line.saleUnit ?? 'piece',
      quantity: line.quantity ?? null,
    }),
  );
  return { lines, reasonCode: payload.reasonCode ?? null, reason: payload.reason ?? '' };
}

function draftLineOf(line: SupplementLineInput): SupplementDraftLinePayload {
  const sku = line.sku.trim();
  return {
    ...(sku === '' ? {} : { sku }),
    ...(positive(line.quantity) ? { quantity: line.quantity } : {}),
    saleUnit: line.saleUnit,
  };
}

function positive(quantity: number | null): quantity is number {
  return quantity !== null && Number.isInteger(quantity) && quantity >= 1;
}
