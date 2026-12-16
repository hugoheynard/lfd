export const TRANSFER_STATUSES = ["draft", "prepared", "shipped", "received", "cancelled"] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

/** Ce qui n'est ni arrivé ni annulé. */
export const OPEN_TRANSFERS: readonly TransferStatus[] = ["draft", "prepared", "shipped"];

/** L'état tel qu'un refus le dit. */
export const TRANSFER_STATUS_WORDS: Readonly<Record<TransferStatus, string>> = {
  draft: "en brouillon",
  prepared: "préparé",
  shipped: "expédié",
  received: "réceptionné",
  cancelled: "annulé",
};

/** Les deux comptages d'un transfert : au départ, adresse par adresse, puis à l'arrivée. */
export const SCAN_PHASES = ["picking", "arrival"] as const;
export type ScanPhase = (typeof SCAN_PHASES)[number];

/** Pourquoi des pièces expédiées ne sont pas arrivées : une valeur écrite. */
export type TransferLossReason = "lost_in_transit";

/** Un article du transfert ; un SKU n'a qu'une ligne. */
export interface TransferLine {
  readonly sku: string;
  readonly quantity: number;
  /** `null` tant que le transfert n'est pas réceptionné. */
  readonly received: number | null;
  readonly lost: number | null;
  readonly lossReason: TransferLossReason | null;
}

/** Ce qu'on a pris d'un SKU à une adresse de l'origine. */
export interface TransferPick {
  readonly binId: string;
  readonly sku: string;
  readonly quantity: number;
}

/** Ce qu'on a compté d'un SKU à l'arrivée ; il peut ne pas figurer sur le transfert. */
export interface ArrivalCount {
  readonly sku: string;
  readonly counted: number;
}

/** Une lecture telle que le poste l'envoie. `binId` : l'adresse du prélèvement, `null` à l'arrivée. */
export interface TransferReading {
  readonly phase: ScanPhase;
  readonly scanId: string;
  readonly code: string;
  readonly binId: string | null;
}

/** Une lecture écrite : datée, jamais effacée. `sku` : `null` quand le code est inconnu. */
export interface TransferScan extends TransferReading {
  readonly sku: string | null;
  readonly scannedAt: Date;
}

/** Une lecture mise de côté que l'équipe a traitée : elle reste écrite. */
export interface TransferScanDismissal {
  readonly phase: ScanPhase;
  readonly scanId: string;
  readonly at: Date;
}

/** Le transfert à plat : ce que l'adaptateur écrit, et ce dont il le reconstitue. */
export interface TransferSnapshot {
  readonly id: string;
  readonly reference: string;
  readonly originId: string;
  readonly destinationId: string;
  readonly status: TransferStatus;
  /** Un jour de Paris. */
  readonly expectedArrivalOn: string | null;
  /** L'adresse où les pièces sont entrées ; `null` jusqu'à la réception. */
  readonly receivingBinId: string | null;
  readonly draftedAt: Date;
  readonly preparedAt: Date | null;
  readonly shippedAt: Date | null;
  readonly receivedAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly lines: readonly TransferLine[];
  readonly picks: readonly TransferPick[];
  readonly counts: readonly ArrivalCount[];
  /** Les codes inconnus pas encore écartés. */
  readonly setAside: readonly TransferReading[];
}

/** Les pièces prises d'un SKU, toutes adresses confondues. */
export function pickedOf(state: Pick<TransferSnapshot, "picks">, sku: string): number {
  return state.picks
    .filter((pick) => pick.sku === sku)
    .reduce((sum, pick) => sum + pick.quantity, 0);
}

export function countedOf(state: Pick<TransferSnapshot, "counts">, sku: string): number {
  return state.counts.find((count) => count.sku === sku)?.counted ?? 0;
}

/** Les SKU pris ou comptés que le transfert ne demande pas. */
export function unexpectedSkus(state: TransferSnapshot): readonly string[] {
  const lined = new Set(state.lines.map((line) => line.sku));
  const seen = [
    ...state.picks.filter((pick) => pick.quantity > 0),
    ...state.counts.filter((count) => count.counted > 0),
  ].map((entry) => entry.sku);
  return [...new Set(seen)].filter((sku) => !lined.has(sku)).sort();
}

/**
 * **Le retard se déduit, il ne s'écrit pas** : expédié, et le jour prévu est
 * passé sans réception.
 *
 * @param today le jour de Paris.
 */
export function isLate(
  transfer: Pick<TransferSnapshot, "status" | "expectedArrivalOn">,
  today: string,
): boolean {
  return (
    transfer.status === "shipped" &&
    transfer.expectedArrivalOn !== null &&
    transfer.expectedArrivalOn < today
  );
}
