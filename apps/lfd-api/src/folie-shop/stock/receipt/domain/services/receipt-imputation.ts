/** Le compté d'un SKU, ou d'une ligne. */
export interface Counted {
  readonly good: number;
  readonly damaged: number;
}

/** Ce que l'imputation lit d'une ligne de réception. */
export interface ImputableLine {
  readonly id: string;
  readonly sku: string;
  readonly expected: number;
  /** Les pièces que des cartons scannés ont désignées pour cette ligne. */
  readonly cartonPieces: number;
}

const NOTHING: Counted = { good: 0, damaged: 0 };

/**
 * **À quelle ligne va chaque pièce comptée ?** (`plan-stock.md`, § 5.6) Un
 * carton de la liste de colisage va à sa ligne ; le reste se range dans
 * l'ordre de passage des commandes, chaque ligne jusqu'à son attendu, et le
 * surplus va à la dernière. L'abîmé se lit des dernières lignes vers les
 * premières : la commande la plus ancienne garde les pièces bonnes.
 *
 * Une fonction du compté, pas de l'ordre des lectures : scanner un carton
 * avant ou après des pièces libres donne la même imputation.
 *
 * @param lines dans l'ordre de passage des commandes.
 * @param counts le compté de chaque SKU ; un SKU sans ligne n'en reçoit pas.
 * @returns le compté de chaque ligne, par identifiant ; une ligne sans rien est à zéro.
 */
export function imputeToLines(
  lines: readonly ImputableLine[],
  counts: ReadonlyMap<string, Counted>,
): ReadonlyMap<string, Counted> {
  const imputed = new Map<string, Counted>();
  for (const sku of new Set(lines.map((line) => line.sku))) {
    const own = lines.filter((line) => line.sku === sku);
    const counted = counts.get(sku) ?? NOTHING;
    const pieces = piecesByLine(own, counted.good + counted.damaged);
    let damaged = counted.damaged;
    for (let index = own.length - 1; index >= 0; index -= 1) {
      const line = own[index];
      const total = pieces[index] ?? 0;
      if (line !== undefined) {
        const broken = Math.min(total, damaged);
        damaged -= broken;
        imputed.set(line.id, { good: total - broken, damaged: broken });
      }
    }
  }
  return imputed;
}

/**
 * Les pièces que des cartons désignent, ramenées au total compté quand une
 * correction à la main est passée dessous : les dernières lignes cèdent
 * d'abord.
 */
export function cartonPiecesWithin(
  lines: readonly ImputableLine[],
  total: number,
): readonly number[] {
  let left = total;
  return lines.map((line) => {
    const kept = Math.min(line.cartonPieces, left);
    left -= kept;
    return kept;
  });
}

function piecesByLine(lines: readonly ImputableLine[], total: number): readonly number[] {
  const pieces = [...cartonPiecesWithin(lines, total)];
  let free = total - pieces.reduce((sum, count) => sum + count, 0);
  lines.forEach((line, index) => {
    const held = pieces[index] ?? 0;
    const taken = Math.min(Math.max(0, line.expected - held), free);
    pieces[index] = held + taken;
    free -= taken;
  });
  const last = pieces.length - 1;
  if (last >= 0) {
    pieces[last] = (pieces[last] ?? 0) + free;
  }
  return pieces;
}
