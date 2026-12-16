import type { FolieShopTransferScanPhase, FolieShopTransferView } from '@lfd/backoffice-contracts';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { namedList } from '../../receiving/data/named-list';
import { namedSku } from '../../data/article-name';
import type { QueuedReading } from '../../scan/data/scan-reading';
import type { ScanVerdict } from '../../scan/data/scan-verdict';
import { doneBySku, progressRows, unexpectedIn } from './transfer-rows';

/** Au-delà, la phrase ne se lit plus d'un coup d'œil : la liste suffit. */
const NAMED_ITEMS_MAX = 3;

/**
 * Ce qu'on sait dire **tout de suite** d'une lecture. Un SKU se reconnaît ici ;
 * un GTIN, seulement au serveur.
 *
 * @param waiting ce qui attend, cette lecture comprise.
 */
export function verdictAtOnce(
  code: string,
  phase: FolieShopTransferScanPhase,
  transfer: FolieShopTransferView,
  waiting: readonly QueuedReading[],
): ScanVerdict {
  if (transfer.setAside.some((scan) => scan.phase === phase && scan.code === code)) {
    return { tone: 'refused', message: asideMessage([code]) };
  }
  const stray = unexpectedIn(transfer, phase).find(({ sku }) => sku === code);
  if (stray !== undefined) {
    return { tone: 'refused', message: strayMessage(phase, [namedSku(code, stray.article)]) };
  }
  const row = progressRows(transfer, phase, waiting).find(({ sku }) => sku === code);
  if (row === undefined) {
    return { tone: 'accepted', message: `Lu : ${code}.` };
  }
  return progressVerdict(namedSku(code, row.article), row.done + row.waiting, row.quantity);
}

/**
 * Ce que le serveur a compris d'un envoi : ce qui a changé entre deux lectures
 * du transfert. L'API ne dit pas le sort de chaque lecture (vérifié le
 * 2026-12-15).
 *
 * @param warned les codes déjà signalés au moment de la lecture.
 */
export function verdictOnReturn(
  phase: FolieShopTransferScanPhase,
  before: FolieShopTransferView,
  after: FolieShopTransferView,
  sent: readonly QueuedReading[],
  warned: ReadonlySet<string>,
): ScanVerdict | null {
  const sentIds = new Set(sent.map((reading) => reading.scanId));
  const aside = after.setAside
    .filter((scan) => sentIds.has(scan.scanId) && !warned.has(scan.code))
    .map((scan) => scan.code);
  const known = doneBySku(before, phase);
  const grown = new Set(
    [...doneBySku(after, phase)]
      .filter(([sku, done]) => done > (known.get(sku) ?? 0))
      .map(([sku]) => sku),
  );
  const strays = unexpectedIn(after, phase)
    .filter(({ sku }) => grown.has(sku) && !warned.has(sku))
    .map(({ sku, article }) => namedSku(sku, article));
  const rows = progressRows(after, phase, []).filter(({ sku }) => grown.has(sku));
  const over = rows.filter(({ sku, gap }) => gap > 0 && !warned.has(sku));
  const alerts = [
    ...(aside.length > 0 ? [asideMessage([...new Set(aside)])] : []),
    ...(strays.length > 0 ? [strayMessage(phase, strays)] : []),
    ...over.map(
      ({ sku, article, done, quantity }) =>
        progressVerdict(namedSku(sku, article), done, quantity).message,
    ),
  ];
  if (alerts.length > 0) {
    return { tone: 'refused', message: alerts.join(' ') };
  }
  if (rows.length === 0 || rows.length > NAMED_ITEMS_MAX) {
    return null;
  }
  return {
    tone: 'accepted',
    quiet: true,
    message: rows
      .map(({ sku, article, done, quantity }) =>
        progressText(namedSku(sku, article), done, quantity),
      )
      .join(' '),
  };
}

function progressVerdict(name: string, done: number, quantity: number): ScanVerdict {
  return done > quantity
    ? {
        tone: 'refused',
        message: `${progressText(name, done, quantity)} C’est trop : vérifiez, puis corrigez à la main.`,
      }
    : { tone: 'accepted', message: progressText(name, done, quantity) };
}

function progressText(name: string, done: number, quantity: number): string {
  return `${name} : ${String(done)} sur ${piecesLabel(quantity)}.`;
}

function asideMessage(codes: readonly string[]): string {
  return codes.length > 1
    ? `Codes non reconnus : ${namedList(codes)}. Mettez ces pièces à part : elles ne sont pas comptées.`
    : `Code non reconnu : ${namedList(codes)}. Mettez la pièce à part : elle n’est pas comptée.`;
}

function strayMessage(phase: FolieShopTransferScanPhase, names: readonly string[]): string {
  return phase === 'picking'
    ? `Pas demandé par ce transfert : ${namedList(names)}. Remettez la pièce à sa place, puis corrigez à la main.`
    : `Pas expédié par ce transfert : ${namedList(names)}. Mettez la pièce de côté, puis corrigez à la main.`;
}
