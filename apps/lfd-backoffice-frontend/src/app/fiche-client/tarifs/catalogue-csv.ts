import type {
  CustomerCataloguePricesView,
  CustomerCataloguePriceView,
} from '@lfd/backoffice-contracts';
import { gapBp } from '@lfd/money';

import { lockedLabelOf } from '../../commandes/nouvelle-commande/customer-shelf-prices';

/**
 * **Tout le catalogue au prix d'un client, en CSV**
 * (`documentation/pricing/mercuriales/exporter-le-catalogue-du-client.md`) —
 * l'autre choix de l'export de la page Tarifs, à côté de la mercuriale seule.
 *
 * Chaque article de son rayon, au prix qu'il paierait aujourd'hui à la
 * quantité 1 : sa mercuriale, sa remise générale ET les promotions en cours,
 * tels que le serveur les calcule pour la facture. Rien n'est recalculé ici.
 *
 * Les mêmes choix de fichier que la mercuriale (`mercuriale-csv.ts`) : `;`,
 * virgule décimale, BOM UTF-8, prix unitaires HT à cinq décimales.
 */

const HEADER = [
  'SKU',
  'Article',
  'Rayon',
  'Unité',
  'Tarif catalogue HT',
  'Prix client HT',
  'Prix client TTC',
  'Écart',
  'TVA',
  'Minimum',
  'Origine du prix',
  'Commandable',
] as const;

const BOM = '﻿';

/** `173270` → `1,73270`. */
function euros(millicents: number): string {
  return (millicents / 100_000).toFixed(5).replace('.', ',');
}

/** `173` → `1,73`. Le TTC est un montant au centime. */
function eurosFromCents(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

/** `2500` → `-25,0 %` : une baisse. */
function percent(bp: number): string {
  return `${bp > 0 ? '-' : '+'}${(Math.abs(bp) / 100).toFixed(1).replace('.', ',')} %`;
}

function cell(value: string): string {
  return /[";\n]/u.test(value) ? `"${value.replace(/"/gu, '""')}"` : value;
}

/**
 * Ce qui fait le prix, dit avec ce que le serveur sait : une promotion en
 * cours a un nom ; sinon un prix sous le tarif vient de ce qui est négocié
 * (mercuriale, remise générale, palier) ; sinon c'est le tarif.
 */
export function priceOrigin(item: CustomerCataloguePriceView): string {
  if (item.promotionNames.length > 0) {
    return `Promotion : ${item.promotionNames.join(', ')}`;
  }
  return item.catalogPriceMillicents === null ? 'Tarif catalogue' : 'Prix négocié';
}

/** `2026-12-03T…` → `03/12/2026`. */
function day(iso: string): string {
  const date = new Date(iso);
  return `${`${date.getDate()}`.padStart(2, '0')}/${`${date.getMonth() + 1}`.padStart(2, '0')}/${date.getFullYear()}`;
}

/**
 * Le fichier, prêt à télécharger. La première ligne dit à qui et à quand ces
 * prix valent : un prix du jour qui a quitté l'écran sans sa date se lit
 * comme un prix garanti.
 */
export function catalogueCsv(clientName: string, view: CustomerCataloguePricesView): string {
  const lines = [
    [
      cell(`Catalogue au prix de ${clientName}`),
      cell(`prix du ${day(view.at)}, promotions en cours comprises`),
      cell('à la quantité 1, paliers non repris'),
    ].join(';'),
    '',
    HEADER.join(';'),
    ...view.items.map((item) => {
      const catalog = item.catalogPriceMillicents;
      const gap = catalog === null ? null : gapBp(catalog, item.unitPriceMillicents);
      return [
        cell(item.sku),
        cell(item.name),
        cell(item.shelfName),
        item.saleUnit === 'weight' ? 'kg' : 'pièce',
        euros(catalog ?? item.unitPriceMillicents),
        euros(item.unitPriceMillicents),
        eurosFromCents(item.unitPriceTtcCents),
        gap === null ? '' : percent(gap),
        `${String(item.vatRatePercent).replace('.', ',')} %`,
        item.minQuantity !== null && item.minQuantity > 1 ? String(item.minQuantity) : '',
        cell(priceOrigin(item)),
        item.lockedReason === null ? 'oui' : cell(`non — ${lockedLabelOf(item.lockedReason)}`),
      ].join(';');
    }),
  ];
  return BOM + lines.join('\r\n');
}

/** `catalogue-maison-remisee-2026-12-03.csv` : le nom assaini, et le jour des prix. */
export function catalogueFileName(clientName: string, view: CustomerCataloguePricesView): string {
  const slug = clientName
    .normalize('NFD')
    .replace(/[̀-ͯ]/gu, '')
    .replace(/[^a-zA-Z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '')
    .toLowerCase();
  return `catalogue-${slug === '' ? 'client' : slug}-${view.at.slice(0, 10)}.csv`;
}
