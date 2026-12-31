import { z } from "zod";

import {
  basisPoints,
  blast,
  cents,
  changes,
  contextLabels,
  fact,
  fromTo,
  grams,
  kcal,
  localizedText,
  millicents,
  named,
  payload,
  percent,
  day,
  ref,
  retired,
  subjectLabel,
  type JournalFactFamily,
} from "./fact.js";
import { catalogueAudience } from "./referential-operations.js";

/**
 * **Le référentiel — les fiches, leurs déclinaisons, les familles et les
 * révisions.** Écrits par les handlers du PIM (`pim/catalogue/`), par
 * `PimJournal.trace()` ; la clé `blast` y est versée par le journal du
 * référentiel (`appBootstrap/wiring/platform/journal.module.ts`) quand le handler connaît la
 * portée.
 *
 * ## Lot B du plan des phrases (2026-09-19)
 *
 * Chaque fait porte `subjectLabel` — le nom français du sujet au moment du
 * fait (D6) — et cite les objets **avec** leur nom du moment (D5, `named`).
 * Les formes d'avant restent dans `history` : le journal ne se réécrit pas
 * (décision de Hugo, §6.2), et une ligne de la veille doit rester lisible.
 *
 * L'`id` d'un objet cité est celui sous lequel CET objet écrit ses propres
 * lignes au journal (`subjectId`) : l'identifiant d'une famille, la clé d'un
 * contexte de vente, la clé d'un ingrédient. C'est ce qui permet de passer de
 * la citation à l'historique de l'objet cité.
 */

/** Ajoute `subjectLabel` à une charge du lot A, et garde celle-ci pour les lignes d'avant. */
function labelled<S extends z.core.$ZodLooseShape>(before: z.ZodObject<S, z.core.$strict>) {
  return fact(before.extend({ subjectLabel: subjectLabel() }), [before]);
}

// ─── Les formes du lot A (9c3c2d35), encore en base ────────────────────────

/** Une fiche, telle que ses gestes de cycle de vie la citent. */
const skuAndName = () => payload({ sku: z.string(), name: localizedText() });

/** Une ligne de la matrice des canaux : où, et dans quel contexte de vente. */
const soldChannelV1 = () =>
  payload({ pointOfSaleId: ref("point_of_sale"), context: ref("sales_context") });
const salesChannelsV1 = () => z.array(soldChannelV1());

/**
 * Le taux par contexte de vente (`ContextVat`) : la clé est celle du contexte,
 * la valeur l'identifiant du taux — `null` d'un côté quand il n'y en avait pas,
 * ou plus.
 */
const vatByContextV1 = () => z.record(z.string(), fromTo(ref("vat_rate").nullable()));

/**
 * Un visuel, tel que le diff le comparait : l'image, son nom, son texte
 * alternatif — **sans son rôle**, qui manquait au diff jusqu'au 2026-09-23.
 * Les lignes déjà posées ont cette forme-là et doivent rester lisibles.
 */
const mediaListV1 = () =>
  z.array(payload({ url: z.string(), name: z.string(), alt: localizedText() }));

/**
 * Un visuel, tel que le diff le compare : son RÔLE, l'image, son nom, son
 * texte alternatif.
 *
 * Le rôle est entré le 2026-09-23 : promouvoir une image en `hero` ne changeait
 * rien d'autre, donc ne produisait aucun diff — et l'écriture passait pour un
 * enregistrement sans modification.
 */
/**
 * Ce qu'une FICHE décide de ses visuels : l'ordre, l'image et son rôle.
 *
 * 🔴 L'étiquette et l'alternative en sont sorties le 2026-09-23 : elles
 * décrivent l'image et ont leur propre fait (`media_asset.described`). Les
 * garder ferait apparaître, dans l'historique d'une fiche, une modification
 * que quelqu'un a faite sur une AUTRE — l'image étant partagée.
 */
const mediaList = () => z.array(payload({ role: z.string(), url: z.string() }));
/** La forme d'avant la sortie de l'étiquette et de l'alternative (2026-09-23). */
const mediaListV2 = () =>
  z.array(payload({ role: z.string(), url: z.string(), name: z.string(), alt: localizedText() }));

