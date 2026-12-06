import type {
  OrderSaleUnit,
  PreviewSubstitutionPayload,
  SubstitutionPricing,
  SubstitutionReasonCode,
} from '@lfd/contracts';
import type {
  SubstitutionDraftLinePayload,
  SubstitutionDraftPayload,
} from '@lfd/backoffice-contracts';

import { ADJUSTMENT_PAUSES, type AdjustmentPauses } from './adjustment-pauses';
import type { HandedOverArticle } from './handed-over-note';

/**
 * **Une ligne de la saisie d'« Un article remplacé »** (plan
 * `plan-prix-du-remplacement.md`, § 6.6) : l'article remplacé et sa
 * quantité, le remplaçant, son unité et sa quantité, et la case
 * « Remplacement complet ». `key` ne sert qu'à suivre la ligne à l'écran.
 */
export interface SubstitutionLineInput {
  readonly key: number;
  readonly replacedSku: string | null;
  readonly replacedQuantity: number | null;
  readonly replacementSku: string;
  readonly replacementUnit: OrderSaleUnit;
  readonly replacementQuantity: number | null;
  readonly complete: boolean;
}

/** La saisie du geste entier, telle que le brouillon la range. */
export interface SubstitutionInputState {
  readonly lines: readonly SubstitutionLineInput[];
  readonly pricing: SubstitutionPricing | null;
  readonly reasonCode: SubstitutionReasonCode | null;
  readonly reason: string;
}

/** Les pauses de la fenêtre : la forme commune aux rattrapages à articles. */
export type SubstitutionPauses = AdjustmentPauses;

/**
 * Le jeton des pauses du remplacement : le MÊME jeton qu'`ADJUSTMENT_PAUSES`,
 * pas une copie — le fournir règle aussi la fenêtre qui injecte l'autre nom.
 */
export const SUBSTITUTION_PAUSES = ADJUSTMENT_PAUSES;

export function emptyLine(key: number): SubstitutionLineInput {
  return {
    key,
    replacedSku: null,
    replacedQuantity: null,
    replacementSku: '',
    replacementUnit: 'piece',
    replacementQuantity: null,
    complete: false,
  };
}

/**
 * La case cochée : la quantité remplacée prend tout ce que le bon porte de
 * l'article ; le remplaçant, la même valeur s'il se vend dans la même unité.
 * Sans article choisi, la case attend et ne remplit rien.
 */
export function completed(
  line: SubstitutionLineInput,
  replaced: HandedOverArticle | undefined,
): SubstitutionLineInput {
  if (!line.complete || replaced === undefined) {
    return line;
  }
  return {
    ...line,
    replacedQuantity: replaced.handedOver,
    replacementQuantity:
      line.replacementUnit === replaced.saleUnit ? replaced.handedOver : line.replacementQuantity,
  };
}

/**
 * Les articles et le prix que la simulation lit ; `null` tant qu'une ligne
 * est incomplète, qu'une quantité sort du bon, ou que le prix manque.
 */
export function articlesOf(
  state: SubstitutionInputState,
  onNote: readonly HandedOverArticle[],
): PreviewSubstitutionPayload | null {
  const pricing = state.pricing;
  if (pricing === null || state.lines.length === 0) {
    return null;
  }
  const lines: PreviewSubstitutionPayload['lines'] = [];
  for (const line of state.lines) {
    const replaced = onNote.find((article) => article.sku === line.replacedSku);
    const sku = line.replacementSku.trim();
    if (
      replaced === undefined ||
      line.replacedQuantity === null ||
      line.replacedQuantity < 1 ||
      line.replacedQuantity > replaced.handedOver ||
      sku === '' ||
      line.replacementQuantity === null ||
      line.replacementQuantity < 1
    ) {
      return null;
    }
    lines.push({
      replaced: { sku: replaced.sku, quantity: line.replacedQuantity },
      replacement: { sku, quantity: line.replacementQuantity, saleUnit: line.replacementUnit },
    });
  }
  return { lines, pricing };
}

/**
 * La saisie rangée au brouillon : chaque champ absent tant qu'il n'est pas
 * saisi (le schéma souple refuse une valeur mal formée, jamais un manque).
 * La case « Remplacement complet » ne s'y range pas : elle se relit.
 */
export function draftPayloadOf(state: SubstitutionInputState): SubstitutionDraftPayload {
  const reason = state.reason.trim();
  return {
    lines: state.lines.map(draftLineOf),
    ...(state.pricing === null ? {} : { pricing: state.pricing }),
    ...(state.reasonCode === null ? {} : { reasonCode: state.reasonCode }),
    ...(reason === '' ? {} : { reason: state.reason }),
  };
}

/**
 * Une saisie qui ne dit encore rien : aucun article, aucune quantité, ni prix
 * ni motif. Elle ne s'enregistre pas — ouvrir la fenêtre n'écrit rien.
 * L'unité du remplaçant a toujours une valeur, celle par défaut : seule, elle
 * n'est pas une saisie.
 */
export function isEmptySubstitutionDraft(payload: SubstitutionDraftPayload): boolean {
  return (
    payload.pricing === undefined &&
    payload.reasonCode === undefined &&
    payload.reason === undefined &&
    (payload.lines ?? []).every(
      (line) =>
        line.replaced?.sku === undefined &&
        line.replaced?.quantity === undefined &&
        line.replacement?.sku === undefined &&
        line.replacement?.quantity === undefined,
    )
  );
}

function draftLineOf(line: SubstitutionLineInput): SubstitutionDraftLinePayload {
  const sku = line.replacementSku.trim();
  return {
    replaced: {
      ...(line.replacedSku === null ? {} : { sku: line.replacedSku }),
      ...(positive(line.replacedQuantity) ? { quantity: line.replacedQuantity } : {}),
    },
    replacement: {
      ...(sku === '' ? {} : { sku }),
      ...(positive(line.replacementQuantity) ? { quantity: line.replacementQuantity } : {}),
      saleUnit: line.replacementUnit,
    },
  };
}

function positive(quantity: number | null): quantity is number {
  return quantity !== null && Number.isInteger(quantity) && quantity >= 1;
}

/**
 * Le brouillon relu en saisie. Une ligne est « complète » quand sa quantité
 * remplacée est tout ce que le bon porte de l'article. Un brouillon sans
 * ligne rouvre une ligne vide.
 */
export function inputOfDraft(
  payload: SubstitutionDraftPayload,
  onNote: readonly HandedOverArticle[],
  firstKey: number,
): SubstitutionInputState {
  const stored = payload.lines ?? [];
  const lines = (stored.length === 0 ? [{}] : stored).map(
    (line: SubstitutionDraftLinePayload, index): SubstitutionLineInput => {
      const replacedSku = line.replaced?.sku ?? null;
      const replacedQuantity = line.replaced?.quantity ?? null;
      const replaced = onNote.find((article) => article.sku === replacedSku);
      return {
        key: firstKey + index,
        replacedSku,
        replacedQuantity,
        replacementSku: line.replacement?.sku ?? '',
        replacementUnit: line.replacement?.saleUnit ?? 'piece',
        replacementQuantity: line.replacement?.quantity ?? null,
        complete: replaced !== undefined && replacedQuantity === replaced.handedOver,
      };
    },
  );
  return {
    lines,
    pricing: payload.pricing ?? null,
    reasonCode: payload.reasonCode ?? null,
    reason: payload.reason ?? '',
  };
}
