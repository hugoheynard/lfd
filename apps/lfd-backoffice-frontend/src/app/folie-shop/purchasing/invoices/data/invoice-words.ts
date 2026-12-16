import type {
  FolieShopInvoiceGapView,
  FolieShopSupplierInvoiceLineView,
  FolieShopSupplierInvoiceStatus,
  FolieShopSupplierInvoiceView,
} from '@lfd/backoffice-contracts';

import { namedSku } from '../../../stock/data/article-name';
import { minorUnitsLabel } from '../../data/minor-units';
import { piecesLabel } from '../../data/order-words';

export const INVOICE_STATUS_LABELS: Readonly<Record<FolieShopSupplierInvoiceStatus, string>> = {
  draft: 'Brouillon',
  validated: 'Validée',
  reversed: 'Annulée après validation',
  cancelled: 'Brouillon abandonné',
};

export type InvoiceCurrency = Pick<
  FolieShopSupplierInvoiceView,
  'currencyCode' | 'currencyExponent'
>;

export function invoiceAmount(
  minor: number,
  { currencyCode, currencyExponent }: InvoiceCurrency,
): string {
  return minorUnitsLabel(minor, currencyExponent, currencyCode);
}

/** « 12 pièces facturées, pas reçues », « 0,40 USD de plus par pièce, sur 200 pièces ». */
export function gapLabel(gap: FolieShopInvoiceGapView, currency: InvoiceCurrency): string {
  const { kind, pieces, unitGapMinor } = gap;
  const plural = pieces > 1 ? 's' : '';
  switch (kind) {
    case 'unreceived':
      return `${piecesLabel(pieces)} facturée${plural}, pas reçue${plural}`;
    case 'uninvoiced':
      return `${piecesLabel(pieces)} reçue${plural}, pas facturée${plural}`;
    case 'price': {
      const unitGap = unitGapMinor ?? 0;
      const direction = unitGap > 0 ? 'de plus' : 'de moins';
      return `${invoiceAmount(Math.abs(unitGap), currency)} ${direction} par pièce que la commande, sur ${piecesLabel(pieces)}`;
    }
  }
}

/** Un écart de la facture, et la ligne qui le porte. */
export interface GapRow {
  readonly key: string;
  readonly line: FolieShopSupplierInvoiceLineView;
  readonly gap: FolieShopInvoiceGapView;
}

/** Les écarts de toutes les lignes, ceux à accepter d'abord. */
export function gapRows({ lines }: FolieShopSupplierInvoiceView): readonly GapRow[] {
  const rows = lines.flatMap((line) =>
    line.gaps.map((gap) => ({ key: `${line.orderItemId}/${gap.kind}`, line, gap })),
  );
  return [
    ...rows.filter(({ gap }) => gap.accepted === null),
    ...rows.filter(({ gap }) => gap.accepted !== null),
  ];
}

/**
 * Un autre prix sur des pièces qui doivent encore arriver : elles entreraient
 * au prix de la commande, sans leur écart. Le serveur refuse alors de valider.
 */
function pricedBeforeReceipt({ awaitsReceipt, gaps }: FolieShopSupplierInvoiceLineView): boolean {
  return (
    awaitsReceipt &&
    gaps.some(({ kind }) => kind === 'price') &&
    gaps.some(({ kind }) => kind === 'unreceived')
  );
}

/** Ce qui retient la validation, dans les mots de l'écran. Le serveur garde le dernier mot. */
export function validationBlockers(invoice: FolieShopSupplierInvoiceView): readonly string[] {
  if (invoice.lines.length === 0) {
    return ['Ajoutez les articles que la facture demande.'];
  }
  const pending = gapRows(invoice).filter(({ gap }) => gap.accepted === null).length;
  const awaited = invoice.lines.filter(pricedBeforeReceipt);
  return [
    ...(pending === 0
      ? []
      : [
          `${pending > 1 ? `${String(pending)} écarts restent` : 'Un écart reste'} à accepter, ou à corriger sur sa ligne.`,
        ]),
    ...(awaited.length === 0
      ? []
      : [
          `Le prix facturé n’est pas celui de la commande, et des pièces doivent encore arriver : ${awaited.map(({ sku, article }) => namedSku(sku, article)).join(' ; ')}. Réceptionnez-les d’abord, ou soldez la commande si elles ne viendront pas.`,
        ]),
  ];
}
