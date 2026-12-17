import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  ProductDetailView,
  ProductIngredientAllergensView,
  ProductLineageView,
  ProductReadinessView,
  ProductEditorialView,
  ProductListView,
  ProductListScreenView,
  ProductComplianceWarningView,
  ProductView,
  VariantNutritionView,
  VariantView,
  LocalizedText,
  CatalogueAudience,
  SetVariantMinQuantitiesPayload,
  SetProductAudiencePayload,
  AddProductVariantPayload,
  AlignVariantPayload,
  CreateProductPayload,
  ProductEditorialPayload,
  RenameProductVariantPayload,
  SaveVariantAllergensPayload,
  SaveVariantNutritionPayload,
  SetProductMediaPayload,
  SetProductVatPayload,
  SetVariantShopNamePayload,
  UpdateProductIdentityPayload,
} from '@lfd/pim-contracts';
import {
  SOURCE_LOCALE,
  type ProductSaleUnitUsageView,
  type VariantAspect,
} from '@lfd/pim-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../shared/gesture-intents';
import { API_BASE_URL } from '../data/api';
import { EMPTY_NUTRITION, type NutritionValues } from '../data/models';
import type { Product, ProductKind, Variant } from '../data/models';
import type { CreatedIdResponse } from '@lfd/contracts';
import type {
  SetProductOperationOnlyPayload,
  SetVariantCustomRecipePayload,
  SetVariantAudiencePayload,
  SetProductColdRequirementPayload,
  UpdateVariantPricingPayload,
} from '@lfd/pim-contracts';

// Formes RENDUES par l'API = vues du contrat `@lfd/pim-contracts`. `priceCents`
// HT canonique ; le front l'expose en euros dans `priceEur` (TTC/HT relève de la
// couche pricing, différé). Canaux/flags neutralisés (contexte commerce).

/** Le type vit dans le modèle ; réexporté ici pour ses appelants historiques. */
export type { NutritionValues } from '../data/models';

/** Couche éditoriale à plat (FR), champs vides = chaîne vide — pour l'édition. */
/**
 * La couche éditoriale, dans toutes ses langues. `brand` reste une chaîne : une
 * marque est un nom propre, elle ne se traduit pas.
 *
 * `null` plutôt que `''` pour l'absence : une valeur localisée absente n'a pas
 * de langue source, et `{ fr: '' }` serait comptée comme renseignée par tout ce
 * qui lit les locales remplies.
 */
export interface EditorialFields {
  readonly descriptionShort: LocalizedText | null;
  readonly descriptionLong: LocalizedText | null;
  readonly story: LocalizedText | null;
  readonly pairing: LocalizedText | null;
  readonly brand: string;
  readonly seoTitle: LocalizedText | null;
  readonly seoDescription: LocalizedText | null;
}

/**
 * Un visuel attaché : son rôle, son URL, son texte alternatif.
 *
 * Les dimensions sont **lues, jamais renvoyées** : le serveur les a mesurées
 * dans les octets au dépôt, et les relit lui-même au rattachement. Elles ne
 * servent ici qu'à réserver la place de l'aperçu — sans elles la liste saute au
 * chargement. `null`/absent = visuel saisi par son URL, qu'on n'héberge pas.
 */
export interface MediaSlot {
  role: string;
  url: string;
  /** L'étiquette de la bibliothèque — courte, non traduite, faite pour
   *  RETROUVER. Distincte du texte alternatif, qui DÉCRIT. `''` = pas nommé. */
  name: string;
  /** Le SEUL champ d'image qui se traduit. */
  alt?: LocalizedText;
  readonly width?: number | null;
  readonly height?: number | null;
  /** Le poids du fichier. `null` = pas mesuré (visuel saisi par son URL). */
  readonly bytes?: number | null;
  /** Le type constaté dans les octets au dépôt. `null` = pas mesuré. */
  readonly contentType?: string | null;
}

