import { z } from "zod";

import {
  cents,
  count,
  fact,
  grams,
  instant,
  payload,
  percent,
  subjectLabel,
  type JournalFactFamily,
} from "./fact.js";

/**
 * **Le catalogue de la Folie Shop** — les grilles de tailles, les couleurs,
 * les catégories, les produits et leurs déclinaisons, les collections
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.1 à 5.11 et § 6). Écrits
 * par les handlers de `folie-shop/catalogue/`, par `journal.append`, dans la
 * transaction du geste.
 *
 * Le préfixe `folie_shop_` range ces faits sous l'application : le catalogue
 * impose la forme `sujet.verbe` (un seul point), le sujet porte donc le bloc.
 * Une grille, une couleur, une catégorie ou un produit s'y cite par son nom
 * français figé à l'écriture (`subjectLabel`), une taille par son code, une
 * déclinaison par son SKU.
 *
 * Un fait de produit porte sa catégorie, un fait de déclinaison son produit,
 * sa catégorie, ses valeurs d'axe et son prix (§ 6) : l'analytics se bâtira
 * sur eux sans relire les tables du catalogue.
 */

/** Un fait qui ne dit que son sujet. */
const named = () => fact(payload({ subjectLabel: subjectLabel() }));

/** Un avant / après en texte : un nom, une couleur, un ordre de tailles. */
const change = () =>
  fact(payload({ subjectLabel: subjectLabel(), from: z.string(), to: z.string() }));

/** Un geste sur une taille de la grille, citée par son code. */
const onSize = () => fact(payload({ subjectLabel: subjectLabel(), code: z.string().min(1) }));

/** Un geste sur un produit d'une collection : le produit, par identifiant et par nom. */
const onMember = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      productId: z.string().min(1),
      product: z.string().min(1),
      ...extra,
    }),
  );

/** Un fait de produit : son nom et sa catégorie. */
const onProduct = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  fact(payload({ subjectLabel: subjectLabel(), categoryId: z.string().min(1), ...extra }));

/**
 * Un fait de déclinaison, cité par son SKU : son produit, sa catégorie, ses
 * valeurs d'axe — identifiants ET libellés figés à l'écriture (code de
 * taille, nom français de la couleur, libellé français du format), `null`
 * pour un axe vide — et son prix TTC (`null` : sans prix).
 */
const onVariant = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      productId: z.string().min(1),
      product: z.string().min(1),
      categoryId: z.string().min(1),
      sizeId: z.string().nullable(),
      colourId: z.string().nullable(),
      formatId: z.string().nullable(),
      sizeCode: z.string().nullable(),
      colour: z.string().nullable(),
      format: z.string().nullable(),
      priceCents: cents().nullable(),
      ...extra,
    }),
  );

