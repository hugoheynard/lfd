import {
  localizedText,
  sameLocalized,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";
import { textKey } from "../../../shared/domain/text-key.js";
import {
  AxisSourceNotActiveError,
  AxisSourceNotFoundError,
  AxisValueInUseError,
  AxisValueNotUsableError,
  DuplicateAxisValueError,
} from "../errors/variant-errors.js";
import type { ColourFacts, SizeChartFacts } from "../ports/product-axis-sources.js";
import type { Variant } from "./variant.js";

/** Un format déclaré par le produit (§ 9.3) ; son `id` est frappé à la déclaration et ne change plus. */
export interface ProductFormat {
  readonly id: string;
  readonly label: LocalizedText;
  /** Retiré de l'axe : gardé pour les déclinaisons supprimées qui le citent encore. */
  readonly withdrawn: boolean;
}

/** Un format proposé par `declareAxes` : `fresh` quand l'identifiant vient d'être frappé. */
export interface FormatInput {
  readonly id: string;
  readonly label: LocalizedInput;
  readonly fresh: boolean;
}

/** Ce que `declareAxes` reçoit : les faits du référentiel, et les formats saisis. */
export interface AxesDeclaration {
  /** La grille choisie, lue par le geste ; `null` : pas d'axe taille. */
  readonly sizeChart: SizeChartFacts | null;
  /** Les couleurs choisies, dans l'ordre de l'axe, lues par le geste. */
  readonly colourIds: readonly string[];
  readonly colours: readonly ColourFacts[];
  readonly formats: readonly FormatInput[];
}

/**
 * **Les axes d'un produit** (`plan-catalogue.md`, § 5.4, § 9.3) : une grille
 * de tailles ou aucune, une liste ordonnée de couleurs, une liste ordonnée de
 * formats. Immuable : `redeclare` rend de nouveaux axes.
 *
 * Retirer une valeur qu'une déclinaison non supprimée porte est refusé ; en
 * AJOUTER est toujours permis, y compris un axe entier sur un produit qui a
 * déjà des déclinaisons (un mug qui se décline enfin en couleurs). Celles qui
 * n'ont pas de valeur pour le nouvel axe restent telles quelles : la règle de
 * publication (§ 5.6) exigera un axe rempli, pas l'écriture d'un brouillon.
 */
export class ProductAxes {
  private constructor(
    readonly sizeChartId: string | null,
    readonly colourIds: readonly string[],
    readonly formats: readonly ProductFormat[],
  ) {}

  static readonly NONE = new ProductAxes(null, [], []);

  static rehydrate(
    sizeChartId: string | null,
    colourIds: readonly string[],
    formats: readonly ProductFormat[],
  ): ProductAxes {
    return new ProductAxes(sizeChartId, [...colourIds], [...formats]);
  }

  /** Les formats de l'axe, dans l'ordre ; les retirés n'y sont pas. */
  get declaredFormats(): readonly ProductFormat[] {
    return this.formats.filter((format) => !format.withdrawn);
  }

  /**
   * Les nouveaux axes, ou `null` s'ils sont identiques.
   *
   * @param live les déclinaisons non supprimées : ce qu'elles portent ne se retire pas.
   */
  redeclare(input: AxesDeclaration, live: readonly Variant[]): ProductAxes | null {
    const sizeChartId = this.nextSizeChart(input.sizeChart, live);
    const colourIds = this.nextColours(input, live);
    const formats = this.nextFormats(input.formats, live);
    const next = new ProductAxes(sizeChartId, colourIds, formats);
    return next.equals(this) ? null : next;
  }

  private nextSizeChart(chart: SizeChartFacts | null, live: readonly Variant[]): string | null {
    const nextId = chart?.id ?? null;
    if (nextId === this.sizeChartId) {
      return nextId;
    }
    const holder = live.find((variant) => variant.sizeId !== null);
    if (holder !== undefined) {
      throw new AxisValueInUseError("size", "grille actuelle", holder.sku);
    }
    if (chart?.status === "deleted") {
      throw new AxisSourceNotFoundError("size", chart.id);
    }
    if (chart !== null && chart.status !== "active") {
      throw new AxisSourceNotActiveError("size", chart.name);
    }
    return nextId;
  }

  private nextColours(input: AxesDeclaration, live: readonly Variant[]): readonly string[] {
    const seen = new Set<string>();
    for (const id of input.colourIds) {
      const facts = input.colours.find((colour) => colour.id === id);
      if (facts === undefined || facts.status === "deleted") {
        throw new AxisSourceNotFoundError("colour", id);
      }
      if (seen.has(id)) {
        throw new DuplicateAxisValueError("colour", facts.name);
      }
      seen.add(id);
      if (!this.colourIds.includes(id) && facts.status !== "active") {
        throw new AxisSourceNotActiveError("colour", facts.name);
      }
    }
    for (const removed of this.colourIds.filter((id) => !seen.has(id))) {
      const holder = live.find((variant) => variant.colourId === removed);
      if (holder !== undefined) {
        const name = input.colours.find((colour) => colour.id === removed)?.name ?? removed;
        throw new AxisValueInUseError("colour", name, holder.sku);
      }
    }
    return [...input.colourIds];
  }

  private nextFormats(inputs: readonly FormatInput[], live: readonly Variant[]): ProductFormat[] {
    const declared = inputs.map((input) => this.formatOf(input));
    const keys = new Set<string>();
    const ids = new Set<string>();
    for (const format of declared) {
      const key = textKey(format.label.fr);
      if (keys.has(key) || ids.has(format.id)) {
        throw new DuplicateAxisValueError("format", format.label.fr);
      }
      keys.add(key);
      ids.add(format.id);
    }
    const withdrawn = this.formats
      .filter((format) => !ids.has(format.id))
      .map((format) => ({ ...format, withdrawn: true }));
    for (const format of withdrawn) {
      const holder = live.find((variant) => variant.formatId === format.id);
      if (holder !== undefined) {
        throw new AxisValueInUseError("format", format.label.fr, holder.sku);
      }
    }
    return [...declared, ...withdrawn];
  }

  private formatOf(input: FormatInput): ProductFormat {
    const label = localizedText("libellé du format", input.label);
    if (!input.fresh && !this.formats.some((format) => format.id === input.id)) {
      throw new AxisValueNotUsableError("format", input.id, "unknown");
    }
    return { id: input.id, label, withdrawn: false };
  }

  private equals(other: ProductAxes): boolean {
    return (
      this.sizeChartId === other.sizeChartId &&
      sameList(this.colourIds, other.colourIds) &&
      this.formats.length === other.formats.length &&
      this.formats.every((format, index) => {
        const twin = other.formats[index];
        return (
          twin !== undefined &&
          twin.id === format.id &&
          twin.withdrawn === format.withdrawn &&
          sameLocalized(twin.label, format.label)
        );
      })
    );
  }
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => b[index] === value);
}
