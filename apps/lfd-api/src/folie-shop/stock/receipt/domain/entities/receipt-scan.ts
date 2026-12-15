import type { AnnouncedPackage, PackageContent } from "../../../channels/purchasing/index.js";

/** Dans quel état est la pièce : bonne, ou abîmée (elle entre en quarantaine). */
export const SCAN_CONDITIONS = ["good", "damaged"] as const;
export type ScanCondition = (typeof SCAN_CONDITIONS)[number];

/** Ce qu'une lecture a donné : des valeurs écrites. */
export type ScanOutcome = "counted" | "unknown_code" | "ambiguous_code" | "carton_already_counted";

/** Les lectures mises de côté : une pièce est là, et rien ne dit laquelle. */
export const SET_ASIDE_OUTCOMES = ["unknown_code", "ambiguous_code"] as const;
export type SetAsideOutcome = (typeof SET_ASIDE_OUTCOMES)[number];

export type ScanTargetKind = "item" | "carton" | "pack";

/** Ce qu'un code désigne : une pièce d'un SKU, ou un carton et son contenu. */
export interface ScanTarget {
  readonly kind: ScanTargetKind;
  /** Le SKU, ou l'identifiant du carton aux achats. */
  readonly id: string;
  readonly contents: readonly PackageContent[];
}

/** Une lecture telle que le poste l'envoie. */
export interface ScanReading {
  /** Tiré au poste : la même lecture renvoyée ne se compte qu'une fois. */
  readonly scanId: string;
  readonly code: string;
  readonly condition: ScanCondition;
}

/** Une lecture écrite : datée, jamais effacée. */
export interface ReceiptScan extends ScanReading {
  readonly outcome: ScanOutcome;
  readonly target: { readonly kind: ScanTargetKind; readonly id: string } | null;
  readonly scannedAt: Date;
}

/** Une lecture mise de côté et pas encore écartée. */
export interface SetAsideScan {
  readonly scanId: string;
  readonly code: string;
  readonly outcome: SetAsideOutcome;
  readonly condition: ScanCondition;
}

/** Une lecture mise de côté que l'équipe a traitée : elle reste écrite. */
export interface ScanDismissal {
  readonly scanId: string;
  readonly at: Date;
}

/**
 * Ce que le code désigne, parmi ce que le catalogue et les achats en savent.
 * Deux réponses ne se départagent pas ici : la lecture est mise de côté, et
 * une personne compte la pièce.
 *
 * @param sku le SKU que le catalogue reconnaît ; `undefined` : aucun.
 */
export function scanTarget(
  sku: string | undefined,
  packages: readonly AnnouncedPackage[],
): ScanTarget | SetAsideOutcome {
  const item: readonly ScanTarget[] =
    sku === undefined
      ? []
      : [{ kind: "item", id: sku, contents: [{ sku, pieces: 1, orderItemId: null }] }];
  const [first, second] = [...item, ...packages];
  if (first === undefined) {
    return "unknown_code";
  }
  return second === undefined ? first : "ambiguous_code";
}
