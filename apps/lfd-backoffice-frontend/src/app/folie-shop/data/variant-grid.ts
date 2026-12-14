import type {
  FolieShopColourView,
  FolieShopProductView,
  FolieShopSizeChartView,
  FolieShopVariantView,
} from '@lfd/backoffice-contracts';

/** Les noms des valeurs d'axes d'un produit, par identifiant. */
export interface AxisNames {
  readonly sizes: ReadonlyMap<string, string>;
  readonly colours: ReadonlyMap<string, string>;
  readonly formats: ReadonlyMap<string, string>;
}

/**
 * Les noms des axes d'un produit, tirés de sa grille et des couleurs en
 * service. Une couleur archivée ou une grille archivée n'est pas dans ces
 * listes : sa valeur se dit alors « archivée » (`variantLabel`).
 */
export function axisNames(
  product: FolieShopProductView,
  chart: FolieShopSizeChartView | null,
  colours: readonly FolieShopColourView[],
): AxisNames {
  return {
    sizes: new Map((chart?.sizes ?? []).map((size) => [size.id, size.code])),
    colours: new Map(colours.map((colour) => [colour.id, colour.name.fr])),
    formats: new Map(product.axes.formats.map((format) => [format.id, format.label.fr])),
  };
}

function named(names: ReadonlyMap<string, string>, id: string | null, archived: string) {
  return id === null ? null : (names.get(id) ?? archived);
}

/** « M · Noir · 30 cl » ; « Déclinaison unique » pour un produit sans axe. */
export function variantLabel(variant: FolieShopVariantView, names: AxisNames): string {
  const parts = [
    named(names.sizes, variant.sizeId, 'taille archivée'),
    named(names.colours, variant.colourId, 'couleur archivée'),
    named(names.formats, variant.formatId, 'format retiré'),
  ].filter((part): part is string => part !== null);
  return parts.length === 0 ? 'Déclinaison unique' : parts.join(' · ');
}

function keyOf(size: string | null, colour: string | null, format: string | null): string {
  return `${size ?? ''}|${colour ?? ''}|${format ?? ''}`;
}

function axis(ids: readonly string[]): readonly (string | null)[] {
  return ids.length === 0 ? [null] : ids;
}

/**
 * Combien de déclinaisons la génération créera : le croisement des valeurs
 * choisies (un axe sans valeur ne multiplie pas), moins les combinaisons déjà
 * tenues — arrêtées comprises, car une déclinaison arrêtée garde la sienne
 * (`plan-catalogue.md`, § 5.4). Le serveur reste juge : ce compte n'est
 * qu'un aperçu.
 */
export function missingCombinations(
  variants: readonly FolieShopVariantView[],
  sizeIds: readonly string[],
  colourIds: readonly string[],
  formatIds: readonly string[],
): number {
  if (sizeIds.length + colourIds.length + formatIds.length === 0) {
    return 0;
  }
  const held = new Set(variants.map((v) => keyOf(v.sizeId, v.colourId, v.formatId)));
  let missing = 0;
  for (const size of axis(sizeIds)) {
    for (const colour of axis(colourIds)) {
      for (const format of axis(formatIds)) {
        if (!held.has(keyOf(size, colour, format))) {
          missing += 1;
        }
      }
    }
  }
  return missing;
}