/** Détail complet pour la page d'édition : produit + éditorial + fiche + visuels. */
export interface ProductDetail {
  readonly product: Product;
  readonly editorial: EditorialFields;
  /** Allergènes de la déclinaison par défaut ; `null` = fiche non renseignée. */
  readonly allergens: readonly string[] | null;
  readonly mayContain: readonly string[];
  readonly nutrition: NutritionValues;
  /** Les visuels attachés, dans l'ordre. Relus depuis peu : ils ne l'étaient pas. */
  readonly media: readonly MediaSlot[];
  /** La signature « publiable », si quelqu'un s'est prononcé. */
  readonly readiness: ProductReadinessView | null;
  /**
   * La signature vaut-elle encore ? `false` quand personne n'a signé.
   *
   * Elle vient du SERVEUR et ne se recalcule pas ici. L'écran la comparait
   * lui-même à `contentUpdatedAt` — une mesure fausse dans les deux sens :
   * publier périmait la signature qui justifiait la publication, et un
   * enregistrement de section ne la périmait pas puisque la page ne relisait
   * jamais la date (audit 2026-09-01, tranches 3 et 7).
   */
  readonly readinessStale: boolean;
  /** D'où vient la fiche, et ce que ses déclinaisons archivées sont devenues. */
  readonly lineage: ProductLineageView;
}

function toNutritionValues(nutrition: VariantNutritionView | null): NutritionValues {
  return nutrition === null
    ? EMPTY_NUTRITION
    : {
        energyKcal: nutrition.energyKcal,
        fatG: nutrition.fatG,
        saturatedFatG: nutrition.saturatedFatG,
        carbsG: nutrition.carbsG,
        sugarsG: nutrition.sugarsG,
        proteinG: nutrition.proteinG,
        saltG: nutrition.saltG,
        glycemicIndex: nutrition.glycemicIndex,
      };
}

function toEditorialFields(editorial: ProductEditorialView | null): EditorialFields {
  return {
    descriptionShort: editorial?.descriptionShort ?? null,
    descriptionLong: editorial?.descriptionLong ?? null,
    story: editorial?.story ?? null,
    pairing: editorial?.pairing ?? null,
    brand: editorial?.brand ?? '',
    seoTitle: editorial?.seoTitle ?? null,
    seoDescription: editorial?.seoDescription ?? null,
  };
}

function defaultVariant(product: ProductView): VariantView | undefined {
  return product.variants.find((variant) => variant.isDefault) ?? product.variants[0];
}

/**
 * La déclinaison ENTIÈRE, et non trois champs.
 *
 * Elle n'en portait que cinq, parce que la page n'en éditait qu'une : le prix,
 * le poids et la fiche réglementaire étaient aplatis sur le produit comme s'ils
 * lui appartenaient. Ils appartiennent à un ARTICLE, et une fiche peut en avoir
 * plusieurs — la page ne pouvait donc pas en montrer un second sans redemander
 * au serveur ce qu'il venait de rendre.
 */
function toVariant(variant: VariantView): Variant {
  return {
    id: variant.id,
    sku: variant.sku,
    name: variant.name,
    internalLabel: variant.internalLabel,
    isDefault: variant.isDefault,
    isDiscontinued: variant.isDiscontinued,
    customRecipe: variant.customRecipe,
    audience: variant.audience ?? null,
    position: variant.position,
    priceCents: variant.priceCents,
    weightGrams: variant.weightGrams,
    proPriceMillicents: variant.proPriceMillicents,
    proPricePerKgMillicents: variant.proPricePerKgMillicents,
    publicPricePerKgTtcCents: variant.publicPricePerKgTtcCents,
    pricePerKgShownPublic: variant.pricePerKgShownPublic,
    pricePerKgShownPro: variant.pricePerKgShownPro,
    saleUnit: variant.saleUnit,
    weightMinGrams: variant.weightMinGrams,
    weightStepGrams: variant.weightStepGrams,
    hasBeenPublished: variant.hasBeenPublished,
    regulatoryFollowsDefault: variant.regulatoryFollowsDefault,
    nutritionFollowsDefault: variant.nutritionFollowsDefault,
    pricingFollowsDefault: variant.pricingFollowsDefault,
    minQuantities: variant.minQuantities,
    ...(variant.orderMultiples === undefined ? {} : { orderMultiples: variant.orderMultiples }),
    minQuantityFollowsDefault: variant.minQuantityFollowsDefault,
    // Les deux moitiés de la déclaration viennent d'UNE ligne : `allergenSheet`
    // absent = personne ne s'est prononcé, et il n'y a alors pas non plus de
    // traces. Les lire séparément rouvrirait la divergence que la séparation
    // des allergènes et de la nutrition a fermée (2026-09-22).
    allergens: variant.allergenSheet === null ? null : [...variant.allergenSheet.declared],
    mayContain: [...(variant.allergenSheet?.mayContain ?? [])],
    nutrition: toNutritionValues(variant.nutrition),
  };
}

