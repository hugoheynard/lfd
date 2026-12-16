import type {
  FolieShopArticleLabelView,
  FolieShopPickingListView,
  FolieShopTransferScanPhase,
  FolieShopTransferView,
} from '@lfd/backoffice-contracts';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { namedSku } from '../../data/article-name';
import { namedList } from '../../receiving/data/named-list';
import type { QueuedReading } from '../../scan/data/scan-reading';

/** L'adresse où la pièce a été prise ; vide à l'arrivée. */
export function binOf(reading: QueuedReading): string {
  return reading.context['binId'] ?? '';
}

/** Un article du transfert dans un comptage : le fait, le demandé, et ce qui attend sur ce poste. */
export interface ProgressRow {
  readonly sku: string;
  /** Demandé au départ, expédié à l'arrivée : la même quantité. */
  readonly quantity: number;
  /** Pris ou compté, au serveur. */
  readonly done: number;
  /** Le fait moins la quantité. */
  readonly gap: number;
  readonly waiting: number;
  readonly article: FolieShopArticleLabelView | null;
}

/** Une lecture en attente ne va à son article que si elle porte son SKU. */
export function progressRows(
  transfer: FolieShopTransferView,
  phase: FolieShopTransferScanPhase,
  waiting: readonly QueuedReading[],
): readonly ProgressRow[] {
  return transfer.lines.map(({ sku, article, quantity, picked, counted }) => {
    const done = phase === 'picking' ? picked : counted;
    return {
      sku,
      article,
      quantity,
      done,
      gap: done - quantity,
      waiting: waiting.filter((reading) => reading.code === sku).length,
    };
  });
}

/** Les lectures en attente dont on ne sait pas encore l'article. */
export function unplacedReadings(
  transfer: FolieShopTransferView,
  waiting: readonly QueuedReading[],
): number {
  const known = new Set(transfer.lines.map((line) => line.sku));
  return waiting.filter((reading) => !known.has(reading.code)).length;
}

/** Un arrêt de la liste de prélèvement : un article à une adresse. */
export interface StopRow {
  readonly key: string;
  readonly binId: string;
  readonly binLabel: string;
  readonly sku: string;
  readonly picked: number;
  readonly toPick: number;
  readonly waiting: number;
  readonly article: FolieShopArticleLabelView | null;
}

export function stopRows(
  list: FolieShopPickingListView,
  waiting: readonly QueuedReading[],
): readonly StopRow[] {
  return list.stops.map(({ binId, binCode, sku, article, picked, toPick }) => ({
    key: `${binId}/${sku}`,
    binId,
    binLabel: binCode ?? 'Adresse vidée depuis',
    sku,
    article,
    picked,
    toPick,
    waiting: waiting.filter((reading) => reading.code === sku && binOf(reading) === binId).length,
  }));
}

/** Des pièces d'un article que le transfert ne demande pas. */
export interface StrayItem {
  readonly sku: string;
  readonly pieces: number;
  readonly article: FolieShopArticleLabelView | null;
}

/** Pris ou compté alors que le transfert ne le demande pas. */
export function unexpectedIn(
  transfer: FolieShopTransferView,
  phase: FolieShopTransferScanPhase,
): readonly StrayItem[] {
  return transfer.unexpected
    .map(({ sku, article, picked, counted }) => ({
      sku,
      article,
      pieces: phase === 'picking' ? picked : counted,
    }))
    .filter(({ pieces }) => pieces > 0);
}

/** Tout ce qu'un comptage a vu, demandé ou non. */
export function doneBySku(
  transfer: FolieShopTransferView,
  phase: FolieShopTransferScanPhase,
): ReadonlyMap<string, number> {
  return new Map([
    ...progressRows(transfer, phase, []).map(({ sku, done }) => [sku, done] as const),
    ...unexpectedIn(transfer, phase).map(({ sku, pieces }) => [sku, pieces] as const),
  ]);
}

export interface TransferTotals {
  readonly asked: number;
  readonly picked: number;
  readonly counted: number;
}

/** Les pièces des lignes ; ce qui n'est pas demandé n'y est pas. */
export function transferTotals({ lines }: FolieShopTransferView): TransferTotals {
  return {
    asked: sum(lines.map((line) => line.quantity)),
    picked: sum(lines.map((line) => line.picked)),
    counted: sum(lines.map((line) => line.counted)),
  };
}

