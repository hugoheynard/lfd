import { InvalidCompositionError } from "../errors/garment-errors.js";

/**
 * **Les fibres** qu'une étiquette peut citer, par code, avec leur libellé
 * français — le nom que le règlement (UE) n° 1007/2011, annexe I, impose sur
 * l'étiquette. Une liste fermée du domaine (`plan-catalogue.md`, § 5.5) :
 * une fibre de plus est une ligne de plus, sans migration (la base range le
 * code dans un `jsonb`).
 *
 * Seuls les noms de l'annexe I : « biologique » ou « recyclé » sont des
 * allégations, pas des noms de fibre. La part recyclée se dit dans la
 * traçabilité (`Traceability.recycledPercent`).
 *
 * L'ordre de la table est celui de l'écran, et départage deux fibres à
 * pourcentage égal.
 */
export const FIBRES = {
  cotton: "coton",
  polyester: "polyester",
  elastane: "élasthanne",
  polyamide: "polyamide",
  acrylic: "acrylique",
  viscose: "viscose",
  modal: "modal",
  lyocell: "lyocell",
  linen: "lin",
  hemp: "chanvre",
  wool: "laine",
  cashmere: "cachemire",
  silk: "soie",
} as const satisfies Readonly<Record<string, string>>;

export type Fibre = keyof typeof FIBRES;

/** Les codes, dans l'ordre de la table. */
export const FIBRE_CODES = Object.keys(FIBRES) as readonly Fibre[];

function isFibre(value: string): value is Fibre {
  return Object.hasOwn(FIBRES, value);
}

/** Une ligne de l'étiquette : une fibre et son pourcentage entier. */
export interface CompositionLine {
  readonly fibre: Fibre;
  readonly percent: number;
}

/** Ce qu'un appelant propose : la fibre n'est encore qu'un texte. */
export interface CompositionLineInput {
  readonly fibre: string;
  readonly percent: number;
}

const FULL = 100;

/**
 * **La composition** d'un textile (`plan-catalogue.md`, § 5.5) : des fibres
 * de la liste fermée, chacune une fois, chacune d'un pourcentage entier de 1
 * à 100, dont la somme fait exactement 100.
 *
 * **L'ordre est normalisé, pas exigé** : les lignes se rangent par
 * pourcentage décroissant (l'ordre que l'étiquette doit suivre), puis dans
 * l'ordre de la liste des fibres à égalité. Refuser un ordre que la machine
 * sait rétablir n'apprendrait rien à l'équipe ; ranger rend aussi deux
 * compositions identiques comparables ligne à ligne, donc un geste rejoué
 * qui n'écrit rien.
 */
export class Composition {
  private constructor(readonly lines: readonly CompositionLine[]) {}

  /** @throws {InvalidCompositionError} */
  static of(inputs: readonly CompositionLineInput[]): Composition {
    if (inputs.length === 0) {
      throw new InvalidCompositionError("empty", "");
    }
    const seen = new Set<Fibre>();
    const lines = inputs.map((input) => lineOf(input, seen));
    const sum = lines.reduce((total, line) => total + line.percent, 0);
    if (sum !== FULL) {
      throw new InvalidCompositionError("sum", String(sum));
    }
    return new Composition([...lines].sort(byShareThenList));
  }

  /** L'étiquette en français : « 95 % coton, 5 % élasthanne ». */
  get label(): string {
    return this.lines.map((line) => `${String(line.percent)} % ${FIBRES[line.fibre]}`).join(", ");
  }

  equals(other: Composition): boolean {
    return (
      this.lines.length === other.lines.length &&
      this.lines.every((line, index) => {
        const twin = other.lines[index];
        return twin !== undefined && twin.fibre === line.fibre && twin.percent === line.percent;
      })
    );
  }
}

function lineOf(input: CompositionLineInput, seen: Set<Fibre>): CompositionLine {
  if (!isFibre(input.fibre)) {
    throw new InvalidCompositionError("unknown_fibre", input.fibre);
  }
  const label = FIBRES[input.fibre];
  if (seen.has(input.fibre)) {
    throw new InvalidCompositionError("duplicate_fibre", label);
  }
  seen.add(input.fibre);
  if (!Number.isInteger(input.percent) || input.percent < 1 || input.percent > FULL) {
    throw new InvalidCompositionError("percent", label);
  }
  return { fibre: input.fibre, percent: input.percent };
}

function byShareThenList(a: CompositionLine, b: CompositionLine): number {
  return b.percent - a.percent || FIBRE_CODES.indexOf(a.fibre) - FIBRE_CODES.indexOf(b.fibre);
}
