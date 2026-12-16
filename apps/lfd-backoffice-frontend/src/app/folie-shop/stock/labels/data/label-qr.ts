import { qrMatrix } from '../../../../shared/qr-code/qr';

/** En dessous, la caméra d'un téléphone perd les modules d'un QR imprimé. */
const MIN_MODULE_MM = 0.33;

/** Un QR prêt à dessiner, à sa taille. */
export interface SizedQr {
  readonly text: string;
  /** Le côté en modules, les 4 modules de zone blanche compris de chaque côté. */
  readonly dim: number;
  readonly moduleMm: number;
  /** Les modules noirs, en un seul tracé SVG : une planche en porte des milliers. */
  readonly path: string;
}

/**
 * **Le QR d'un texte** (`plan-stock.md`, § 6), correction M ; `null` si ses
 * modules seraient trop fins dans ce carré.
 */
export function sizedQr(text: string, sideMm: number): SizedQr | null {
  const { dim, dark } = qrMatrix(text);
  const moduleMm = sideMm / dim;
  return moduleMm < MIN_MODULE_MM ? null : { text, dim, moduleMm, path: pathOf(dark) };
}

/** Un trait par suite de modules voisins : pas de couture blanche entre deux carrés. */
function pathOf(dark: readonly { readonly x: number; readonly y: number }[]): string {
  const runs: { readonly x: number; readonly y: number; width: number }[] = [];
  for (const { x, y } of dark) {
    const last = runs.at(-1);
    if (last !== undefined && last.y === y && last.x + last.width === x) {
      last.width += 1;
    } else {
      runs.push({ x, y, width: 1 });
    }
  }
  return runs
    .map(({ x, y, width }) => `M${String(x)} ${String(y)}h${String(width)}v1h-${String(width)}z`)
    .join('');
}
