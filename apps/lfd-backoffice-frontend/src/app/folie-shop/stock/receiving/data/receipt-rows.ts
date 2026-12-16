import type {
  FolieShopArticleLabelView,
  FolieShopReceiptLineView,
  FolieShopReceiptView,
  FolieShopScanCondition,
} from '@lfd/backoffice-contracts';

import { namedSku } from '../../data/article-name';
import { namedList } from './named-list';
import { piecesLabel } from '../../../purchasing/data/order-words';
import type { QueuedReading } from '../../scan/data/scan-reading';

/** Ce qu'une lecture de réception ajoute à un code : l'état de la pièce. */
export function conditionOf(reading: QueuedReading): FolieShopScanCondition {
  return reading.context['condition'] === 'damaged' ? 'damaged' : 'good';
}

/** Un article annoncé : ce que le serveur a compté, et ce qui attend sur ce poste. */
export interface ReceiptRow {
  readonly sku: string;
  readonly expected: number;
  readonly good: number;
  readonly damaged: number;
  /** Compté au serveur moins annoncé. */
  readonly gap: number;
  /** Les lectures de ce poste, pas encore au serveur. */
  readonly waitingGood: number;
  readonly waitingDamaged: number;
  readonly orders: string;
  readonly article: FolieShopArticleLabelView | null;
}

/**
 * Un article par ligne, toutes ses commandes ensemble : la personne qui compte
 * a une pile de pièces devant elle, pas des commandes.
 *
 * Une lecture en attente ne va à son article que si elle porte son SKU : un
 * GTIN ou un carton n'est reconnu qu'au serveur.
 */
export function receiptRows(
  receipt: FolieShopReceiptView,
  waiting: readonly QueuedReading[],
): readonly ReceiptRow[] {
  const bySku = new Map<string, FolieShopReceiptLineView[]>();
  for (const line of receipt.lines.filter((candidate) => !candidate.attached)) {
    bySku.set(line.sku, [...(bySku.get(line.sku) ?? []), line]);
  }
  return [...bySku].map(([sku, lines]) => {
    const own = waiting.filter((reading) => reading.code === sku).map(conditionOf);
    const damaged = own.filter((condition) => condition === 'damaged').length;
    return {
      sku,
      article: lines[0]?.article ?? null,
      expected: sum(lines, (line) => line.expected),
      good: sum(lines, (line) => line.good),
      damaged: sum(lines, (line) => line.damaged),
      gap: sum(lines, (line) => line.gap),
      waitingGood: own.length - damaged,
      waitingDamaged: damaged,
      orders: [...new Set(lines.map((line) => line.orderReference))].join(', '),
    };
  });
}

/** Les lectures en attente dont on ne sait pas encore l'article. */
export function unplacedReadings(
  receipt: FolieShopReceiptView,
  waiting: readonly QueuedReading[],
): number {
  const known = new Set(receipt.lines.filter((line) => !line.attached).map((line) => line.sku));
  return waiting.filter((reading) => !known.has(reading.code)).length;
}

/** Le compté de chaque SKU au serveur, annoncé ou non. */
export function countedBySku(receipt: FolieShopReceiptView): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const { sku, good, damaged } of [...receipt.lines, ...receipt.unexpected]) {
    counts.set(sku, (counts.get(sku) ?? 0) + good + damaged);
  }
  return counts;
}

/** « Complet », « Il manque 3 pièces », « 1 pièce de trop ». */
export function gapLabel(gap: number): string {
  if (gap === 0) {
    return 'Complet';
  }
  return gap < 0 ? `Il manque ${piecesLabel(-gap)}` : `${piecesLabel(gap)} de trop`;
}

/** Les articles qui s'écartent de l'annonce, les manques d'abord. */
export function gapRows(receipt: FolieShopReceiptView): readonly ReceiptRow[] {
  return receiptRows(receipt, [])
    .filter((row) => row.gap !== 0 || row.damaged > 0)
    .sort((a, b) => a.gap - b.gap);
}

export interface ReceiptTotals {
  readonly expected: number;
  readonly good: number;
  readonly damaged: number;
  readonly offOrder: number;
}

export function receiptTotals({ lines, unexpected }: FolieShopReceiptView): ReceiptTotals {
  return {
    expected: sum(lines, (line) => line.expected),
    good: sum(lines, (line) => line.good) + sum(unexpected, (item) => item.good),
    damaged: sum(lines, (line) => line.damaged) + sum(unexpected, (item) => item.damaged),
    offOrder: sum(unexpected, (item) => item.good + item.damaged),
  };
}

/**
 * Ce qui retient la validation, dans les mots de l'écran. Le serveur garde le
 * dernier mot ; cette liste évite d'aller chercher son refus.
 */
export function validationBlockers(
  receipt: FolieShopReceiptView,
  queue: string | null,
): readonly string[] {
  const blockers: string[] = [];
  if (queue !== null) {
    blockers.push(queue);
  }
  if (receipt.setAside.length > 0) {
    blockers.push(
      `${String(receipt.setAside.length)} code${receipt.setAside.length > 1 ? 's mis' : ' mis'} de côté : comptez les pièces à la main, puis écartez chaque lecture.`,
    );
  }
  const pending = receipt.unexpected
    .filter((item) => !item.offOrder)
    .map(({ sku, article }) => namedSku(sku, article));
  if (pending.length > 0) {
    blockers.push(
      `Pas annoncé par le conteneur : ${namedList(pending)}. Rattachez ces pièces à une commande, ou déclarez-les hors commande.`,
    );
  }
  const { good, damaged } = receiptTotals(receipt);
  if (good + damaged === 0) {
    blockers.push('Rien n’est compté.');
  }
  if (receipt.missingRates.length > 0) {
    blockers.push(
      `Il manque le taux de change : ${namedList(receipt.missingRates)}. Une personne qui a le droit « Valeur du stock » le saisit sur cette page.`,
    );
  }
  return blockers;
}

function sum<T>(items: readonly T[], of: (item: T) => number): number {
  return items.reduce((total, item) => total + of(item), 0);
}
