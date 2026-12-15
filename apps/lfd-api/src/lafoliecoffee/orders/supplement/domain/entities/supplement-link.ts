import type { SaleUnit } from "@lfd/money";

import { DomainError } from "../../../../../platform/shared/errors/app-error.js";

/** La sorte du complément : un article en plus, un article remplacé (P7b), ou les articles d'un geste commercial. */
export type SupplementKind = "supplement" | "substitution" | "gesture";

/** Le motif tracé tient en ces caractères, comme celui d'un livré corrigé. */
const REASON_MAX = 500;

/** Un lien sans motif, ou au motif trop long : la base le refuserait. */
export class SupplementLinkReasonError extends DomainError {
  constructor() {
    super(
      "orders.supplement.reason_invalid",
      `Le motif d'un complément est obligatoire et tient en ${String(REASON_MAX)} caractères : rien n'a été fait.`,
    );
  }
}

/** Un complément qui se nommerait lui-même comme origine. */
export class SupplementLinkSelfError extends DomainError {
  constructor() {
    super(
      "orders.supplement.self_origin",
      "Un complément ne peut pas être sa propre commande d'origine : rien n'a été fait.",
    );
  }
}

/** Un lien dont la sorte et le remplacement ne vont pas ensemble : la base le refuserait. */
export class SupplementLinkSubstitutionError extends DomainError {
  constructor() {
    super(
      "orders.supplement.substitution_shape",
      "Un remplacement nomme chaque article remplacé et son remplaçant, leurs quantités et la " +
        "correction du bon d'origine, et un complément n'en nomme aucun : rien n'a été fait.",
    );
  }
}

/** Un article d'une paire, dans l'unité de sa ligne : des pièces, ou des grammes au poids. */
export interface SubstitutedQuantity {
  readonly sku: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
}

/** Une paire d'un remplacement : l'article retiré du bon d'origine, et celui qui le remplace. */
export interface SupplementSubstitutionPair {
  readonly replaced: SubstitutedQuantity;
  readonly replacement: SubstitutedQuantity;
}

/**
 * Ce qu'un remplacement remplace (`le-pointage-et-les-rattrapages.md`,
 * partie 7) : ses paires, dans l'ordre de la saisie — une au moins —, et la
 * correction qui retire les articles remplacés du bon de l'origine, écrite
 * dans la même unité.
 */
export interface SupplementSubstitution {
  readonly pairs: readonly SupplementSubstitutionPair[];
  readonly correctionId: string;
}

/** Ce que le lien enregistre. */
export interface SupplementLinkState {
  readonly orderId: string;
  readonly originOrderId: string;
  readonly kind: SupplementKind;
  readonly proposalId: string;
  readonly recordedByStaffId: string;
  readonly recordedAt: Date;
  readonly reasonCode: string;
  readonly reason: string;
  /** Présent pour un remplacement, et pour lui seul. */
  readonly substitution?: SupplementSubstitution | undefined;
}

/**
 * **Le lien d'un complément à sa commande d'origine**
 * (`le-pointage-et-les-rattrapages.md`) : écrit une fois, avec la
 * commande, dans la même unité ; la base exige qu'un complément ait le sien
 * au COMMIT. Il dit pourquoi le complément existe — la proposition validée,
 * qui l'a constaté, le motif — et ne change plus.
 */
export class SupplementLink {
  private constructor(readonly state: SupplementLinkState) {}

  /**
   * @throws {SupplementLinkReasonError} motif vide ou trop long.
   * @throws {SupplementLinkSelfError} l'origine est le complément.
   * @throws {SupplementLinkSubstitutionError} un remplacement sans ce qu'il
   *   remplace, ou un complément qui en nomme un.
   */
  static record(state: SupplementLinkState): SupplementLink {
    const reason = state.reason.trim();
    if (reason === "" || reason.length > REASON_MAX) {
      throw new SupplementLinkReasonError();
    }
    if (state.orderId === state.originOrderId) {
      throw new SupplementLinkSelfError();
    }
    if (!substitutionFits(state.kind, state.substitution)) {
      throw new SupplementLinkSubstitutionError();
    }
    return new SupplementLink({ ...state, reason });
  }
}

/** `substitution` porte au moins une paire, en entiers positifs ; `supplement` n'en porte rien. */
function substitutionFits(
  kind: SupplementKind,
  substitution: SupplementSubstitution | undefined,
): boolean {
  if (kind !== "substitution") {
    return substitution === undefined;
  }
  return (
    substitution !== undefined &&
    substitution.correctionId !== "" &&
    substitution.pairs.length > 0 &&
    substitution.pairs.every(
      ({ replaced, replacement }) => quantityFits(replaced) && quantityFits(replacement),
    )
  );
}

function quantityFits(article: SubstitutedQuantity): boolean {
  return article.sku.trim() !== "" && Number.isInteger(article.quantity) && article.quantity > 0;
}

/**
 * La première paire, celle que les colonnes `replaced_*` d'`order_supplement`
 * portent pour toujours : le CHECK `order_supplement_substitution_shape`
 * exige un remplacé sur tout lien de remplacement.
 *
 * @throws {SupplementLinkSubstitutionError} aucune paire.
 */
export function firstPairOf(substitution: SupplementSubstitution): SupplementSubstitutionPair {
  const [first] = substitution.pairs;
  if (first === undefined) {
    throw new SupplementLinkSubstitutionError();
  }
  return first;
}
