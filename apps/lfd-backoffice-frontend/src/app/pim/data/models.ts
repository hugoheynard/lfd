/**
 * Modèle de domaine du PIM — la source unique des types partagés par les pages,
 * les services locaux et le seed. Les fichiers `*-api.ts` les ré-exportent, si
 * bien que les pages continuent d'importer `type Category` depuis `catalogue-api`
 * sans rien savoir de cette centralisation.
 *
 * Duplication assumée du contrat backend tant que `packages/shared-types`
 * n'existe pas — cf. le POC frontend-only (DB en repo, aucun serveur).
 */

/**
 * Textes traduisibles. Le vocabulaire vient du CONTRAT — une seule liste de
 * locales pour le monorepo, et ouvrir une langue est une entrée de plus là-bas,
 * pas un champ de plus ici.
 *
 * Import de TYPES uniquement pour `LocalizedText` ; `LOCALES` et compagnie sont
 * des valeurs, donc réexportées depuis le point d'entrée paresseux qui les
 * utilise — `@lfd/pim-contracts` tire zod, qui n'a rien à faire dans le bundle
 * initial.
 */
import type {
  LocalizedText,
  CatalogueAudience,
  ProductComplianceFinding,
  SaleUnit,
  VariantMinQuantities,
  VariantOrderMultiples,
} from '@lfd/pim-contracts';

export type { Locale, LocalizedText, TranslatedLocale } from '@lfd/pim-contracts';

export type ProductKind = 'daily' | 'made_to_order' | 'resale';
/**
 * `deleted` : une archivée supprimée (soft delete, `la-fiche-supprimee.md`).
 * La liste ne la sert jamais ; l'état existe ici pour que le type suive le contrat.
 */
export type ProductStatus = 'draft' | 'published' | 'archived' | 'deleted';

/**
 * Un **taux de TVA** = un taux. Donnée créable — la base qui porte les
 * dérogations. Une catégorie référence un taux à emporter et un sur place.
 *
 * ⚠️ Ce commentaire l'assimilait à une collection de l'ancien canal de vente en ligne (`tva-5-5`, `tva-10`).
 * C'était déjà le vocabulaire d'un consommateur plutôt que la donnée elle-même,
 * et ce consommateur a disparu le 2026-09-21.
 */
export interface VatRate {
  id: string;
  /** Nom lisible — « Réduit », « Intermédiaire », « Normal ». */
  name: string;
  /** À quoi il s'applique — note libre pour l'équipe. */
  description: string;
  /** Taux en pourcentage : 5.5, 10, 20. */
  percent: number;
  /** Combien de familles le visent — rendu par l'API, jamais recalculé ici. */
  usage: VatRateUsage;
  /** Archivé : il ne se propose plus, et se restaure depuis la liste des taux. */
  archived: boolean;
}

/**
 * Le compte d'usages d'un taux, **par clé de contexte de vente**. Clé absente =
 * aucune famille ne le vise dans ce contexte.
 *
 * Il nommait deux modes et en oubliait un troisième : un taux que seule la
 * plateforme B2B visait s'affichait « 0 famille », donc supprimable, et la base
 * refusait après le clic.
 */
export type VatRateUsage = Readonly<Record<string, number>>;

/**
 * Valeurs nutritionnelles pour 100 g ; `null` = non renseigné.
 *
 * Ici et non dans la couche API : c'est une donnée que la page ÉDITE, portée
 * par une déclinaison. La déclarer chez l'appelant HTTP obligeait le modèle à
 * importer l'API pour se décrire lui-même.
 */
export interface NutritionValues {
  readonly energyKcal: number | null;
  readonly fatG: number | null;
  readonly saturatedFatG: number | null;
  readonly carbsG: number | null;
  readonly sugarsG: number | null;
  readonly proteinG: number | null;
  readonly saltG: number | null;
  readonly glycemicIndex: number | null;
}