const PRODUCT_KINDS = ["daily", "made_to_order", "resale"] as const;

const productCreatedV1 = payload({
  sku: z.string(),
  name: localizedText(),
  kind: z.enum(PRODUCT_KINDS),
  categoryId: ref("product_category"),
  /** La fiche naît-elle avec une fiche réglementaire ? */
  declared: z.boolean(),
});
const productIdentityV1 = payload({
  changes: changes({
    name: localizedText(),
    kind: z.enum(PRODUCT_KINDS),
    categoryId: ref("product_category"),
  }),
});
const productReclassifiedV1 = payload({
  from: ref("product_category"),
  to: ref("product_category"),
});
/** Le prix pro HT saisi (lot P) s'ajoute aux clés possibles : une ligne d'avant reste lisible. */
const pricingChanges = () =>
  changes({
    priceCents: cents().nullable(),
    weightGrams: grams().nullable(),
    proPriceMillicents: millicents().nullable(),
    // Les prix au kilo saisis (`saisir-un-prix.md`), chacun dans son unité.
    proPricePerKgMillicents: millicents().nullable(),
    publicPricePerKgTtcCents: cents().nullable(),
    // La case unique « afficher le prix au kilo en boutique », écrite le
    // 2026-10-29 seulement : gardée pour que ces lignes restent lisibles.
    pricePerKgShown: z.boolean(),
    // Ses deux remplaçantes, une par audience (`saisir-un-prix.md`).
    pricePerKgShownPublic: z.boolean(),
    pricePerKgShownPro: z.boolean(),
    // L'unité de vente et, au poids, son minimum et son pas en grammes
    // (`vente-au-poids.md`, lot P1).
    saleUnit: z.enum(["piece", "weight"]),
    weightMinGrams: grams().nullable(),
    weightStepGrams: grams().nullable(),
  });
const productPricingV1 = payload({
  variantId: ref("variant"),
  changes: changes({ priceCents: cents().nullable(), weightGrams: grams().nullable() }),
});
/**
 * **Ce que la déclinaison CONTIENT** — la déclaration de sécurité.
 *
 * `null` = fiche jamais renseignée, `[]` = « aucun allergène », qui est une
 * affirmation positive. Les traces sont ici et non avec les valeurs : une trace
 * EST un allergène, déclaré à un autre titre.
 */
const allergenFields = () => ({
  allergens: z.array(z.string()).nullable(),
  mayContain: z.array(z.string()).nullable(),
});

/** **Ce que la déclinaison VAUT** — les mentions de l'annexe XV, plus l'indice. */
const nutritionFields = () => ({
  energyKcal: kcal().nullable(),
  fatG: grams().nullable(),
  saturatedFatG: grams().nullable(),
  carbsG: grams().nullable(),
  sugarsG: grams().nullable(),
  proteinG: grams().nullable(),
  saltG: grams().nullable(),
  glycemicIndex: z.number().nullable(),
});

const allergenChanges = () => changes(allergenFields());
const nutritionChanges = () => changes(nutritionFields());
/**
 * Les deux moitiés dans un seul diff — la forme de `product.declaration_saved`,
 * qui les enregistrait ensemble. Elle ne s'écrit plus ; elle se lit toujours.
 */
const declarationChanges = () => changes({ ...allergenFields(), ...nutritionFields() });
const productDeclarationV1 = payload({
  variantId: ref("variant"),
  changes: declarationChanges(),
});
const productEditorialV1 = payload({
  changes: changes({
    descriptionShort: localizedText().nullable(),
    descriptionLong: localizedText().nullable(),
    story: localizedText().nullable(),
    pairing: localizedText().nullable(),
    brand: z.string().nullable(),
    seoTitle: localizedText().nullable(),
    seoDescription: localizedText().nullable(),
  }),
});
const mediaSaved = () => payload({ changes: changes({ media: mediaList() }) });
const mediaSavedV2 = () => payload({ changes: changes({ media: mediaListV2() }) });

