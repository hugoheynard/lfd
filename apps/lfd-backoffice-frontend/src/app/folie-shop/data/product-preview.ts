import type {
  FolieShopProductView,
  FolieShopVariantView,
  FolieShopVocabulariesView,
} from '@lfd/backoffice-contracts';

/** Une pastille de couleur de l'aperçu ; `hex` absent pour une couleur archivée. */
export interface PreviewColour {
  readonly id: string;
  readonly name: string;
  readonly hex: string | null;
}

/** Ce que la fiche de la boutique montrera, hors galerie et tailles (qui suivent la couleur). */
export interface ProductPreview {
  readonly name: string;
  /** Le plus bas des prix en vente ; `null` : rien n'est en vente. */
  readonly fromPriceCents: number | null;
  readonly colours: readonly PreviewColour[];
  readonly formats: readonly string[];
  /** « 95 % Coton », par part décroissante (l'ordre que l'API range). */
  readonly composition: readonly string[];
  readonly care: readonly string[];
  readonly fit: string | null;
  /** « Le mannequin mesure 182 cm et porte la taille M. » */
  readonly model: string | null;
}

/**
 * Une déclinaison en vente : active et pourvue d'un prix — la même règle que
 * la projection de la vitrine (`plan-catalogue.md`, § 6.3).
 */
export function onSale(variant: FolieShopVariantView): boolean {
  return variant.status === 'active' && variant.priceCents !== null;
}

function labelOf(entries: readonly { code: string; label: string }[], code: string): string {
  return entries.find((entry) => entry.code === code)?.label ?? code;
}

function sizeCodes(product: FolieShopProductView, vocabularies: FolieShopVocabulariesView) {
  const chart = vocabularies.sizeCharts.find((c) => c.id === product.axes.sizeChartId);
  return new Map((chart?.sizes ?? []).map((size) => [size.id, size.code]));
}

/**
 * **L'aperçu d'un produit**, tiré de la vue d'administration déjà chargée et
 * des vocabulaires : aucun appel de plus. Seules les valeurs portées par une
 * déclinaison en vente paraissent, comme dans la boutique. Les libellés sont
 * ceux du français.
 */
export function productPreview(
  product: FolieShopProductView,
  vocabularies: FolieShopVocabulariesView,
): ProductPreview {
  const sale = product.variants.filter(onSale);
  const prices = sale.map((v) => v.priceCents).filter((p): p is number => p !== null);
  const sold = (pick: (v: FolieShopVariantView) => string | null) =>
    new Set(sale.map(pick).filter((id): id is string => id !== null));
  const soldColours = sold((v) => v.colourId);
  const soldFormats = sold((v) => v.formatId);
  const garment = vocabularies.garment;
  const model = product.fitting.model;
  const modelSize = model === null ? undefined : sizeCodes(product, vocabularies).get(model.sizeId);
  return {
    name: product.name.fr,
    fromPriceCents: prices.length === 0 ? null : Math.min(...prices),
    colours: product.axes.colourIds
      .filter((id) => soldColours.has(id))
      .map((id) => {
        const colour = vocabularies.colours.find((c) => c.id === id);
        return { id, name: colour?.name.fr ?? 'Couleur archivée', hex: colour?.hex ?? null };
      }),
    formats: product.axes.formats.filter((f) => soldFormats.has(f.id)).map((f) => f.label.fr),
    composition: (product.garment.composition ?? []).map(
      (part) => `${String(part.percent)} % ${labelOf(garment.fibres, part.fibre)}`,
    ),
    care: product.garment.careInstructions.map((code) => labelOf(garment.careSymbols, code)),
    fit: product.fitting.fit === null ? null : labelOf(garment.fits, product.fitting.fit),
    model:
      model === null || modelSize === undefined
        ? null
        : `Le mannequin mesure ${String(model.heightCm)} cm et porte la taille ${modelSize}.`,
  };
}

/** La galerie montrée pour une couleur : la sienne d'abord, puis la générale. */
export function previewGallery(
  product: FolieShopProductView,
  colourId: string | null,
): readonly string[] {
  const own =
    colourId === null
      ? []
      : (product.media.colours.find((c) => c.colourId === colourId)?.images ?? []);
  return [...own, ...product.media.gallery.filter((url) => !own.includes(url))];
}

/** Les tailles en vente pour une couleur (toutes couleurs si `null`), dans l'ordre de la grille. */
export function previewSizes(
  product: FolieShopProductView,
  vocabularies: FolieShopVocabulariesView,
  colourId: string | null,
): readonly string[] {
  const held = new Set(
    product.variants
      .filter((v) => onSale(v) && (colourId === null || v.colourId === colourId))
      .map((v) => v.sizeId),
  );
  return [...sizeCodes(product, vocabularies)]
    .filter(([id]) => held.has(id))
    .map(([, code]) => code);
}
