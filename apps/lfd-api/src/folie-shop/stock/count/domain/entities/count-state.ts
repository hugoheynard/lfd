export const COUNT_STATUSES = ["counting", "pending_approval", "validated", "cancelled"] as const;
export type CountStatus = (typeof COUNT_STATUSES)[number];

/** Ce qui n'est ni validé ni abandonné. */
export const OPEN_COUNTS: readonly CountStatus[] = ["counting", "pending_approval"];

/** L'état tel qu'un refus le dit. */
export const COUNT_STATUS_WORDS: Readonly<Record<CountStatus, string>> = {
  counting: "en cours de comptage",
  pending_approval: "à faire approuver",
  validated: "validé",
  cancelled: "abandonné",
};

/** Ce qu'on compte : tout l'emplacement, des articles, ou des adresses. */
export type CountScope =
  | { readonly kind: "all" }
  | { readonly kind: "items"; readonly skus: readonly string[] }
  | { readonly kind: "bins"; readonly binIds: readonly string[] };

/**
 * Du stock a bougé entre une lecture faite sans réseau et sa réception
 * (`plan-stock.md`, § 6) : une valeur écrite.
 */
export type RecountReason = "moved_since_reading";

/**
 * Un article à une adresse. Les derniers champs décrivent son comptage
 * en cours : `null` (et `moved` faux) tant qu'on ne l'a pas compté.
 */
export interface CountLine {
  readonly binId: string;
  readonly binCode: string;
  readonly sku: string;
  /** Les pièces que le système y croyait à l'ouverture : pour l'écran, jamais pour l'écart. */
  readonly expected: number;
  readonly counted: number | null;
  /** Ce que le système y croyait à la première, puis à la dernière lecture. */
  readonly firstBalance: number | null;
  readonly lastBalance: number | null;
  /** Le solde a bougé d'une lecture à l'autre, même s'il est revenu. */
  readonly moved: boolean;
  /** `null` : le solde a bougé d'une lecture à l'autre, ou la ligne n'est pas à recompter. */
  readonly recountReason: RecountReason | null;
  /** Les corrections d'inventaire déjà écrites là, à la dernière lecture. */
  readonly corrections: number | null;
  readonly countedAt: Date | null;
}

/** Ce qu'une personne a fait dans cet inventaire : chacune suffit à lui refuser l'approbation. */
export type CountRole = "opened" | "counted" | "finished";

export interface CountParticipant {
  readonly staffUserId: string;
  readonly role: CountRole;
}

/** Un code lu, inconnu et pas encore écarté. */
export interface CountSetAside {
  readonly entryId: string;
  readonly binId: string;
  readonly code: string;
}

/** Une lecture telle que le poste l'envoie. */
export interface CountReading {
  readonly scanId: string;
  readonly binId: string;
  readonly code: string;
  /** Depuis combien de secondes entières la pièce a été lue ; absent : le poste ne le dit pas. */
  readonly ageSeconds?: number | undefined;
}

/**
 * Une saisie écrite : datée, signée, jamais effacée. Son identifiant est tiré
 * au poste, et empêche de la compter deux fois — à la main comprise : reposer
 * un compté relit le solde, et un renvoi tardif inventerait un écart.
 */
export interface CountEntry {
  readonly entryId: string;
  readonly kind: "scan" | "manual" | "recount";
  readonly binId: string;
  /** Le code lu ; `null` à la main. */
  readonly code: string | null;
  /** `null` : code inconnu. */
  readonly sku: string | null;
  /** Le compté posé à la main. */
  readonly counted: number | null;
  /** L'ancienneté que le poste a dite ; `null` : aucune. */
  readonly ageSeconds: number | null;
  readonly by: string;
  readonly at: Date;
}

/** L'inventaire à plat : ce que l'adaptateur écrit, et ce dont il le reconstitue. */
export interface CountSnapshot {
  readonly id: string;
  readonly reference: string;
  readonly locationId: string;
  readonly scope: CountScope;
  readonly status: CountStatus;
  readonly openedAt: Date;
  readonly finishedAt: Date | null;
  readonly validatedAt: Date | null;
  readonly cancelledAt: Date | null;
  /** Qui a approuvé ; `null` quand l'écart est resté sous le seuil. */
  readonly approvedBy: string | null;
  /** Pourquoi il a été renvoyé au comptage la dernière fois. */
  readonly sendBackReason: string | null;
  /** Les promesses que sa validation a relâchées, par leur nom. */
  readonly releasedHolders: readonly string[];
  readonly lines: readonly CountLine[];
  readonly participants: readonly CountParticipant[];
  readonly setAside: readonly CountSetAside[];
}

/** Un écart : ce qu'on a compté, moins ce que le système croyait au même moment. */
export interface CountGap {
  readonly binId: string;
  readonly sku: string;
  /** Jamais nul. */
  readonly delta: number;
}

/** L'écart d'une ligne ; zéro tant qu'elle n'est pas comptée. */
export function gapOf({ counted, lastBalance }: CountLine): number {
  return counted === null || lastBalance === null ? 0 : counted - lastBalance;
}

export function gapsOf(lines: readonly CountLine[]): readonly CountGap[] {
  return lines
    .map((line) => ({ binId: line.binId, sku: line.sku, delta: gapOf(line) }))
    .filter((gap) => gap.delta !== 0);
}
