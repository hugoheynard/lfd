import type { FolieShopArticlePrintLabelView } from '@lfd/backoffice-contracts';

import { formatCents } from '@lfd/b2b-ui/order';

import { codesFor, type LabelCodes } from './label-code';
import { type LabelFormat, perSheet } from './label-formats';

/** Une étiquette telle qu'elle s'imprime. */
export interface PrintableLabel {
  readonly sku: string;
  readonly name: string;
  /** « M · Noir » ; vide pour un article sans taille ni couleur. */
  readonly details: string;
  /** « 25,00 € », TTC ; `null` : l'article n'a pas encore de prix. */
  readonly price: string | null;
  readonly codes: LabelCodes;
}

/** Une feuille : une étiquette par case, `null` pour une case laissée vide. */
export type LabelSheet = readonly (PrintableLabel | null)[];

/** `null` : le catalogue ne connaît pas l'article, ou aucun code ne tient sur ce format. */
export function printableLabel(
  label: FolieShopArticlePrintLabelView,
  format: LabelFormat,
): PrintableLabel | null {
  const codes = codesFor(label, format);
  if (label.article === null || codes === null) {
    return null;
  }
  const { productName, sizeCode, colourName } = label.article;
  return {
    sku: label.sku,
    name: productName.fr,
    details: [sizeCode, colourName?.fr].filter((part) => part).join(' · '),
    price: label.priceCents === null ? null : formatCents(label.priceCents),
    codes,
  };
}

/**
 * Pose les étiquettes sur des feuilles, de gauche à droite puis de haut en bas.
 *
 * @param firstCell la première case libre de la première feuille, à partir de 1 :
 *        une planche entamée se finit.
 */
export function sheetsOf(
  labels: readonly PrintableLabel[],
  format: LabelFormat,
  firstCell: number,
): readonly LabelSheet[] {
  const cells = [...Array<null>(firstCell - 1).fill(null), ...labels];
  const size = perSheet(format);
  const sheets: LabelSheet[] = [];
  for (let start = 0; labels.length > 0 && start < cells.length; start += size) {
    sheets.push(cells.slice(start, start + size));
  }
  return sheets;
}