/**
 * Backend → modèle front. Le prix/poids viennent de la déclinaison par défaut ;
 * `workflowFlags` n'est plus porté (différé). `descriptionFr` n'existe que sur le
 * détail enrichi.
 */
export function backendToProduct(
  product: ProductView,
  editorial?: { descriptionShort: LocalizedText | null } | null,
): Product {
  const base = defaultVariant(product);
  const price = base?.priceCents;
  const weight = base?.weightGrams;
  const description = editorial?.descriptionShort?.[SOURCE_LOCALE];
  return {
    id: product.id,
    sku: product.sku,
    name: product.name,
    kind: product.kind,
    categoryId: product.categoryId,
    status: product.status,
    variants: product.variants.map(toVariant),
    vatByContext: product.vatByContext,
    operationOnly: product.operationOnly,
    requiresCold: product.requiresCold,
    audience: product.audience,
    slug: product.slug,
    ...(price === null || price === undefined ? {} : { priceEur: price / 100 }),
    ...(weight === null || weight === undefined ? {} : { weightGrams: weight }),
    ...(description === null || description === undefined || description === ''
      ? {}
      : { descriptionFr: description }),
    workflowFlags: [],
  };
}

export interface CreateProductInput {
  readonly name: LocalizedText;
  readonly kind: ProductKind;
  readonly categoryId: string;
  readonly allergens?: readonly string[] | undefined;
  /** Les traces « peut contenir » — des allergènes, déclarés à un autre titre. */
  readonly mayContain?: readonly string[] | undefined;
  readonly descriptionFr?: string | undefined;
  readonly priceEur?: number | undefined;
  readonly weightGrams?: number | undefined;
}

/**
 * Accès produits **réel** — parle au backend (`catalogue/products`). Remplace la
 * branche LocalDb pour tout le domaine produit. Les signatures restent des
 * `Promise`, les pages ne voient pas la couche réseau.
 */
