import type { FolieShopReceiptView, FolieShopScanCondition } from '@lfd/backoffice-contracts';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { namedSku } from '../../data/article-name';
import type { QueuedReading } from '../../scan/data/scan-reading';
import type { ScanVerdict } from '../../scan/data/scan-verdict';
import { namedList } from './named-list';
import { countedBySku, receiptRows } from './receipt-rows';

/** Au-delà, la phrase ne se lit plus d'un coup d'œil : la liste suffit. */
const NAMED_ITEMS_MAX = 3;

/**
 * Ce qu'on sait dire **tout de suite** d'une lecture, sans attendre le serveur.
 * Un SKU se reconnaît ici ; un GTIN ou un carton, seulement au serveur.
 *
 * @param waiting ce qui attend, cette lecture comprise.
 */
export function verdictAtOnce(
  code: string,
  condition: FolieShopScanCondition,
  receipt: FolieShopReceiptView,
  waiting: readonly QueuedReading[],
): ScanVerdict {
  const aside = receipt.setAside.find((scan) => scan.code === code);
  if (aside !== undefined) {
    return { tone: 'refused', message: asideMessage([code]) };
  }
  const stray = receipt.unexpected.find((item) => item.sku === code);
  if (stray !== undefined) {
    return { tone: 'refused', message: unexpectedMessage([namedSku(code, stray.article)]) };
  }
  const row = receiptRows(receipt, waiting).find((candidate) => candidate.sku === code);
  if (row === undefined) {
    return { tone: 'accepted', message: `Lu : ${code}.` };
  }
  const counted = row.good + row.damaged + row.waitingGood + row.waitingDamaged;
  const state = condition === 'damaged' ? ', abîmée' : '';
  return {
    tone: 'accepted',
    message: `${namedSku(code, row.article)}${state} : ${String(counted)} sur ${piecesLabel(row.expected)}.`,
  };
}

/**
 * Ce que le serveur a compris d'un envoi : ce qui a changé entre deux lectures
 * de la réception. L'API ne dit pas le sort de chaque lecture (vérifié le
 * 2026-12-15) ; un carton annoncé relu, qui ne se recompte pas, reste muet.
 *
 * @param warned les codes déjà signalés au moment de la lecture.
 */
export function verdictOnReturn(
  before: FolieShopReceiptView,
  after: FolieShopReceiptView,
  sent: readonly QueuedReading[],
  warned: ReadonlySet<string>,
): ScanVerdict | null {
  const sentIds = new Set(sent.map((reading) => reading.scanId));
  const aside = after.setAside
    .filter((scan) => sentIds.has(scan.scanId) && !warned.has(scan.code))
    .map((scan) => scan.code);
  const counted = countedBySku(before);
  const grown = [...countedBySku(after)].filter(([sku, count]) => count > (counted.get(sku) ?? 0));
  const surprises = after.unexpected
    .filter(({ sku }) => grown.some(([own]) => own === sku) && !warned.has(sku))
    .map(({ sku, article }) => namedSku(sku, article));
  const alerts = [
    ...(aside.length > 0 ? [asideMessage([...new Set(aside)])] : []),
    ...(surprises.length > 0 ? [unexpectedMessage(surprises)] : []),
  ];
  if (alerts.length > 0) {
    return { tone: 'refused', message: alerts.join(' ') };
  }
  const rows = receiptRows(after, []).filter((row) => grown.some(([sku]) => sku === row.sku));
  if (rows.length === 0 || rows.length > NAMED_ITEMS_MAX) {
    return null;
  }
  return {
    tone: 'accepted',
    quiet: true,
    message: rows
      .map(
        (row) =>
          `${namedSku(row.sku, row.article)} : ${String(row.good + row.damaged)} sur ${piecesLabel(row.expected)}.`,
      )
      .join(' '),
  };
}

function asideMessage(codes: readonly string[]): string {
  return codes.length > 1
    ? `Codes non reconnus : ${namedList(codes)}. Mettez ces pièces à part : elles ne sont pas comptées.`
    : `Code non reconnu : ${namedList(codes)}. Mettez la pièce à part : elle n’est pas comptée.`;
}

function unexpectedMessage(skus: readonly string[]): string {
  return `Pas annoncé par ce conteneur : ${namedList(skus)}. C’est compté, à traiter plus bas.`;
}