export const FOLIE_SHOP_CATALOGUE_FACTS = {
  "folie_shop_size_chart.declared": fact(payload({ subjectLabel: subjectLabel(), count: count() })),
  "folie_shop_size_chart.renamed": change(),
  "folie_shop_size_chart.size_added": onSize(),
  /** `from` et `to` : les codes dans l'ordre, séparés par une virgule. */
  "folie_shop_size_chart.sizes_reordered": change(),
  "folie_shop_size_chart.size_retired": onSize(),
  "folie_shop_size_chart.size_restored": onSize(),
  "folie_shop_size_chart.measurements_set": fact(
    payload({ subjectLabel: subjectLabel(), code: z.string().min(1), count: count() }),
  ),
  "folie_shop_size_chart.archived": named(),
  "folie_shop_size_chart.restored": named(),
  "folie_shop_size_chart.deleted": named(),
  /** `value` : le `#RRGGBB` de la pastille. */
  "folie_shop_colour.declared": fact(payload({ subjectLabel: subjectLabel(), value: z.string() })),
  "folie_shop_colour.renamed": change(),
  "folie_shop_colour.hex_changed": change(),
  "folie_shop_colour.archived": named(),
  "folie_shop_colour.restored": named(),
  "folie_shop_colour.deleted": named(),
  /** `slug` : l'adresse de sa page à la déclaration. */
  "folie_shop_category.declared": fact(payload({ subjectLabel: subjectLabel(), slug: z.string() })),
  "folie_shop_category.renamed": change(),
  "folie_shop_category.template_changed": named(),
  /** `from` et `to` : le nom français de l'ancien et du nouveau parent, `null` pour la racine. */
  "folie_shop_category.moved": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: z.string().nullable(),
      to: z.string().nullable(),
    }),
  ),
  "folie_shop_category.rank_changed": fact(
    payload({ subjectLabel: subjectLabel(), from: count(), to: count() }),
  ),
  /** `from` : l'ancienne adresse, qui redirige désormais vers `to`. */
  "folie_shop_category.slug_changed": change(),
  "folie_shop_category.seo_changed": named(),
  "folie_shop_category.archived": named(),
  "folie_shop_category.restored": named(),
  "folie_shop_category.deleted": named(),
  /** `code` : la racine des SKU de ses déclinaisons. */
  "folie_shop_product.drafted": onProduct({ code: z.string().min(1) }),
  "folie_shop_product.renamed": onProduct({ from: z.string(), to: z.string() }),
  /** `from` et `to` : le nom français de l'ancienne et de la nouvelle catégorie. */
  "folie_shop_product.moved": onProduct({ from: z.string(), to: z.string() }),
  /** Ce que portent les axes après le geste ; `sizeChartId` : `null` sans axe taille. */
  "folie_shop_product.axes_declared": onProduct({
    sizeChartId: z.string().nullable(),
    colours: count(),
    formats: count(),
  }),
  /** `from` et `to` : le SKU de l'ancienne (`null` : aucune) et de la nouvelle déclinaison par défaut. */
  "folie_shop_product.default_variant_changed": onProduct({
    from: z.string().nullable(),
    to: z.string(),
  }),
  /** La référence de modèle et l'atelier après le geste ; `null` partout : effacée. */
  "folie_shop_product.production_reference_changed": onProduct({
    productionReference: z.string().nullable(),
    workshop: z.string().nullable(),
  }),
  /**
   * L'étiquette après le geste, figée à l'écriture : `composition` en clair
   * (« 95 % coton, 5 % élasthanne », `null` : pas dite), `fibres`
   * et `percents` les codes et parts dans le même ordre ; `careInstructions`
   * les codes des symboles et `care` leurs libellés ; chaque pays par code
   * ISO et par nom, `null` : pas dit ; `recycledPercent` la part recyclée.
   */
  "folie_shop_product.garment_changed": onProduct({
    composition: z.string().nullable(),
    fibres: z.array(z.string().min(1)),
    percents: z.array(count()),
    careInstructions: z.array(z.string().min(1)),
    care: z.array(z.string().min(1)),
    weavingCountry: z.string().nullable(),
    weavingCountryName: z.string().nullable(),
    dyeingCountry: z.string().nullable(),
    dyeingCountryName: z.string().nullable(),
    makingCountry: z.string().nullable(),
    makingCountryName: z.string().nullable(),
    recycledPercent: percent().nullable(),
  }),
  /** La coupe par code et libellé, la taille du mannequin par identifiant et code, sa hauteur ; `null` : non dite. */
  "folie_shop_product.fit_changed": onProduct({
    fit: z.string().nullable(),
    fitLabel: z.string().nullable(),
    modelSizeId: z.string().nullable(),
    modelSizeCode: z.string().nullable(),
    modelHeightCm: count().nullable(),
  }),
  /** Les URL de la galerie générale après le geste, dans l'ordre ; `count` : combien. */
  "folie_shop_product.gallery_changed": onProduct({
    images: z.array(z.string().min(1)),
    count: count(),
  }),
  /** La galerie d'une couleur après le geste : la couleur par identifiant et nom, ses URL dans l'ordre. */
  "folie_shop_product.colour_media_changed": onProduct({
    colourId: z.string().min(1),
    colour: z.string().min(1),
    images: z.array(z.string().min(1)),
    count: count(),
  }),
  /** `from` : l'ancienne adresse, qui redirige désormais vers `to` ; `null` : la première donnée. */
  "folie_shop_product.slug_changed": onProduct({
    from: z.string().nullable(),
    to: z.string().min(1),
  }),
  /** Le titre et la description pour les moteurs de recherche après le geste, en français ; `null` : non donnés. */
  "folie_shop_product.seo_changed": onProduct({
    seoTitle: z.string().nullable(),
    seoDescription: z.string().nullable(),
  }),
  /**
   * La mise en ligne : l'adresse de la page, le nom français de la catégorie,
   * et les déclinaisons mises en vente (`count`, et leurs SKU).
   */
  "folie_shop_product.published": onProduct({
    slug: z.string().min(1),
    category: z.string().min(1),
    count: count(),
    skus: z.array(z.string().min(1)),
  }),
  /** La sortie de la boutique : l'adresse, la catégorie, les déclinaisons qui étaient en vente. */
  "folie_shop_product.unpublished": onProduct({
    slug: z.string().min(1),
    category: z.string().min(1),
    count: count(),
  }),
  "folie_shop_product.archived": onProduct(),
  "folie_shop_product.restored": onProduct(),
  /**
   * `code` : la racine de ses SKU, que la confirmation répète (§ 5.7) ;
   * `releasedSkus` : ses déclinaisons supprimées avec lui, dont les
   * codes-barres sont libérés ; facultatif, des faits déjà écrits n'en portent pas.
   */
  "folie_shop_product.deleted": onProduct({
    code: z.string().min(1),
    releasedSkus: z.array(z.string().min(1)).optional(),
  }),
  /** `slug` : l'adresse de sa page à la déclaration. */
  "folie_shop_collection.declared": fact(
    payload({ subjectLabel: subjectLabel(), slug: z.string() }),
  ),
  "folie_shop_collection.renamed": change(),
  /** `from` : l'ancienne adresse, qui redirige désormais vers `to`. */
  "folie_shop_collection.slug_changed": change(),
  /** `position` : sa place dans la collection, 0 en tête. */
  "folie_shop_collection.product_added": onMember({ position: count() }),
  "folie_shop_collection.product_removed": onMember(),
  /** `productIds` : les produits dans le nouvel ordre ; `count` : combien. */
  "folie_shop_collection.reordered": fact(
    payload({
      subjectLabel: subjectLabel(),
      productIds: z.array(z.string().min(1)),
      count: count(),
    }),
  ),
  /** La fenêtre d'affichage ; `null` : un bord ouvert. */
  "folie_shop_collection.scheduled": fact(
    payload({
      subjectLabel: subjectLabel(),
      startsAt: instant().nullable(),
      endsAt: instant().nullable(),
    }),
  ),
  /** `from` et `to` : l'URL de médiathèque de la couverture, `null` : aucune. */
  "folie_shop_collection.cover_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: z.string().nullable(),
      to: z.string().nullable(),
    }),
  ),
  "folie_shop_collection.seo_changed": named(),
  "folie_shop_collection.archived": named(),
  "folie_shop_collection.restored": named(),
  "folie_shop_collection.deleted": named(),
  "folie_shop_variant.added": onVariant(),
  /** `fromCents` : le prix d'avant, `null` pour le premier posé ; `priceCents` : le nouveau. */
  "folie_shop_variant.price_changed": onVariant({ fromCents: cents().nullable() }),
  "folie_shop_variant.discontinued": onVariant(),
  "folie_shop_variant.reactivated": onVariant(),
  "folie_shop_variant.deleted": onVariant(),
  /**
   * Le colis posé, millimètres et grammes ; `null` partout : la déclinaison
   * reprend le colis par défaut de sa catégorie.
   */
  "folie_shop_variant.package_changed": onVariant({
    lengthMm: count().nullable(),
    widthMm: count().nullable(),
    heightMm: count().nullable(),
    weightGrams: grams().nullable(),
  }),
  /** `from` et `to` : le code-barres tel que saisi, `null` : aucun. */
  "folie_shop_variant.barcode_changed": onVariant({
    from: z.string().nullable(),
    to: z.string().nullable(),
  }),
  /** Le fournisseur et sa référence après le geste ; `null` partout : effacée. */
  "folie_shop_variant.supplier_reference_changed": onVariant({
    supplier: z.string().nullable(),
    supplierReference: z.string().nullable(),
  }),
} as const satisfies JournalFactFamily;