/**
 * Ce qui retient l'expédition, dans les mots de l'écran : elle sort
 * exactement ce qui est demandé. Le serveur garde le dernier mot.
 */
export function shippingBlockers(
  transfer: FolieShopTransferView,
  queue: string | null,
): readonly string[] {
  const blockers = commonBlockers(transfer, 'picking', queue);
  const missing = namesWhere(transfer, 'picking', (gap) => gap < 0);
  if (missing.length > 0) {
    blockers.push(
      `Pas encore tout pris : ${namedList(missing)}. Si une pièce ne se trouve pas, remettez le transfert en brouillon et baissez sa ligne.`,
    );
  }
  const over = namesWhere(transfer, 'picking', (gap) => gap > 0);
  if (over.length > 0) {
    blockers.push(`Trop pris : ${namedList(over)}. Remettez le surplus à sa place et corrigez.`);
  }
  if (transfer.expectedArrivalOn === null) {
    blockers.push('Donnez le jour d’arrivée prévu : la destination doit savoir quand l’attendre.');
  }
  return blockers;
}

/** Ce qui retient la réception. Un manque ne la retient pas : il devient une perte. */
export function receivingBlockers(
  transfer: FolieShopTransferView,
  queue: string | null,
): readonly string[] {
  const blockers = commonBlockers(transfer, 'arrival', queue);
  const over = namesWhere(transfer, 'arrival', (gap) => gap > 0);
  if (over.length > 0) {
    blockers.push(
      `Compté plus que l’expédié : ${namedList(over)}. Recomptez. Si les pièces sont bien là, écrivez la quantité expédiée, puis faites un inventaire à l’origine.`,
    );
  }
  return blockers;
}

/** « Il manque 3 pièces », « 2 pièces de trop », « Complet ». */
export function progressLabel(gap: number): string {
  if (gap === 0) {
    return 'Complet';
  }
  return gap < 0 ? `Il manque ${piecesLabel(-gap)}` : `${piecesLabel(gap)} de trop`;
}

/** Rien de ce que la personne a relu n'a changé ; le reste peut bouger sans lui redemander. */
export function sameCounts(shown: FolieShopTransferView, fresh: FolieShopTransferView): boolean {
  return JSON.stringify(countsOf(shown)) === JSON.stringify(countsOf(fresh));
}

function countsOf(transfer: FolieShopTransferView): unknown {
  return [
    transfer.status,
    transfer.expectedArrivalOn,
    transfer.lines.map(({ sku, quantity, picked, counted }) => [sku, quantity, picked, counted]),
    transfer.unexpected.map(({ sku, picked, counted }) => [sku, picked, counted]),
    transfer.setAside.map(({ scanId }) => scanId),
  ];
}

function commonBlockers(
  transfer: FolieShopTransferView,
  phase: FolieShopTransferScanPhase,
  queue: string | null,
): string[] {
  const blockers = queue === null ? [] : [queue];
  const aside = transfer.setAside.filter((scan) => scan.phase === phase).map((scan) => scan.code);
  if (aside.length > 0) {
    blockers.push(
      `${aside.length > 1 ? 'Codes non reconnus' : 'Code non reconnu'} : ${namedList(aside)}. Comptez la pièce à la main, puis écartez la lecture.`,
    );
  }
  const strays = unexpectedIn(transfer, phase).map(({ sku, article }) => namedSku(sku, article));
  if (strays.length > 0) {
    blockers.push(
      phase === 'picking'
        ? `Pas demandé par ce transfert : ${namedList(strays)}. Remettez ces pièces à leur place, puis mettez leur prélèvement à zéro.`
        : `Pas expédié par ce transfert : ${namedList(strays)}. Mettez ces pièces de côté, puis leur compté à zéro.`,
    );
  }
  return blockers;
}

function namesWhere(
  transfer: FolieShopTransferView,
  phase: FolieShopTransferScanPhase,
  wanted: (gap: number) => boolean,
): readonly string[] {
  return progressRows(transfer, phase, [])
    .filter(({ gap }) => wanted(gap))
    .map(({ sku, article }) => namedSku(sku, article));
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
