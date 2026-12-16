const EAN_13_LENGTH = 13;

/** Un code lu dans une image. */
export interface SeenCode {
  readonly text: string;
  readonly kind: 'qr' | 'linear';
}

/** Ce que rend un détecteur, celui du navigateur comme le nôtre. */
interface Detected {
  readonly rawValue: string;
  readonly format: string;
  readonly boundingBox: Pick<DOMRectReadOnly, 'x' | 'y' | 'width' | 'height'>;
}

/**
 * Les codes d'une image, le plus proche de son centre d'abord : c'est celui qu'on
 * vise. Un UPC-A prend sa forme EAN-13, un zéro devant : selon le lecteur, les
 * mêmes barres se disent en 12 ou en 13 chiffres, et le QR voisin en porte 13.
 */
export function nearestFirst(
  codes: readonly Detected[],
  width: number,
  height: number,
): readonly SeenCode[] {
  const distance = ({ boundingBox: box }: Detected): number =>
    Math.hypot(box.x + box.width / 2 - width / 2, box.y + box.height / 2 - height / 2);
  return [...codes]
    .filter(({ rawValue }) => rawValue !== '')
    .sort((a, b) => distance(a) - distance(b))
    .map(({ rawValue, format }) => ({
      text: format === 'upc_a' ? rawValue.padStart(EAN_13_LENGTH, '0') : rawValue,
      kind: format === 'qr_code' ? 'qr' : 'linear',
    }));
}