/** Aucune valeur renseignée — huit `null`, jamais huit zéros. */
export const EMPTY_NUTRITION: NutritionValues = {
  energyKcal: null,
  fatG: null,
  saturatedFatG: null,
  carbsG: null,
  sugarsG: null,
  proteinG: null,
  saltG: null,
  glycemicIndex: null,
};

/** Les photos propres d'une déclinaison ; `null` = celle de la fiche pour cet usage. */
export interface VariantOwnVisuals {
  readonly hero: { readonly url: string } | null;
  readonly thumbnail: { readonly url: string } | null;
}

export interface Variant {
  id: string;
  sku: string;
  /** Le nom de BOUTIQUE, localisé : celui que lisent la vignette, le devis, l'atelier. */
  name: LocalizedText;
  /** Le libellé INTERNE — l'onglet ; ne part jamais en boutique (`les-declinaisons.md`). */
  internalLabel: string;
  isDefault: boolean;
  isDiscontinued: boolean;
  /**
   * **Sur mesure** (`le-sur-mesure.md`, V1) : une recette faite
   * pour des comptes précis. Tant qu'aucun compte ne lui est attribué dans
   * Catalogue publié, aucun pro ne voit cette déclinaison.
   */
  customRecipe: boolean;
  /**
   * **Son audience propre** (`les-declinaisons.md`, A1) ; `null` =
   * elle suit sa fiche. Toujours `null` sur le défaut (A2).
   */
  audience: CatalogueAudience | null;
  /** Ses photos propres ; absent = elle suit la fiche (`les-declinaisons.md`, « Les photos »). */
  ownVisuals?: VariantOwnVisuals;
  /** Le rang, à partir de 0 — c'est lui que la référence suffixe (`-1`, `-2`). */
  position: number;
  /** Prix public TTC en centimes ; `null` = pas encore tarifé. */
  priceCents: number | null;
  weightGrams: number | null;
  /**
   * Le prix pro HT saisi, en millicentimes (10⁻⁵ €) ; `null` = pas saisi
   * (lot P). **Résolu** comme le prix public sur une déclinaison alignée.
   */
  proPriceMillicents: number | null;
  /** Le prix au kilo pro HT saisi, en millicentimes ; `null` = pas saisi. Informatif (K4). */
  proPricePerKgMillicents: number | null;
  /** Le prix au kilo public TTC saisi, en centimes ; `null` = pas saisi. Informatif (K4). */
  publicPricePerKgTtcCents: number | null;
  /** Chaque prix au kilo est-il montré à son audience (`saisir-un-prix.md`) ? Résolus comme le tarif. */
  pricePerKgShownPublic: boolean;
  pricePerKgShownPro: boolean;
  /** À la pièce ou au poids (`vente-au-poids.md`, P1) — prix au kg si `weight`. */
  saleUnit: SaleUnit;
  /** Le minimum d'une ligne au poids, en grammes ; `null` = pas de minimum. */
  weightMinGrams: number | null;
  /** Le pas de saisie au poids, en grammes ; requis pour activer une déclinaison au poids. */
  weightStepGrams: number | null;
  /** Déjà publiée une fois : l'unité de vente est figée, même si elle est repassée en brouillon. */
  hasBeenPublished: boolean;
  /**
   * Elle **suit les ALLERGÈNES de celle par défaut** — traces comprises,
   * puisqu'une trace est un allergène.
   *
   * Toujours `false` sur le défaut, qui ne peut pas se suivre lui-même. C'est ce
   * drapeau que la case « aligner sur le défaut » de la carte Allergènes pilote.
   *
   * ⚠️ Le nom dit encore « réglementaire » parce que la COLONNE le dit : la
   * fiche s'aligne par moitié depuis le 2026-09-22, et renommer un champ servi
   * à un front déployé se paierait en trois déploiements pour zéro sens de plus
   * (`plan-separer-allergenes-et-nutrition.md`, §6d).
   */
  regulatoryFollowsDefault: boolean;
  /** Elle **suit les VALEURS NUTRITIONNELLES de celle par défaut**. */
  nutritionFollowsDefault: boolean;
  /**
   * Elle **suit le tarif de celle par défaut** — prix ET poids.
   *
   * ⚠️ `priceCents` et `weightGrams` sont alors **résolus** : ils portent ceux
   * du défaut. C'est ce drapeau, et lui seul, qui dit d'où ils viennent.
   */
  pricingFollowsDefault: boolean;
  /**
   * La quantité minimale d'achat, en pièces, par audience — `null` = aucun
   * minimum (`la-quantite-minimale.md`). **Résolue** : une déclinaison qui
   * suit le défaut porte les minimums du défaut, une déclinaison au poids
   * aucun.
   */
  minQuantities: VariantMinQuantities;
  /**
   * Le multiple de commande, en pièces, par audience — `null` = aucun
   * (`plan-multiple-de-commande.md`). Résolu comme les minimums, sous le même
   * drapeau. Absent = un serveur d'avant le multiple.
   */
  orderMultiples?: VariantOrderMultiples;
  /** Suit-elle les options du commerce du défaut (minimums et multiples) ? Toujours `false` sur le défaut. */
  minQuantityFollowsDefault: boolean;
  /**
   * `null` = fiche non renseignée ; `[]` = « aucun allergène » déclaré.
   *
   * ⚠️ **Résolue** : une déclinaison alignée porte ici les allergènes du défaut.
   * Pour savoir si elle les possède ou les suit, lire
   * {@link Variant.regulatoryFollowsDefault}.
   */
  allergens: string[] | null;
  /** Les traces « peut contenir » — elles suivent le drapeau des ALLERGÈNES. */
  mayContain: string[];
  /**
   * ⚠️ **Résolues**, exactement comme les allergènes : une déclinaison alignée
   * porte ici les valeurs du défaut, et ses colonnes PROPRES ne sont servies
   * nulle part. Pour savoir si elle les possède ou les suit, lire
   * {@link Variant.nutritionFollowsDefault}.
   *
   * Ce champ était le SEUL des quatre à ne pas le dire — les allergènes, le
   * prix et le poids portent l'avertissement depuis le début. Un outil agent
   * est passé par ce trou et a recopié les valeurs du défaut dans les colonnes
   * propres d'une déclinaison alignée (corrigé le 2026-09-23).
   */
  nutrition: NutritionValues;
}

