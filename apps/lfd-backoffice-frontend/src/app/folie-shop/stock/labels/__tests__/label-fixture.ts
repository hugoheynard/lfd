import type { FolieShopArticlePrintLabelView } from '@lfd/backoffice-contracts';

/** Un t-shirt sans GTIN, à changer par ce que la spec éprouve. */
export function label(
  change: Partial<FolieShopArticlePrintLabelView> = {},
): FolieShopArticlePrintLabelView {
  return {
    sku: 'FS-K7M3QT-M-03',
    article: {
      productId: 'prd_1',
      productName: { fr: 'T-shirt Folie' },
      sizeCode: 'M',
      colourName: { fr: 'Noir' },
    },
    gtin: null,
    priceCents: 2500,
    ...change,
  };
}

/** L'EAN-13 donné en exemple dans l'article « International Article Number » de Wikipédia. */
export const EAN = '4006381333931';
