/** Une barre noire, en modules depuis la première barre du code. */
export interface Bar {
  readonly start: number;
  readonly width: number;
}

/**
 * **Un code-barres prêt à dessiner**, mesuré en modules : la largeur de la barre
 * la plus fine. La planche choisit combien de millimètres vaut un module.
 */
export interface Barcode {
  readonly symbology: 'code128' | 'ean13';
  /** Ce que le lecteur rendra. */
  readonly text: string;
  readonly bars: readonly Bar[];
  /** De la première à la dernière barre, sans les zones blanches. */
  readonly modules: number;
  /** Les zones blanches que la norme demande de chaque côté : sans elles, rien ne se lit. */
  readonly quietLeft: number;
  readonly quietRight: number;
}

/** Les largeurs alternées barre, blanc, barre… → les barres seules. */
export function barsOf(widths: readonly number[]): readonly Bar[] {
  const bars: Bar[] = [];
  let start = 0;
  widths.forEach((width, index) => {
    if (index % 2 === 0) {
      bars.push({ start, width });
    }
    start += width;
  });
  return bars;
}
