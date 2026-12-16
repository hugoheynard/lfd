import type {
  FolieShopStockCountLineView,
  FolieShopStockCountView,
} from '@lfd/backoffice-contracts';

import { skuFrom } from '../../data/article-name';
import type { BinChoice } from '../../data/stock-places';
import { namedList } from '../../receiving/data/named-list';
import type { QueuedReading } from '../../scan/data/scan-reading';
import type { ScanVerdict } from '../../scan/data/scan-verdict';
import { binOf, lineKey } from './count-rows';

/** Au-delà, la phrase ne se lit plus d'un coup d'œil : la liste suffit. */
const NAMED_LINES_MAX = 3;

/**
 * Une référence que cet inventaire ne compte pas. Elle ne doit pas entrer dans
 * la file : le serveur refuserait tout l'envoi avec elle. Un GTIN ne se
 * reconnaît qu'au serveur.
 */
export function outOfScope(code: string, { scope }: FolieShopStockCountView): string | null {
  const sku = skuFrom(code);
  return scope.kind === 'items' && sku !== null && !scope.skus.includes(sku) ? sku : null;
}

/**
 * Ce qu'on sait dire **tout de suite** d'une lecture, sans attendre le serveur.
 *
 * @param waiting ce qui attend, cette lecture comprise.
 */
export function verdictAtOnce(
  code: string,
  bin: BinChoice,
  count: FolieShopStockCountView,
  waiting: readonly QueuedReading[],
): ScanVerdict {
  if (count.setAside.some((scan) => scan.code === code)) {
    return { tone: 'refused', message: asideMessage([code]) };
  }
  const line = count.lines.find(({ binId, sku }) => binId === bin.id && sku === code);
  if (line === undefined) {
    return skuFrom(code) === null
      ? { tone: 'accepted', message: `Lu en ${bin.code} : ${code}.` }
      : { tone: 'refused', message: unexpectedMessage([`${code} (${bin.code})`]) };
  }
  if (line.toRecount) {
    return { tone: 'refused', message: movedMessage([line]) };
  }
  const held = waiting.filter(
    (reading) => reading.code === code && binOf(reading) === bin.id,
  ).length;
  return { tone: 'accepted', message: progressText(line, held) };
}

/**
 * Ce que le serveur a compris d'un envoi : ce qui a changé entre deux lectures
 * de l'inventaire. L'API ne dit pas le sort de chaque lecture (vérifié le
 * 2026-12-15).
 *
 * @param warned les codes déjà signalés au moment de la lecture.
 */
export function verdictOnReturn(
  before: FolieShopStockCountView,
  after: FolieShopStockCountView,
  sent: readonly QueuedReading[],
  warned: ReadonlySet<string>,
): ScanVerdict | null {
  const sentIds = new Set(sent.map(({ scanId }) => scanId));
  const aside = after.setAside
    .filter(({ entryId, code }) => sentIds.has(entryId) && !warned.has(code))
    .map(({ code }) => code);
  const known = new Map(before.lines.map((line) => [lineKey(line), line]));
  const grown = after.lines.filter(
    (line) => (line.counted ?? 0) > (known.get(lineKey(line))?.counted ?? 0),
  );
  const strays = grown.filter((line) => !known.has(lineKey(line)) && !warned.has(line.sku));
  const moved = after.lines.filter(
    (line) => line.toRecount && known.get(lineKey(line))?.toRecount !== true,
  );
  const alerts = [
    ...(aside.length > 0 ? [asideMessage([...new Set(aside)])] : []),
    ...(strays.length > 0 ? [unexpectedMessage(strays.map(placed))] : []),
    ...(moved.length > 0 ? [movedMessage(moved)] : []),
  ];
  if (alerts.length > 0) {
    return { tone: 'refused', message: alerts.join(' ') };
  }
  if (grown.length === 0 || grown.length > NAMED_LINES_MAX) {
    return null;
  }
  return {
    tone: 'accepted',
    quiet: true,
    message: grown.map((line) => progressText(line, 0)).join(' '),
  };
}

function placed({ sku, binCode }: FolieShopStockCountLineView): string {
  return `${sku} (${binCode})`;
}

function progressText(line: FolieShopStockCountLineView, waiting: number): string {
  const counted = (line.counted ?? 0) + waiting;
  return `${placed(line)} : ${String(counted)} ${counted > 1 ? 'comptées' : 'comptée'}, ${String(line.expected)} ${line.expected > 1 ? 'attendues' : 'attendue'}.`;
}

function asideMessage(codes: readonly string[]): string {
  return codes.length > 1
    ? `Codes non reconnus : ${namedList(codes)}. Mettez ces pièces à part : elles ne sont pas comptées.`
    : `Code non reconnu : ${namedList(codes)}. Mettez la pièce à part : elle n’est pas comptée.`;
}

function unexpectedMessage(places: readonly string[]): string {
  return `Pas attendu à cette adresse : ${namedList(places)}. C’est compté. Vérifiez que l’adresse choisie est la bonne.`;
}

function movedMessage(lines: readonly FolieShopStockCountLineView[]): string {
  return `Du stock a bougé pendant le comptage : ${namedList(lines.map(placed))}. Remettez la ligne à zéro, puis recomptez.`;
}