/**
 * Ce qu'on décide d'une image de la BIBLIOTHÈQUE — par opposition à l'emploi
 * qu'une fiche en fait.
 *
 * Le sujet de ces faits est l'image elle-même, identifiée par son **URL** :
 * adressée par contenu, c'est la seule identité qui traverse deux
 * enregistrements de fiche (la table des actifs recrée une ligne par visuel à
 * chaque sauvegarde). Un identifiant d'actif ne désignerait rien de durable.
 */
const mediaDescribed = () =>
  payload({
    subjectLabel: subjectLabel(),
    changes: changes({
      name: z.string(),
      tags: z.array(z.string()),
      // L'alternative est une décision de la BIBLIOTHÈQUE depuis le
      // 2026-09-23 : elle a quitté le diff de la fiche pour entrer ici, là où
      // le sujet est l'image.
      alt: localizedText(),
      focal: z.object({ x: z.number(), y: z.number() }).nullable(),
      // La série de l'image (L3, 2026-10-10), citée avec son titre du moment.
      series: named("media_series").nullable(),
    }),
  });

/** Ce qu'on décide d'une série de la médiathèque (L3, 2026-10-10). */
const mediaSeriesFields = () => ({
  title: z.string().min(1),
  shotOn: day().nullable(),
  note: z.string().nullable(),
});

const mediaDeposited = () =>
  payload({
    subjectLabel: subjectLabel(),
    contentType: z.string().nullable(),
    bytes: z.number().nullable(),
    width: z.number().nullable(),
    height: z.number().nullable(),
    // La série où l'image NEUVE est rangée (L3, 2026-10-10). Facultative :
    // les dépôts d'avant ne la portent pas.
    series: named("media_series").nullable().optional(),
  });
/** La même charge avant que le rôle n'entre dans le diff (2026-09-23). */
const mediaSavedV1 = () => payload({ changes: changes({ media: mediaListV1() }) });
const productChannelsV1 = fromTo(z.union([z.literal("inherited"), salesChannelsV1()]));
const productOnSale = () => payload({ sku: z.string(), name: localizedText(), blast: blast() });
const productIngredientsV1 = payload({
  changes: changes({ ingredients: z.array(ref("ingredient")) }),
});
const variantAdded = payload({
  sku: z.string(),
  name: localizedText(),
  options: z.record(z.string(), z.string()),
});
/**
 * Les sections qu'une déclinaison peut suivre du défaut.
 *
 * 🔴 `"regulatory"` NE PART PAS de cette liste, et c'est une décision.
 *
 * Elle est **déjà posée dans des faits** que personne ne réécrira. Ce schéma-ci
 * est celui par lequel on les RELIT : l'en retirer ferait échouer la lecture
 * d'un fait passé, c'est-à-dire de l'historique qu'on vient consulter le jour
 * où une étiquette est fausse. Une valeur de donnée n'est pas un nom
 * (`CLAUDE.md` §8).
 *
 * Elle vaut exactement `"allergens"` — la fiche s'aligne par moitié depuis le
 * 2026-09-22 (`plan-separer-allergenes-et-nutrition.md`, §6d), et le drapeau
 * qu'elle désignait est devenu celui des allergènes.
 */
const variantAligned = payload({
  sku: z.string(),
  aspect: z.enum(["regulatory", "allergens", "pricing", "nutrition"]),
  aligned: z.boolean(),
});
/** La quantité minimale d'une déclinaison : elle suit le défaut, ou porte ses minimums. */
const minQuantityState = () =>
  z.strictObject({
    followsDefault: z.boolean(),
    pro: z.number().int().nullable(),
    public: z.number().int().nullable(),
  });
/** Le multiple de commande d'une déclinaison, par audience (`plan-multiple-de-commande.md`). */
const orderMultipleState = () =>
  z.strictObject({
    pro: z.number().int().nullable(),
    public: z.number().int().nullable(),
  });
const variantRenameChanges = () => changes({ name: localizedText().nullable() });
const variantRenamedV1 = payload({ variantId: ref("variant"), changes: variantRenameChanges() });

