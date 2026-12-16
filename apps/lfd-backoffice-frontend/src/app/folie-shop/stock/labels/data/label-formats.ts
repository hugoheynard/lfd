export type LabelFormatId = 'a4-24' | 'a4-65';

/** Une planche d'étiquettes A4, en millimètres. */
export interface LabelFormat {
  readonly id: LabelFormatId;
  readonly name: string;
  readonly columns: number;
  readonly rows: number;
  readonly widthMm: number;
  readonly heightMm: number;
  /** Le blanc entre deux colonnes ; les rangées se touchent. */
  readonly columnGapMm: number;
  readonly leftMm: number;
  readonly topMm: number;
  /** La place d'un code, zones blanches comprises. */
  readonly codeWidthMm: number;
  /** Le côté du carré réservé au QR, zone blanche comprise. */
  readonly qrSideMm: number;
}

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
/** Ce qu'un code laisse libre de chaque côté : la découpe n'est jamais au dixième. */
const CODE_INSET_MM = { large: 2, small: 1 } as const;

/**
 * Les deux planches : 24 étiquettes 70 × 37 mm bord à bord, et 65 de
 * 38,1 × 21,2 mm espacées de 2,5 mm. Les marges sont ce qui reste de la feuille,
 * partagé des deux côtés.
 */
export const LABEL_FORMATS: Readonly<Record<LabelFormatId, LabelFormat>> = {
  'a4-24': centred({
    ...{ id: 'a4-24', name: '24 étiquettes de 70 × 37 mm' },
    ...{ columns: 3, rows: 8, widthMm: 70, heightMm: 37, columnGapMm: 0 },
    codeWidthMm: 70 - 2 * CODE_INSET_MM.large,
    qrSideMm: 14,
  }),
  'a4-65': centred({
    ...{ id: 'a4-65', name: '65 étiquettes de 38,1 × 21,2 mm' },
    ...{ columns: 5, rows: 13, widthMm: 38.1, heightMm: 21.2, columnGapMm: 2.5 },
    codeWidthMm: 38.1 - 2 * CODE_INSET_MM.small,
    qrSideMm: 15,
  }),
};

export function perSheet({ columns, rows }: LabelFormat): number {
  return columns * rows;
}

function centred(format: Omit<LabelFormat, 'leftMm' | 'topMm'>): LabelFormat {
  const { columns, rows, widthMm, heightMm, columnGapMm } = format;
  return {
    ...format,
    leftMm: rounded((A4_WIDTH_MM - columns * widthMm - (columns - 1) * columnGapMm) / 2),
    topMm: rounded((A4_HEIGHT_MM - rows * heightMm) / 2),
  };
}

/** Au centième : 4,75 et non 4,750000000000014. */
function rounded(mm: number): number {
  return Math.round(mm * 100) / 100;
}
