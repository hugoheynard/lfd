import { isExactWindow } from '@lfd/contracts';
import {
  articleKeyOf,
  formatCents,
  formatMillicents,
  formatOrderDate,
  formatOrderInstant,
  formatVatRate,
} from '@lfd/b2b-ui/order';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import type { OrderRevisionEntryView, ReplacedCompositionView } from '@lfd/backoffice-contracts';

import { ORDER_REVISION_CHANGE } from '../../shared/journal/values/orders-values';

/** Une ligne de la composition remplacée, prête à lire. */
export interface ReplacedLineRow {
  /** Unique dans la version, même pour un article payé ET offert. */
  readonly key: string;
  readonly sku: string;
  readonly name: string;
  /** Des pièces, ou des grammes au poids. */
  readonly quantity: number;
  /** La quantité dite : « 10 », ou « 1,25 kg » au poids (P5). */
  readonly quantityLabel: string;
  readonly unitPrice: string;
  readonly vat: string;
  /** Les pièces offertes d'un article aussi payé : dites « offert », sans prix. */
  readonly offered: boolean;
  readonly total: string;
}

/** La composition remplacée, prête à lire ; `null` quand le serveur n'a pas pu la relire. */
export interface ReplacedRows {
  readonly route: string;
  readonly when: string;
  readonly note: string | null;
  readonly lines: readonly ReplacedLineRow[];
  readonly total: string;
}

/** Une modification, prête à lire : qui, quand, l'écart, ce qui a changé. */
export interface RevisionRow {
  readonly key: string;
  /** « Version 1 » : la révision remplacée, comptée depuis la passation (0 = « Version d'origine »). */
  readonly title: string;
  readonly meta: string;
  readonly difference: string;
  readonly changes: string;
  readonly replaced: ReplacedRows | null;
}

/**
 * **Une version précédente, dite** (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification ») — pur, pour
 * être éprouvé sans monter la carte.
 */
export function revisionRowOf(entry: OrderRevisionEntryView): RevisionRow {
  const who = entry.author.name ?? 'personne inconnue';
  const role = entry.author.kind === 'staff' ? 'l’équipe' : 'le client';
  return {
    key: String(entry.replacedRevision),
    title:
      entry.replacedRevision === 0
        ? 'Version d’origine'
        : `Version ${String(entry.replacedRevision)}`,
    meta: `Remplacée le ${formatOrderInstant(entry.revisedAt)}, par ${who} (${role})`,
    difference: differenceOf(entry),
    changes: entry.changes
      .map((change) => ORDER_REVISION_CHANGE.labels[change] ?? change)
      .join(', '),
    replaced: entry.replaced === null ? null : replacedRowsOf(entry.replaced, basisOf(entry)),
  };
}

/** Les totaux qu'une version dit, et leur étiquette. */
interface TotalsBasis {
  readonly before: number;
  readonly after: number;
  readonly label: 'HT' | 'TTC';
}

/**
 * Le HT pour une commande pro, le TTC pour une commande particulier — et
 * l'étiquette toujours dite (décidé par Hugo le 2026-11-21). Une révision
 * gardée avant le HT dit son TTC.
 */
function basisOf(entry: OrderRevisionEntryView): TotalsBasis {
  if (
    entry.clientele === 'pro' &&
    entry.pretaxBeforeCents !== null &&
    entry.pretaxAfterCents !== null
  ) {
    return { before: entry.pretaxBeforeCents, after: entry.pretaxAfterCents, label: 'HT' };
  }
  return { before: entry.totalBeforeCents, after: entry.totalAfterCents, label: 'TTC' };
}

function differenceOf(entry: OrderRevisionEntryView): string {
  const basis = basisOf(entry);
  const cents = basis.after - basis.before;
  if (cents === 0) {
    return `Total ${basis.label} inchangé`;
  }
  return `${cents > 0 ? '+' : '−'} ${formatCents(Math.abs(cents))} ${basis.label}`;
}

function replacedRowsOf(replaced: ReplacedCompositionView, basis: TotalsBasis): ReplacedRows {
  return {
    route: routeOf(replaced),
    when: whenOf(replaced),
    note: replaced.note.trim() === '' ? null : replaced.note,
    lines: replaced.lines.map((line, index) => ({
      ...offeredMarkOf(replaced.lines, index),
      sku: line.sku,
      name: line.productName,
      quantity: line.quantity,
      quantityLabel: saleQuantityLabel(line.quantity, line.saleUnit),
      // Au poids, le prix figé est au kilo (`vente-au-poids.md`, P5).
      unitPrice: `${formatMillicents(line.unitPriceMillicents)} HT${line.saleUnit === 'weight' ? ' / kg' : ''}`,
      vat: formatVatRate(line.vatRate),
      total: `${formatCents(line.lineTotalCents)} HT`,
    })),
    // La composition remplacée est l'état « avant » : son total est celui de la base dite.
    total: `${formatCents(basis.label === 'HT' ? basis.before : replaced.totalCents)} ${basis.label}`,
  };
}

/**
 * L'archive ne marque pas son cadeau : il se reconnaît à son article, déjà porté par une
 * ligne payée, et à son prix nul — une commande n'a qu'une ligne payée par article. Un
 * article SEULEMENT offert ne se distingue pas d'un article à 0 € : il se lit à son prix.
 */
function offeredMarkOf(
  lines: ReplacedCompositionView['lines'],
  index: number,
): Pick<ReplacedLineRow, 'key' | 'offered'> {
  const line = lines[index];
  const offered =
    line !== undefined &&
    line.unitPriceMillicents === 0 &&
    lines.slice(0, index).some((before) => before.sku === line.sku);
  const sku = line?.sku ?? '';
  return { key: articleKeyOf(offered ? { sku, gift: true } : { sku }), offered };
}

function routeOf(replaced: ReplacedCompositionView): string {
  const address =
    replaced.fulfillmentMethod === 'pickup' ? replaced.pickupAddress : replaced.deliveryAddress;
  const place =
    address === null
      ? ''
      : [address.label, `${address.ligne1}, ${address.codePostal} ${address.ville}`]
          .filter((part) => part.trim() !== '')
          .join(' — ');
  // Pas `fulfillmentLabel` : il dit « au laboratoire », et le point est nommé à côté.
  const mode = replaced.fulfillmentMethod === 'pickup' ? 'Retrait' : 'Livraison';
  return place === '' ? mode : `${mode} : ${place}`;
}

function whenOf(replaced: ReplacedCompositionView): string {
  const day =
    replaced.requestedDeliveryDate === null
      ? 'sans jour'
      : formatOrderDate(replaced.requestedDeliveryDate);
  const window = replaced.window;
  if (window === null) {
    return day;
  }
  const slot = isExactWindow(window)
    ? `à ${window.end} précises`
    : window.start === null
      ? `avant ${window.end}`
      : `${window.start} – ${window.end}`;
  return `${day}, ${slot}`;
}