export interface Product {
  id: string;
  sku: string;
  name: LocalizedText;
  kind: ProductKind;
  categoryId: string;
  status: ProductStatus;
  variants: Variant[];
  /**
   * La **dérogation** de cette fiche au taux de sa famille, par clé de contexte.
   * Vide = elle hérite. Ce n'est PAS le taux effectif : l'écran compose les deux
   * pour pouvoir dire d'où vient chaque taux.
   */
  vatByContext: Readonly<Record<string, string>>;
  /**
   * **Vendu seulement pendant une opération** (D3 du plan des opérations
   * datées) : hors d'une opération qui le montre, l'article n'est ni visible ni
   * commandable. `false` = article courant.
   */
  operationOnly: boolean;
  /**
   * **Demande le froid** (lot 4 bis du plan de préparation de tournée) : la
   * livraison ne le charge qu'en bac isotherme. `false` = rien de déclaré.
   */
  requiresCold: boolean;
  /** À qui la fiche vend quand elle déroge à sa famille ; `null` = elle hérite. */
  audience: CatalogueAudience | null;
  /** Pilote l'URL publique — jamais changé après création (SEO). */
  slug?: LocalizedText;
  /** Prix de vente TTC, en euros. */
  priceEur?: number;
  /** Description courte (fiche produit + listes). */
  descriptionFr?: string;
  /** Poids en grammes, quand le produit se vend au format/poids. */
  weightGrams?: number | null;
  /**
   * Une activation la mettrait en vente maintenant — rendu par la LISTE seule,
   * jugé au serveur par le code du refus d'activation. Absent ailleurs.
   */
  activatable?: boolean;
  /** Elle porte au moins une image — rendu par la LISTE seule (filtre « Sans image »). */
  illustrated?: boolean;
  /**
   * Ses constats de conformité — rendus par la LISTE seule, jugés au serveur
   * sur la même lecture. Absent ailleurs ; vide = aucun constat.
   */
  complianceWarnings?: readonly ProductComplianceFinding[];
  /** Étiquettes de workflow interne : `a-decrire`, `prix-a-verifier`,
   *  `titre-a-verifier`, `tva-a-valider` — ce qui reste à compléter. */
  workflowFlags?: string[];
}

