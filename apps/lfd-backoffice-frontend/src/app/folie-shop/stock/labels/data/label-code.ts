import type { FolieShopArticlePrintLabelView } from '@lfd/backoffice-contracts';

import type { Barcode } from './barcode';
import { code128 } from './code128';
import { ean13 } from './ean13';
import type { LabelFormat } from './label-formats';

/** Un code et sa taille : combien de millimètres vaut un module. */
export interface SizedCode {
  readonly code: Barcode;
  readonly moduleMm: number;
}

/**
 * La barre la plus fine, en millimètres. En dessous du minimum, une douchette ne
 * lit plus ; au-delà du maximum, le code prend de la place pour rien. Un EAN-13
 * va de 80 % à 100 % de sa taille nominale (0,33 mm), les bornes de GS1.
 */
const MODULE_MM = {
  code128: { min: 0.25, max: 0.4 },
  ean13: { min: 0.264, max: 0.33 },
} as const;

/**
 * **Le code d'une étiquette** (`plan-stock.md`, § 6) : l'EAN-13 du fabricant
 * quand l'article en a un, sinon sa référence en Code 128 ; `null` si ses
 * barres seraient trop fines pour ce format.
 */
export function codeFor(
  { sku, gtin }: Pick<FolieShopArticlePrintLabelView, 'sku' | 'gtin'>,
  { codeWidthMm }: LabelFormat,
): SizedCode | null {
  const code = (gtin === null ? null : ean13(gtin)) ?? code128(sku);
  if (code === null) {
    return null;
  }
  const { min, max } = MODULE_MM[code.symbology];
  const moduleMm = Math.min(max, codeWidthMm / fullWidth(code));
  return moduleMm < min ? null : { code, moduleMm };
}

/** En modules, zones blanches comprises. */
export function fullWidth({ quietLeft, modules, quietRight }: Barcode): number {
  return quietLeft + modules + quietRight;
}