@Injectable({ providedIn: 'root' })
export class ProductHttpApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  async list(): Promise<Product[]> {
    const rows = await firstValueFrom(this.http.get<ProductListView[]>(this.url('products')));
    return rows.map(listRowToProduct);
  }

  /**
   * La liste de l'écran, avec le numéro `pim` lu avant elle : le store le
   * retient pour que le veilleur ignore l'écho de son propre geste.
   */
  async listScreen(): Promise<ProductListing> {
    const screen = await firstValueFrom(
      this.http.get<ProductListScreenView>(this.url('products/screen')),
    );
    return { version: screen.version, items: screen.items.map(listRowToProduct) };
  }

  /**
   * Les constats de conformité d'UNE fiche — le jugement UNIQUE du serveur,
   * celui-là même qui refuse l'activation. Vide = aucun constat ; le front ne
   * le recalcule pas. La liste, elle, les lit dans sa propre réponse.
   */
  async complianceWarningsOf(productId: string): Promise<readonly ProductComplianceWarningView[]> {
    return firstValueFrom(
      this.http.get<ProductComplianceWarningView[]>(this.url('products/compliance-warnings'), {
        params: { productId },
      }),
    );
  }

  /**
   * Une fiche inconnue se lit `null`, que l'API le dise par `null` ou par un
   * 404 : l'écran la montre « introuvable » dans les deux cas. Toute autre
   * erreur remonte.
   */
  private async detailRow(id: string): Promise<ProductDetailView | null> {
    try {
      return await firstValueFrom(
        this.http.get<ProductDetailView | null>(this.url(`products/${id}`)),
      );
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  async get(id: string): Promise<Product | null> {
    const row = await this.detailRow(id);
    return row === null ? null : backendToProduct(row, row.editorial);
  }

  /** Détail complet pour l'édition : produit mappé + éditorial à plat. */
  async getDetail(id: string): Promise<ProductDetail | null> {
    const row = await this.detailRow(id);
    if (row === null) {
      return null;
    }
    const base = defaultVariant(row);
    return {
      product: backendToProduct(row, row.editorial),
      editorial: toEditorialFields(row.editorial),
      allergens: base?.allergenSheet?.declared ?? null,
      mayContain: base?.allergenSheet?.mayContain ?? [],
      nutrition: toNutritionValues(base?.nutrition ?? null),
      media: row.media.map((item) => ({
        role: item.role,
        url: item.url,
        name: item.name,
        alt: item.alt,
        width: item.width,
        height: item.height,
        bytes: item.bytes,
        contentType: item.contentType,
      })),
      readiness: row.readiness,
      readinessStale: row.readinessStale,
      lineage: row.lineage,
    };
  }

  /**
   * Déclare la fiche publiable — une signature, pas une mise en vente.
   *
   * Rend la déclaration inscrite, seule route de mutation à rendre autre chose
   * qu'un identifiant : l'écran doit repeindre la date et l'auteur, et les
   * relire coûterait un aller-retour de plus pour ce que le serveur vient
   * d'écrire.
   */
  async declareReady(id: string): Promise<ProductReadinessView | null> {
    return await firstValueFrom(
      this.http.put<ProductReadinessView | null>(this.url(`products/${id}/ready`), {}),
    );
  }

  /** Retire la signature — l'inverse de {@link declareReady} (décision de Hugo, 2026-10-26). */
  async withdrawReady(id: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(this.url(`products/${id}/ready`)));
  }

  /**
   * Crée le produit puis, si un prix/poids est fourni, tarife sa déclinaison par
   * défaut (le backend ne les prend pas à la création). La description part dans
   * l'éditorial du produit. `intentKey` : la clé du geste « Créer » — un
   * réessai après un tarif refusé retombe sur la même fiche.
   */
  async create(input: CreateProductInput, intentKey: string): Promise<CreatedIdResponse> {
    const created = await firstValueFrom(
      this.http.post<CreatedIdResponse>(
        this.url('products'),
        {
          name: input.name,
          kind: input.kind,
          categoryId: input.categoryId,
          ...(input.allergens === undefined ? {} : { allergens: [...input.allergens] }),
          ...(input.mayContain === undefined || input.mayContain.length === 0
            ? {}
            : { mayContain: [...input.mayContain] }),
          ...(input.descriptionFr === undefined || input.descriptionFr === ''
            ? {}
            : { editorial: { descriptionShort: { fr: input.descriptionFr } } }),
        } satisfies CreateProductPayload,
        intentOptions(intentKey),
      ),
    );
    if (input.priceEur !== undefined || input.weightGrams !== undefined) {
      await this.applyInitialPricing(created.id, input);
    }
    return created;
  }

  /** Section Identité — nom + nature + famille en une requête (pas de micro-PUT). */
  saveIdentity(
    id: string,
    input: { name: LocalizedText; kind: ProductKind; categoryId: string },
  ): Promise<void> {
    const payload: UpdateProductIdentityPayload = input;
    return this.put(`products/${id}/identity`, payload);
  }

  /** Où chaque déclinaison de la fiche a déjà servi (`saisir-un-prix.md`, § 3). */
  saleUnitUsage(id: string): Promise<ProductSaleUnitUsageView> {
    return firstValueFrom(
      this.http.get<ProductSaleUnitUsageView>(this.url(`products/${id}/sale-unit-usage`)),
    );
  }

  /** Section Tarif & logistique — prix + poids de la déclinaison en une requête. */
  savePricing(id: string, variantId: string, input: UpdateVariantPricingPayload): Promise<void> {
    return this.put(`products/${id}/variants/${variantId}/pricing`, input);
  }

  /**
   * Section **Visuels** — la liste entière, dans son ordre.
   *
   * Un remplacement : ce que l'écran affiche fait foi. Ce panneau n'avait aucune
   * route ; on pouvait attacher des images à la création, et plus jamais.
   */
  /*
   * 🔴 **Le dépôt a quitté le client du référentiel le 2026-09-23.** Il visait
   * `POST /media`, c'est-à-dire la médiathèque : une fiche envoyait des octets
   * à un bloc qui n'est pas le sien. Le dépôt se fait dans la médiathèque, par
   * `MediaImagesApi` — et la fiche ne fait que RATTACHER une URL.
   */

  /**
   * Ajoute une **déclinaison** à la fiche.
   *
   * Le nom seul : le rang, la référence et l'alignement réglementaire sont
   * décidés par le serveur. Les proposer ici donnerait à l'écran une opinion sur
   * une référence qu'il ne sait pas rendre unique. `intentKey` : un double
   * clic n'ajoute qu'une déclinaison.
   */
  async addVariant(productId: string, name: LocalizedText, intentKey: string): Promise<string> {
    const { id } = await firstValueFrom(
      this.http.post<CreatedIdResponse>(
        this.url(`products/${productId}/variants`),
        { name } satisfies AddProductVariantPayload,
        intentOptions(intentKey),
      ),
    );
    return id;
  }

  /**
   * **Rebaptise une déclinaison** — son libellé interne, l'onglet
   * (`plan-identite-de-declinaison.md`, I5).
   *
   * Le libellé seul : la référence est immuable — elle est dictée au labo et sert de
   * clé de rapprochement dans les envois — et les options décrivent l'article,
   * pas la façon de l'appeler.
   */
  renameVariant(productId: string, variantId: string, label: string): Promise<void> {
    return this.put(`products/${productId}/variants/${variantId}/name`, {
      label,
    } satisfies RenameProductVariantPayload);
  }

  /**
   * **Le nom de boutique d'une déclinaison**, et ses langues — enregistré seul
   * (`plan-identite-de-declinaison.md`, § 3).
   */
  setVariantShopName(productId: string, variantId: string, name: LocalizedText): Promise<void> {
    return this.put(`products/${productId}/variants/${variantId}/shop-name`, {
      name,
    } satisfies SetVariantShopNamePayload);
  }

  /**
   * **Archive une déclinaison** — hors vente, en base ; sa référence n'est
   * jamais réattribuée (`plan-gestes-de-declinaison.md`, G1).
   */
  async discontinueVariant(productId: string, variantId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(this.url(`products/${productId}/variants/${variantId}/discontinue`), {}),
    );
  }

  /**
   * **En fait la déclinaison par défaut** — celles qui suivaient le défaut la
   * suivent ; elle reçoit en propre ce qu'elle voyait (G4).
   */
  async makeVariantDefault(productId: string, variantId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        this.url(`products/${productId}/variants/${variantId}/make-default`),
        {},
      ),
    );
  }

  /** **La désarchive** — refusé pour une déclinaison devenue un produit. */
  async restoreVariant(productId: string, variantId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(this.url(`products/${productId}/variants/${variantId}/restore`), {}),
    );
  }

  /** **En fait un produit**, né inactif ; rend l'id de la nouvelle fiche (G2). */
  async detachVariant(productId: string, variantId: string): Promise<string> {
    const { id } = await firstValueFrom(
      this.http.post<CreatedIdResponse>(
        this.url(`products/${productId}/variants/${variantId}/detach`),
        {},
      ),
    );
    return id;
  }

  /**
   * « Cette déclinaison suit celle par défaut, sur cette section. »
   *
   * Un `PUT` de l'état de la case, jamais une bascule : deux clics rapides sur
   * une bascule laisseraient l'écran et la base en désaccord sans un mot.
   */
  alignVariant(
    productId: string,
    variantId: string,
    aspect: VariantAspect,
    aligned: boolean,
  ): Promise<void> {
    return this.put(`products/${productId}/variants/${variantId}/alignment`, {
      aspect,
      aligned,
    } satisfies AlignVariantPayload);
  }

  /**
   * La dérogation de TVA de la fiche — carte VIDE comprise, qui la rend à sa
   * famille. Un `PUT` de remplacement comme les autres sections : l'écran envoie
   * ce qu'il affiche.
   */
  saveVat(id: string, vatByContext: Readonly<Record<string, string>>): Promise<void> {
    return this.put(`products/${id}/vat`, { vatByContext } satisfies SetProductVatPayload);
  }

  saveMedia(id: string, media: readonly MediaSlot[]): Promise<void> {
    return this.put(`products/${id}/media`, {
      media: media.map((slot) => ({
        role: slot.role,
        url: slot.url,
        name: slot.name,
        ...(slot.alt === undefined ? {} : { alt: slot.alt }),
      })),
    } satisfies SetProductMediaPayload);
  }

  /** Section Communication — couche éditoriale complète (une requête). */
  saveEditorial(id: string, editorial: EditorialFields): Promise<void> {
    // `null` et absent se valent côté serveur ; le contrat ne dit que l'absence.
    const payload: ProductEditorialPayload = {
      descriptionShort: editorial.descriptionShort ?? undefined,
      descriptionLong: editorial.descriptionLong ?? undefined,
      story: editorial.story ?? undefined,
      pairing: editorial.pairing ?? undefined,
      brand: editorial.brand,
      seoTitle: editorial.seoTitle ?? undefined,
      seoDescription: editorial.seoDescription ?? undefined,
    };
    return this.put(`products/${id}/editorial`, payload);
  }

  /**
   * Section **Allergènes** — les codes présents et les traces.
   *
   * Une route à elle, depuis le 2026-09-22 : la précédente remplaçait la fiche
   * ENTIÈRE, donc enregistrer une calorie effaçait ce qu'on ne renvoyait pas
   * (plan `plan-separer-allergenes-et-nutrition.md`, §1).
   *
   * `mayContain` part TOUJOURS, vide compris : le serveur lit une absence comme
   * un effacement, et une fiche sans trace est un fait, pas une omission.
   */
  saveVariantAllergens(
    id: string,
    variantId: string,
    input: { allergens: readonly string[]; mayContain: readonly string[] },
  ): Promise<void> {
    return this.put(`products/${id}/variants/${variantId}/allergens`, {
      allergens: [...input.allergens],
      mayContain: [...input.mayContain],
    } satisfies SaveVariantAllergensPayload);
  }

  /**
   * Section **Valeurs nutritionnelles** — les sept valeurs de l'annexe XV et
   * l'indice glycémique, à plat. Aucun code d'allergène.
   *
   * ⚠️ La route **refuse (400)** un corps qui porte `allergens` ou
   * `mayContain` : sur du réglementaire, un `200` qui n'écrit rien est pire
   * qu'un refus (§7 du plan). Ne rien y ajouter « au cas où ».
   *
   * Les `null` sont omis, pas envoyés : le contrat n'accepte que des nombres,
   * et « inconnu » n'est pas « zéro ».
   */
  saveVariantNutrition(id: string, variantId: string, values: NutritionValues): Promise<void> {
    // `undefined` ne part pas sur le fil : une valeur inconnue est omise.
    const nutrition: SaveVariantNutritionPayload = {
      energyKcal: values.energyKcal ?? undefined,
      fatG: values.fatG ?? undefined,
      saturatedFatG: values.saturatedFatG ?? undefined,
      carbsG: values.carbsG ?? undefined,
      sugarsG: values.sugarsG ?? undefined,
      proteinG: values.proteinG ?? undefined,
      saltG: values.saltG ?? undefined,
      glycemicIndex: values.glycemicIndex ?? undefined,
    };
    return this.put(`products/${id}/variants/${variantId}/nutrition`, nutrition);
  }

  /** Mise en vente. Le back refuse si une déclinaison active n'a pas de fiche. */
  publish(id: string): Promise<void> {
    return this.putEmpty(`products/${id}/publish`);
  }

  /** Retrait de la vente : le produit redevient brouillon, pas archivé. */
  unpublish(id: string): Promise<void> {
    return this.putEmpty(`products/${id}/unpublish`);
  }

  archive(id: string): Promise<void> {
    return this.putEmpty(`products/${id}/archive`);
  }

  /** Supprime une fiche ARCHIVÉE (soft delete) ; le serveur refuse tout autre état (409). */
  async deleteProduct(id: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(this.url(`products/${id}`)));
  }

  restore(id: string): Promise<void> {
    return this.putEmpty(`products/${id}/restore`);
  }

  /**
   * Ce que la **composition** de la fiche mentionne comme allergènes.
   *
   * Une aide de saisie, sans valeur de contrôle : la liste d'ingrédients est
   * éditoriale, donc une réponse vide veut dire « rien à proposer », jamais
   * « rien à ajouter ». Cf. les trois interdits de
   * `ProductIngredientAllergensView` (D5).
   *
   * ⚠️ Pas de `this.url()` : cette route vit sur le contrôleur des ingrédients,
   * dont le chemin de base est VIDE — elle est sous `products/:id/…` et non
   * sous `catalogue/products/:id/…`. Y passer rendrait un 404 que rien ne
   * distinguerait d'une fiche sans composition.
   *
   * On ne garde que `citedByIngredients` : l'écart par déclinaison
   * (`variants[].citedNotDeclared`) porte sur ce qui est ENREGISTRÉ, alors que
   * la section compare à ce qui est à l'écran — et le formulaire n'édite de
   * toute façon qu'une déclinaison. La maille du cité est le produit.
   */
  async citedAllergens(id: string): Promise<readonly string[]> {
    const row = await firstValueFrom(
      this.http.get<ProductIngredientAllergensView>(
        `${this.base}/products/${id}/ingredient-allergens`,
      ),
    );
    return row.citedByIngredients;
  }

  private async applyInitialPricing(id: string, input: CreateProductInput): Promise<void> {
    const detail = await this.get(id);
    const variantId = detail?.variants.find((v) => v.isDefault)?.id;
    if (variantId === undefined) {
      return;
    }
    await this.savePricing(id, variantId, {
      priceCents: input.priceEur === undefined ? null : Math.round(input.priceEur * 100),
      weightGrams: input.weightGrams === undefined ? null : input.weightGrams,
    });
  }

  /**
   * **Vendu seulement pendant une opération** — une écriture à part, journalisée
   * par le serveur (`product.operation_only_changed`), hors de l'enregistrement
   * des sections : le drapeau n'appartient à aucune d'elles.
   */
  async setOperationOnly(id: string, operationOnly: boolean): Promise<void> {
    const payload: SetProductOperationOnlyPayload = { operationOnly };
    await this.put(`products/${id}/operation-only`, payload);
  }

  /**
   * **Sur mesure, par déclinaison** — une écriture à part, journalisée par le
   * serveur (`product.variant_custom_recipe_changed`), hors de l'enregistrement
   * des sections.
   */
  async setVariantCustomRecipe(
    productId: string,
    variantId: string,
    customRecipe: boolean,
  ): Promise<void> {
    const payload: SetVariantCustomRecipePayload = { customRecipe };
    await this.put(`products/${productId}/variants/${variantId}/custom-recipe`, payload);
  }

  /**
   * **L'audience d'une déclinaison** (`plan-audience-par-declinaison.md`, A1) —
   * une écriture à part, journalisée par le serveur
   * (`product.variant_audience_changed`) ; `null` = elle suit sa fiche. Le
   * serveur refuse le défaut et une fiche qui ne montre pas chaque déclinaison.
   */
  async setVariantAudience(
    productId: string,
    variantId: string,
    audience: CatalogueAudience | null,
  ): Promise<void> {
    const payload: SetVariantAudiencePayload = { audience };
    await this.put(`products/${productId}/variants/${variantId}/audience`, payload);
  }

  /**
   * **Demande le froid** — une écriture à part, journalisée par le serveur
   * (`product.cold_requirement_changed`), hors de l'enregistrement des sections.
   */
  async setColdRequirement(id: string, requiresCold: boolean): Promise<void> {
    const payload: SetProductColdRequirementPayload = { requiresCold };
    await this.put(`products/${id}/cold-requirement`, payload);
  }

  /**
   * **À qui la fiche vend** — `null` la rend à sa famille. Une écriture à part,
   * journalisée par le serveur (`product.audience_changed`), hors des sections.
   */
  async setAudience(id: string, audience: CatalogueAudience | null): Promise<void> {
    const payload: SetProductAudiencePayload = { audience };
    await this.put(`products/${id}/audience`, payload);
  }

  /**
   * Pose les options du commerce d'une déclinaison — ses minimums et ses
   * multiples, ou `"follow"` pour suivre le défaut. Sur sa route, hors de
   * « Tout enregistrer ». Sans multiples, le serveur les laisse inchangés.
   */
  async setVariantMinQuantities(
    id: string,
    variantId: string,
    minQuantities: SetVariantMinQuantitiesPayload['minQuantities'],
    orderMultiples?: SetVariantMinQuantitiesPayload['orderMultiples'],
  ): Promise<void> {
    const payload: SetVariantMinQuantitiesPayload =
      orderMultiples === undefined ? { minQuantities } : { minQuantities, orderMultiples };
    await this.put(`products/${id}/variants/${variantId}/min-quantities`, payload);
  }

  private async put(
    path: string,
    body:
      | UpdateProductIdentityPayload
      | UpdateVariantPricingPayload
      | RenameProductVariantPayload
      | SetVariantShopNamePayload
      | AlignVariantPayload
      | SetProductVatPayload
      | SetProductMediaPayload
      | ProductEditorialPayload
      | SaveVariantAllergensPayload
      | SaveVariantNutritionPayload
      | SetProductOperationOnlyPayload
      | SetVariantCustomRecipePayload
      | SetVariantAudiencePayload
      | SetProductColdRequirementPayload
      | SetProductAudiencePayload
      | SetVariantMinQuantitiesPayload,
  ): Promise<void> {
    await firstValueFrom(this.http.put<void>(this.url(path), body));
  }

  /** Les gestes sans corps : publier, retirer, archiver, restaurer. */
  private async putEmpty(path: string): Promise<void> {
    await firstValueFrom(this.http.put<void>(this.url(path), {}));
  }

  private url(path: string): string {
    return `${this.base}/catalogue/${path}`;
  }
}

/** Les fiches de l'écran et le numéro `pim` sous lequel le serveur les a servies. */
export interface ProductListing {
  readonly version: number;
  readonly items: readonly Product[];
}

/**
 * Une ligne de la liste. `activatable` n'existe que sur la liste : le serveur
 * le juge avec le code même du refus d'activation, le front ne le recalcule pas.
 */
function listRowToProduct(row: ProductListView): Product {
  return {
    ...backendToProduct(row),
    activatable: row.activatable,
    illustrated: row.illustrated,
    complianceWarnings: row.complianceWarnings,
  };
}