const categoryCreatedV1 = payload({
  name: localizedText(),
  parentId: ref("product_category").nullable(),
});
const categoryRenamed = payload({ changes: changes({ name: localizedText() }) });
const categoryMovedV1 = payload({ parentId: fromTo(ref("product_category").nullable()) });
const categoryArchived = payload({ name: localizedText() });
const categoryReorderedV1 = payload({ order: z.array(ref("product_category")) });
const categoryChannelsV1 = payload({ changes: changes({ channels: salesChannelsV1() }) });
const categoryEditorial = payload({
  changes: changes({
    descriptionShort: localizedText().nullable(),
    descriptionLong: localizedText().nullable(),
    seoTitle: localizedText().nullable(),
    seoDescription: localizedText().nullable(),
  }),
});

const revisionTaken = payload({
  hash: z.string(),
  label: z.string().nullable(),
  note: z.string().nullable(),
  blast: blast(),
});
const revisionPushed = payload({
  /**
   * Le canal d'arrivée. Seul `b2b` a jamais été écrit (`push-b2b-catalog.ts`,
   * depuis `2c6a0988`, vérifié le 2026-09-19) : un canal de plus s'ajoute ici,
   * et la vérification à l'écriture le rappelle en test (D2).
   */
  channel: z.enum(["b2b"]),
  mode: z.enum(["live", "dry-run"]),
  /** Articles candidats à l'envoi. */
  candidates: z.number().int().min(0),
  /** Articles écartés — un compte, pas la liste. */
  excluded: z.number().int().min(0),
  blast: blast(),
});
const revisionNamed = payload({
  reference: z.string(),
  label: z.string().nullable(),
  /** Absente quand le nom est donné en reprenant une ancre existante. */
  note: z.string().nullable().optional(),
});

// ─── Les formes courantes : les objets cités avec leur nom du moment ──────

/** Une ligne de la matrice des canaux, nommée : le point de vente et le contexte. */
const soldChannel = () =>
  payload({ pointOfSale: named("point_of_sale"), context: named("sales_context") });
const salesChannels = () => z.array(soldChannel());

/**
 * Le taux par contexte de vente, chaque taux cité avec son nom du moment — la
 * forme du lot B (`cb67bb63`), encore en base : les contextes n'y sont que des
 * clés, et un contexte créé à l'écran (`brunch`) s'y lit sous sa clé.
 */
const vatChangedLotB = () =>
  payload({
    subjectLabel: subjectLabel(),
    /** Clé : celle du contexte de vente ; valeur : le taux avant et après. */
    vatByContext: z.record(z.string(), fromTo(named("vat_rate").nullable())),
  });

/**
 * La forme courante : la même, et le libellé du moment de chaque contexte cité
 * (`contextLabels`, lot D).
 */
const vatChanged = () => vatChangedLotB().extend({ contextLabels: contextLabels() });