export interface Category {
  id: string;
  name: LocalizedText;
  slug: LocalizedText;
  parentId: string | null;
  position: number;
  isArchived: boolean;
  /** Taux de TVA appliqué par canal de vente. `''` = non réglé. */
  /**
   * Les taux visés, **par clé de contexte de vente**. Clé absente = non réglé.
   *
   * C'étaient trois champs nommés : ajouter un contexte demandait de les
   * modifier ici, dans le mapper, dans le panneau et dans deux écrans. Le
   * registre vit en base ; le front l'itère.
   */
  vatByContext: Readonly<Record<string, string>>;
  /**
   * Fiches **actives** portées par la famille. Une famille qui en porte ne peut
   * pas être archivée : le compte permet de le dire AVANT le clic, plutôt que
   * de laisser le refus du backend l'apprendre après.
   */
  activeProductCount: number;
  /** À qui la famille vend — ses fiches en héritent, sauf dérogation. */
  audience: CatalogueAudience;
}

/**
 * Une **table** d'un emplacement en click & collect sur place : elle porte une
 * URL dérivée (`baseUrl?table=N`) et sait si son QR code a été généré.
 */
export interface LocationTable {
  /** Numéro de table — verrouillé une fois créé (identité de l'URL). */
  number: number;
  qrCreated: boolean;
  /** Token rotatif du QR : le régénérer produit un nouveau code et invalide
   *  l'ancien (`…?table=N&k=token`). Absent tant qu'aucun QR n'est généré. */
  token?: string;
}

/**
 * Un **emplacement** (boutique / point de vente). Il expose ses modes de vente ;
 * s'il fait « sur place », son nombre de tables ouvre une section click & collect
 * par table (une URL + un QR par table).
 */
export interface Location {
  id: string;
  name: string;
  /** Vente à emporter en ligne. */
  clickCollect: boolean;
  /**
   * Consommation sur place (ouvre les tables).
   *
   * ⚠️ `eatIn` ici, `surPlace` dans la grille de canaux : le premier est un
   * champ, le second une clé de donnée écrite en base. Voir `ShopChannels`.
   */
  eatIn: boolean;
  /** URL de base du click & collect de la boutique. */
  baseUrl: string;
  /** Tables (si sur place) — dérivées du nombre de tables. */
  tables: LocationTable[];
  /**
   * Combien de **familles** cochent cet emplacement dans leurs canaux.
   *
   * Vient de l'API pour que l'écran DISE qu'une suppression échouera avant
   * qu'on clique : le référentiel refuse de supprimer un point de vente encore
   * vendeur. Même raison que le compte de fiches sur une famille.
   */
  usedByCategories: number;
}

/**
 * Le référentiel allergènes vient du CONTRAT, pas d'ici : sa forme était
 * déclarée deux fois pour une donnée réglementée, et deux déclarations d'une
 * même chose finissent par ne plus dire la même.
 */
export type { AllergenEntry, AllergenReference, AllergenScope } from '@lfd/pim-contracts';