export const REFERENTIAL_CATALOGUE_FACTS = {
  "product.created": fact(
    payload({
      subjectLabel: subjectLabel(),
      sku: z.string(),
      name: localizedText(),
      kind: z.enum(PRODUCT_KINDS),
      category: named("product_category"),
      declared: z.boolean(),
    }),
    [productCreatedV1],
  ),
  /**
   * La clé `categoryId` du diff reste ce nom-là alors qu'elle porte désormais
   * `{ id, name }` : l'attribution d'une révision lit les clés du diff comme des
   * champs de révision (`revision/domain/attribution.ts`, vérifié le
   * 2026-09-19), et `categoryId` en est un.
   */
  "product.identity_saved": fact(
    payload({
      subjectLabel: subjectLabel(),
      changes: changes({
        name: localizedText(),
        kind: z.enum(PRODUCT_KINDS),
        categoryId: named("product_category"),
      }),
    }),
    [productIdentityV1],
  ),
  /** La fiche change de famille : les deux familles, nommées. */
  "product.reclassified": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: named("product_category"),
      to: named("product_category"),
    }),
    [productReclassifiedV1],
  ),
  "product.pricing_saved": fact(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      changes: pricingChanges(),
    }),
    [productPricingV1],
  ),
  /**
   * **Les allergènes d'une déclinaison** — ce qu'elle contient, et ses traces.
   *
   * Préfixé `product.` et non `variant.`, alors que le sujet EST la déclinaison :
   * `attribution.ts` filtre sur `startsWith("product.")` et le test
   * d'exhaustivité de `content-facts.ts` interdit un autre préfixe. Un
   * `variant.allergens_saved` serait invisible des deux gardes, donc sauver les
   * allergènes cesserait de périmer la signature « publiable » (plan
   * `plan-separer-allergenes-et-nutrition.md`, §6c). Le préfixe ment un peu sur
   * le sujet ; il dit vrai sur ce qui protège.
   */
  "product.allergens_saved": fact(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      changes: allergenChanges(),
      /**
       * L'ingrédient dont le changement a été PROPAGÉ à cette déclaration
       * (2026-10-27, `pim/data-model/05-allergenes-gs1-inco.md`). Absent =
       * saisie à la main sur la fiche : c'est le seul fait qui distingue les
       * deux gestes à la relecture.
       */
      fromIngredient: named("ingredient").optional(),
    }),
  ),
  /** **Les valeurs nutritionnelles d'une déclinaison** — jamais un allergène. */
  "product.nutrition_saved": fact(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      changes: nutritionChanges(),
    }),
  ),
  /**
   * Remplacé par `product.allergens_saved` et `product.nutrition_saved` le
   * 2026-09-22, sans migration : les deux moitiés de la fiche réglementaire
   * s'enregistrent désormais séparément (lot 3 du plan). Sa charge reste ici
   * **entière** — ses lignes doivent rester lisibles, et elles portent des
   * valeurs que ni l'un ni l'autre de ses deux successeurs ne décrit seul.
   */
  "product.declaration_saved": retired(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      changes: declarationChanges(),
    }),
    [productDeclarationV1],
  ),
  "product.editorial_saved": labelled(productEditorialV1),
  "product.media_saved": fact(mediaSaved().extend({ subjectLabel: subjectLabel() }), [
    mediaSavedV2().extend({ subjectLabel: subjectLabel() }),
    mediaSavedV1().extend({ subjectLabel: subjectLabel() }),
    mediaSavedV1(),
  ]),
  /**
   * Les photos propres d'une déclinaison, par usage ; `null` = elle suit sa
   * fiche (`les-declinaisons.md`, « Les photos »).
   */
  "product.variant_media_saved": fact(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      visuals: fromTo(z.object({ hero: z.string().nullable(), thumbnail: z.string().nullable() })),
    }),
  ),
  /** Où la fiche se vend : sa propre matrice, ou `inherited` (celle de sa famille). */
  "product.channels_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: z.union([z.literal("inherited"), salesChannels()]),
      to: z.union([z.literal("inherited"), salesChannels()]),
    }),
    [productChannelsV1],
  ),
  /**
   * La fiche est réservée aux opérations (`to: true`), ou rendue à la vente
   * courante (`to: false`) — D3 du plan des opérations datées.
   */
  "product.operation_only_changed": fact(
    payload({ subjectLabel: subjectLabel(), from: z.boolean(), to: z.boolean() }),
  ),
  /**
   * La fiche est déclarée froide (`to: true`), ou ne l'est plus (`to: false`)
   * — lot 4 bis du plan de préparation de tournée.
   */
  "product.cold_requirement_changed": fact(
    payload({ subjectLabel: subjectLabel(), from: z.boolean(), to: z.boolean() }),
  ),
  /**
   * À qui la fiche vend : sa propre clientèle, ou `null` — elle suit sa
   * famille (lot 1 de `plan-catalogue-synchronise-par-audience.md`).
   */
  "product.audience_changed": fact(
    payload({ subjectLabel: subjectLabel(), audience: fromTo(catalogueAudience().nullable()) }),
  ),
  /**
   * La fiche montrait chaque déclinaison en vignette au rayon (`to: true`),
   * ou seulement la déclinaison par défaut (`to: false`) — un fait du passé,
   * plus émis depuis que toute déclinaison en vente paraît au rayon ; il
   * reste lisible.
   */
  "product.variants_as_tiles_changed": fact(
    payload({ subjectLabel: subjectLabel(), from: z.boolean(), to: z.boolean() }),
  ),
  /**
   * La FICHE est devenue sur mesure (`to: true`) ou redevenue ouverte
   * (`to: false`) — un fait du passé, plus émis depuis que le sur mesure se
   * pose par déclinaison ; il reste lisible.
   */
  "product.custom_recipe_changed": fact(
    payload({ subjectLabel: subjectLabel(), from: z.boolean(), to: z.boolean() }),
  ),
  /**
   * Une déclinaison devient sur mesure (`to: true`) ou redevient ouverte
   * (`to: false`) — `le-sur-mesure.md`, V1.
   */
  "product.variant_custom_recipe_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      from: z.boolean(),
      to: z.boolean(),
    }),
  ),
  /**
   * À qui une déclinaison vend : sa propre clientèle, ou `null` — elle suit sa
   * fiche (`les-declinaisons.md`, A8). Le défaut n'en porte
   * jamais : sa fiche décide pour lui.
   */
  "product.variant_audience_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      audience: fromTo(catalogueAudience().nullable()),
    }),
  ),
  /**
   * **La quantité minimale d'une déclinaison** — son minimum pro et son
   * minimum public en pièces, ou « suit le défaut » (`la-quantite-minimale.md`,
   * M1) — et ses multiples de commande. Avant et après en entier. Par audience
   * seulement : aucun contexte.
   */
  "product.min_quantities_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      minQuantities: fromTo(minQuantityState()),
      // Les multiples, écrits dans le même geste (`plan-multiple-de-commande.md`,
      // X1) : présents quand ils changent, absents sinon et d'un fait d'avant eux.
      orderMultiples: fromTo(orderMultipleState()).optional(),
    }),
  ),
  "product.vat_changed": fact(vatChanged(), [vatByContextV1(), vatChangedLotB()]),
  "product.declared_ready": labelled(skuAndName()),
  /** La signature retirée (2026-10-26) — née avec `subjectLabel`, sans forme d'avant. */
  "product.ready_withdrawn": fact(
    payload({ sku: z.string(), name: localizedText(), subjectLabel: subjectLabel() }),
  ),
  "product.published": labelled(productOnSale()),
  "product.unpublished": labelled(productOnSale()),
  "product.archived": labelled(skuAndName()),
  "product.restored": labelled(skuAndName()),
  /** Une fiche archivée supprimée — un soft delete, la ligne reste (2026-11-10). */
  "product.deleted": labelled(skuAndName()),
  /**
   * Une déclinaison archivée — hors vente, en base pour toujours
   * (`les-declinaisons.md`, D1, 2026-10-29). Né avec `subjectLabel`.
   */
  "product.variant_discontinued": fact(
    payload({ subjectLabel: subjectLabel(), variant: named("variant"), sku: z.string() }),
  ),
  /** Désarchivée : son rang, sa référence, la vente selon la fiche. */
  "product.variant_restored": fact(
    payload({ subjectLabel: subjectLabel(), variant: named("variant"), sku: z.string() }),
  ),
  /** Sur l'origine : la déclinaison partie faire un produit, et ce produit (D2). */
  "product.variant_detached": fact(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      sku: z.string(),
      product: named("product"),
      productSku: z.string(),
    }),
  ),
  /** Sur le nouveau produit : sa naissance, et la fiche et la déclinaison d'où il vient (D2). */
  "product.created_from_variant": fact(
    payload({
      subjectLabel: subjectLabel(),
      sku: z.string(),
      name: localizedText(),
      origin: named("product"),
      originVariantSku: z.string(),
    }),
  ),
  /**
   * Une autre déclinaison devient celle par défaut (`les-declinaisons.md`,
   * G4, 2026-10-29) : la nouvelle, et celle qu'elle remplace.
   */
  "product.default_variant_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      sku: z.string(),
      previous: named("variant"),
      previousSku: z.string(),
    }),
  ),
  /**
   * Ce qu'une fiche cite — les ingrédients, nommés, l'ordre compris.
   *
   * ⚠️ **Sans `subjectLabel`, par construction** (lot B, 2026-09-19) : il est
   * écrit par le contexte des ingrédients, qui ne lit pas les fiches — et ne
   * doit pas les lire : c'est la fiche qui cite ses ingrédients, jamais
   * l'inverse. Lui donner le nom de la fiche créerait une dépendance
   * ingrédients → catalogue pour un libellé ; le sujet de la ligne est la
   * fiche, et son identifiant suffit à la retrouver. Exemption tenue par
   * `journal-facts/__tests__/closure.spec.ts`.
   */
  "product.ingredients_saved": fact(
    payload({ changes: changes({ ingredients: z.array(named("ingredient")) }) }),
    [productIngredientsV1],
  ),

  "variant.added": labelled(variantAdded),
  /** La déclinaison suit le défaut sur une section (`aspect`) — ou reprend la sienne. */
  "variant.aligned": labelled(variantAligned),
  "variant.renamed": fact(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      changes: variantRenameChanges(),
    }),
    [variantRenamedV1],
  ),
  /**
   * **Le libellé interne d'une déclinaison a changé** — l'onglet du
   * référentiel, jamais la boutique (`les-declinaisons.md`, I5).
   * Fait distinct de `variant.renamed`, qui raconte depuis l'origine le nom de
   * BOUTIQUE et le garde : l'historique ne mêle pas les deux.
   */
  "variant.internal_label_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      before: z.string(),
      after: z.string(),
    }),
  ),
  /**
   * **Le prix pro HT pré-rempli depuis le ratio** (lot P, P5 de
   * `plan-catalogue-synchronise-par-audience.md`) — une ligne par déclinaison,
   * écrite seulement là où rien n'était saisi. `ratioBp` et `vatPercent` sont
   * les matériaux du calcul, pour qu'on puisse le refaire en lisant la ligne.
   * Plus émis depuis le 2026-10-27 (pré-remplissage retiré, lot R2 de
   * `saisir-un-prix.md`) : fait passé, lisible.
   */
  "product.pro_price_prefilled": fact(
    payload({
      subjectLabel: subjectLabel(),
      variant: named("variant"),
      proPriceMillicents: millicents(),
      ratioBp: basisPoints(),
      vatPercent: percent(),
    }),
  ),
  /**
   * Remplacé par `variant.aligned` (`aspect: "regulatory"`) le 2026-09-03
   * (`990c096d`), sans migration. Déployé entre-temps (`f319dbb1`, sur `main`).
   */
  "variant.regulatory_aligned": retired(payload({ sku: z.string(), aligned: z.boolean() })),

  "product_category.created": fact(
    payload({
      subjectLabel: subjectLabel(),
      name: localizedText(),
      parent: named("product_category").nullable(),
    }),
    [categoryCreatedV1],
  ),
  "product_category.renamed": labelled(categoryRenamed),
  "product_category.moved": fact(
    payload({
      subjectLabel: subjectLabel(),
      parent: fromTo(named("product_category").nullable()),
    }),
    [categoryMovedV1],
  ),
  "product_category.archived": labelled(categoryArchived),
  /** Une fratrie renumérotée : le sujet est le parent (ou la racine). */
  "product_category.reordered": fact(
    payload({ subjectLabel: subjectLabel(), order: z.array(named("product_category")) }),
    [categoryReorderedV1],
  ),
  "product_category.channels_changed": fact(
    payload({ subjectLabel: subjectLabel(), changes: changes({ channels: salesChannels() }) }),
    [categoryChannelsV1],
  ),
  /** À qui la famille vend — ses fiches en héritent, sauf dérogation. */
  "product_category.audience_changed": fact(
    payload({ subjectLabel: subjectLabel(), audience: fromTo(catalogueAudience()) }),
  ),
  "product_category.vat_changed": fact(vatChanged(), [vatByContextV1(), vatChangedLotB()]),
  "product_category.editorial_saved": labelled(categoryEditorial),
  "product_category.media_saved": fact(mediaSaved().extend({ subjectLabel: subjectLabel() }), [
    mediaSavedV2().extend({ subjectLabel: subjectLabel() }),
    mediaSavedV1().extend({ subjectLabel: subjectLabel() }),
    mediaSavedV1(),
  ]),

  /**
   * Une ancre est posée — le sujet est son empreinte. Son `subjectLabel` est
   * son nom quand on lui en donne un, **son empreinte** sinon : la référence
   * lisible (`R-…`) est fabriquée par le dépôt APRÈS la trace, et rien d'autre
   * ne la nomme à cet instant.
   */
  "catalog_revision.taken": labelled(revisionTaken),
  "catalog_revision.named": labelled(revisionNamed),
  /**
   * Une révision envoyée vers un canal. `subjectLabel` : le nom de l'ancre si
   * elle en porte un, sinon sa référence lisible (`R-7WT4NA`) — rendue par le
   * service d'envoi, qui vient de la poser (lot B, 2026-09-19).
   */
  "catalog_revision.pushed": fact(
    revisionPushed.extend({ subjectLabel: subjectLabel(), reference: z.string().min(1) }),
    [revisionPushed],
  ),
  /**
   * Une image entre dans la **bibliothèque**. Distinct de `product.media_saved`,
   * qui dit qu'une fiche s'en sert : déposer ne touche aucune fiche, et c'est
   * précisément ce qui permet d'illustrer un produit qu'on est en train de
   * créer.
   */
  "media_asset.deposited": fact(mediaDeposited()),
  /** Son étiquette, ses mots-clés ou son point focal changent. */
  "media_asset.described": fact(mediaDescribed()),
  /**
   * Elle quitte la bibliothèque, octets compris.
   *
   * ⚠️ Le fait ne porte **aucun emploi** : la suppression est refusée dès qu'un
   * porteur l'affiche, donc un `discarded` dit toujours « plus personne ne
   * l'avait ». Écrire `uses: 0` serait une colonne pour une constante.
   */
  "media_asset.discarded": fact(payload({ subjectLabel: subjectLabel() })),
  /**
   * Une autre image prend sa place chez TOUS ses porteurs — fiches, familles,
   * opérations, vitrine (L7, 2026-10-10). Le sujet est l'image REMPLACÉE, qui
   * reste au fonds ; `to` est l'URL de la nouvelle, `carriers` le nombre de
   * porteurs qui l'affichaient au moment du geste (zéro possible : le geste
   * est permis sur une image que personne n'affiche, et le dit).
   */
  "media_asset.replaced": fact(
    payload({
      subjectLabel: subjectLabel(),
      to: z.string().min(1),
      carriers: z.number().int().min(0),
    }),
  ),
  /**
   * Un mot-clé renommé dans **tout le fonds**, en un geste (L1, 2026-10-10).
   * Un fait par geste et non par image : la question posée au journal est
   * « qui a renommé ce mot », pas « qu'est-il arrivé à cette image ». Le
   * sujet est le mot d'AVANT, `subjectLabel` aussi.
   *
   * `merged` : au moins une image portait déjà `to` — le renommage a fusionné
   * deux mots, et ne se défait plus en renommant dans l'autre sens.
   */
  "media_tag.renamed": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: z.string().min(1),
      to: z.string().min(1),
      images: z.number().int().min(1),
      merged: z.boolean(),
    }),
  ),
  /** Un mot-clé retiré de toutes les images qui le portaient (L1, 2026-10-10). */
  "media_tag.removed": fact(
    payload({
      subjectLabel: subjectLabel(),
      tag: z.string().min(1),
      images: z.number().int().min(1),
    }),
  ),
  /**
   * Une série ouverte (L3, 2026-10-10). Le sujet est son identifiant, le
   * libellé son titre. Les images qu'on y dépose ont leur propre fait.
   */
  "media_series.created": fact(payload({ subjectLabel: subjectLabel(), ...mediaSeriesFields() })),
  /** Son titre, son jour de prise de vue ou sa note corrigés — le diff. */
  "media_series.described": fact(
    payload({ subjectLabel: subjectLabel(), changes: changes(mediaSeriesFields()) }),
  ),
} as const satisfies JournalFactFamily;
