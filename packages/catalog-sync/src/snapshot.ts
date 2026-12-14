import { z } from "zod";

/**
 * Le **snapshot de catalogue** poussé par le PIM vers la plateforme B2B.
 *
 * Complet et rejouable, jamais un delta : un delta suppose que les deux côtés
 * s'accordent sur l'état de départ, alors qu'un snapshot est vrai tout seul —
 * on peut le rejouer, le comparer, et reconstruire la base réceptrice après une
 * perte. Cf. `documentation/catalogue/catalogue-synchronise.md`.
 *
 * Ce package n'appartient **à aucun des deux backends**. C'est ce qui l'empêche
 * de dériver vers le langage de l'un : le PIM parle « produit / déclinaison »,
 * le B2B parle « article vendable », et le fil ne parle que ce qui traverse.
 */

/**
 * Version du **format**, pas du contenu.
 *
 * Le récepteur refuse un snapshot dont il ne connaît pas la version plutôt que
 * d'ingérer un payload à moitié compris — un catalogue partiellement écrit est
 * pire qu'un push refusé, parce qu'il facture des prix qui n'existent pas.
 * Toute rupture de forme incrémente ce nombre.
 */
export const CATALOG_SNAPSHOT_VERSION = 20;

/**
 * Une famille de produits, **à plat**.
 *
 * L'arborescence du PIM est aplatie à l'émission : `parentId` la conserve pour
 * qui veut la reconstituer, mais la plateforme range en rayons, pas en arbre.
 */
export const syncCategorySchema = z.object({
  id: z.string().min(1),
  /** Le libellé **français**. La plateforme B2B est monolingue ; l'aplatissement
   *  se fait à l'émission plutôt que de transporter un objet localisé que
   *  personne ne lira. */
  name: z.string().min(1),
  slug: z.string().min(1),
  parentId: z.string().min(1).nullable(),
  position: z.number().int().nonnegative(),
  /**
   * Taux de TVA en pourcentage (5.5, 20…), résolu depuis le `VatRate` de la
   * famille — **le taux « à emporter »**.
   *
   * ⚠️ **Descriptif depuis la v2.** L'autorité est passée à l'article
   * ({@link syncVariantSchema}) : c'est lui qu'on vend, c'est lui qui doit
   * porter son taux. La famille le garde pour les écrans de rayonnage, qui
   * regroupent sans facturer. Un récepteur qui facture ne doit PAS lire ce
   * champ-ci.
   *
   * Une vente B2B est une livraison ou un retrait : la marchandise repart. Le
   * taux « sur place » décrit une consommation en boutique, qui n'existe pas
   * sur ce canal. Le choix est fait ici, une fois, plutôt que laissé au
   * récepteur qui n'a pas de quoi trancher.
   *
   * **`null` = famille non réglée dans le PIM.** Le catalogue voyage quand même,
   * parce que le prix canonique a de la valeur sans le taux — un écran de
   * paramétrage n'a pas besoin de savoir facturer. Ce qui reste interdit, et qui
   * l'est ailleurs, c'est de **vendre** sans taux : la plateforme écarte ces
   * articles de sa boutique plutôt que d'inventer 5,5 %.
   */
  vatRatePercent: z.number().nonnegative().nullable(),
});
export type SyncCategory = z.infer<typeof syncCategorySchema>;

/**
 * Une mention d'étiquette, telle qu'elle s'imprime : la **catégorie INCO** et
 * son libellé, dans la langue de l'émetteur (français).
 *
 * La catégorie est la clé stable et non traduite — c'est elle qu'un écran
 * groupe, filtre ou compare ; le libellé est ce qu'il montre.
 *
 * Depuis le 2026-10-26 (décision de Hugo), un allergène connu **hors
 * obligation UE** (sarrasin, maïs, noix de coco) voyage aussi, nommé : sa clé
 * est alors son code GS1 (`BWD`), faute de catégorie de l'annexe II.
 */
export const syncAllergenLabelSchema = z.object({
  category: z.string().min(1),
  label: z.string().min(1),
});
export type SyncAllergenLabel = z.infer<typeof syncAllergenLabelSchema>;

/**
 * Les mentions projetées **et l'aveu que la liste peut être amputée**.
 *
 * `incomplete` n'est pas un confort : il dit qu'un code déclaré n'a pas pu être
 * nommé, parce que le référentiel ne le range nulle part. (Jusqu'au 2026-10-26
 * il valait aussi pour le sarrasin, le maïs et la noix de coco ; ils sont
 * désormais nommés — décision de Hugo.) Sans ce drapeau, un article déclarant
 * un code inconnu voyagerait avec `labels: []`, qu'un écran lirait « sans
 * allergène » — l'affirmation positive à la place d'une liste tronquée. C'est
 * exactement le défaut corrigé le 2026-08-31 côté plateforme ; le rejouer sur le
 * fil serait le réintroduire par la fenêtre.
 *
 * Il est calculé **côté PIM**, qui a le référentiel — le récepteur, lui, ne
 * pourrait pas le recalculer.
 */
export const syncAllergenLabelsSchema = z.object({
  labels: z.array(syncAllergenLabelSchema),
  incomplete: z.boolean(),
});
export type SyncAllergenLabels = z.infer<typeof syncAllergenLabelsSchema>;

/**
 * **Ce que le client lit des allergènes d'un article, dans UNE langue** — les
 * libellés des allergènes servis, puis ceux des traces.
 *
 * Des libellés, pas des codes (décision (a) de Hugo, 2026-10-27,
 * `documentation/pim/plan-allergenes-en-boutique.md`) : la vitrine montre ce
 * texte tel quel. Projetés ici, par le référentiel, pour la raison que
 * {@link syncAllergenLabelsSchema} donne déjà — le commerce n'a pas le
 * référentiel des allergènes, et une vitrine qui recopierait un dictionnaire
 * le laisserait dériver (décision (b), D6).
 *
 * `contains` suit `allergenLabels.labels` (mêmes mentions, même ordre) ;
 * `mayContain` nomme les codes de `mayContain` de la même façon.
 */
export const syncAllergenTextsSchema = z.object({
  contains: z.array(z.string().min(1)),
  mayContain: z.array(z.string().min(1)),
});
export type SyncAllergenTexts = z.infer<typeof syncAllergenTextsSchema>;

/**
 * **L'unité réellement vendue** — une déclinaison du PIM (R4), pas le produit.
 *
 * C'est la déclinaison qui porte un SKU propre et un prix : un carton de 50 et
 * l'unité sont deux lignes de commande différentes, à deux tarifs différents.
 * Le produit, lui, est un regroupement éditorial qui ne se commande pas.
 *
 * ⚠️ Le SKU d'une déclinaison est **dérivé** de celui du produit (`VIE-001` →
 * `VIE-001-1`). Le seed B2B actuel vend les SKU **produit** : la bascule devra
 * traiter cet écart, pas le découvrir.
 */
/**
 * **Ce que le public paie dans UN contexte de vente**, et à quel taux.
 *
 * Les deux vont ensemble et ne se séparent jamais : un hors taxe sans son taux
 * ne se facture pas, et un taux sans son hors taxe oblige le récepteur à
 * refaire une conversion que l'émetteur a déjà faite — avec le risque que les
 * deux arrondis divergent.
 */
export const syncContextPriceSchema = z.object({
  /** Le taux de CE contexte, en pourcentage. */
  vatRatePercent: z.number().nonnegative(),
  /** L'étiquette mise hors taxe à ce taux, en millicentimes (10⁻⁵ €). */
  htMillicents: z.number().int().nonnegative(),
});
export type SyncContextPrice = z.infer<typeof syncContextPriceSchema>;

/**
 * L'unité dans laquelle une déclinaison se vend, et donc dans laquelle se
 * compte une quantité : des pièces, ou des grammes (v14).
 */
export const syncSaleUnitSchema = z.enum(["piece", "weight"]);
export type SyncSaleUnit = z.infer<typeof syncSaleUnitSchema>;

/**
 * **La quantité minimale d'achat d'une déclinaison**, en pièces (v15,
 * `documentation/catalogue/plan-quantite-minimale.md`) : un minimum par
 * clientèle, sans contexte de vente (Q2). `null` = aucun minimum. EFFECTIVE : l'émetteur a déjà résolu
 * l'héritage du défaut, et une déclinaison au poids n'en porte jamais.
 */
export const syncMinQuantitiesSchema = z.strictObject({
  pro: z.number().int().min(2).nullable(),
  public: z.number().int().min(2).nullable(),
});
export type SyncMinQuantities = z.infer<typeof syncMinQuantitiesSchema>;

/**
 * **Le multiple de commande d'une déclinaison**, en pièces (v20,
 * `documentation/catalogue/plan-multiple-de-commande.md`) : la quantité d'un
 * SKU doit en être un multiple, par clientèle. `null` = aucun multiple.
 * EFFECTIF, comme le minimum : héritage résolu, rien au poids.
 */
export const syncOrderMultiplesSchema = z.strictObject({
  pro: z.number().int().min(2).nullable(),
  public: z.number().int().min(2).nullable(),
});
export type SyncOrderMultiples = z.infer<typeof syncOrderMultiplesSchema>;

/**
 * **Un choix d'option** (« tranché ») tel qu'il traverse (v19,
 * `documentation/catalogue/plan-options-de-commande.md`, § 3.2) : sa clé —
 * l'identité que la commande gardera —, son libellé, et la clientèle à qui il
 * se propose. Le récepteur filtre par l'audience de l'appelant à la lecture.
 * Aucun prix : les options sont gratuites.
 */
export const syncOptionChoiceSchema = z.strictObject({
  key: z.string().min(1),
  label: z.string().min(1),
  audience: z.enum(["pro", "public", "both"]),
});
export type SyncOptionChoice = z.infer<typeof syncOptionChoiceSchema>;

/**
 * **Un groupe d'options actif sur une déclinaison** (« Tranchage »), avec ses
 * choix en service dans leur ordre (v19). Un groupe archivé, ou sans choix en
 * service, ne traverse pas.
 */
export const syncOptionGroupSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  choices: z.array(syncOptionChoiceSchema).min(1),
});
export type SyncOptionGroup = z.infer<typeof syncOptionGroupSchema>;

export const syncVariantSchema = z.object({
  /**
   * L'identifiant de la déclinaison **chez l'émetteur**.
   *
   * Il traverse depuis la v7, et pour une seule raison : une règle de rang
   * « déclinaison » vise cet identifiant-là. Sans lui, le récepteur ne saurait
   * pas à quel article une telle règle s'applique — il ne connaît que le SKU,
   * et traduire côté émetteur aurait mis deux clés pour une chose sur le fil.
   *
   * `sku` reste la clé du récepteur : c'est elle qui identifie un article
   * vendable, et elle ne change pas quand le référentiel réorganise ses fiches.
   */
  id: z.string().min(1),
  sku: z.string().min(1),
  name: z.string().min(1),
  /**
   * Prix canonique **HT**, en **millicentimes** (10⁻⁵ €), entier. C'est le tarif de référence
   * **pré-altération** : la plateforme peut poser le sien par-dessus, et les
   * étages de la résolution de prix (mercuriale, volume, promo) viennent encore
   * au-dessus. Rien de tout cela ne remonte jamais ici.
   *
   * **`null` = pas de prix pro : l'article n'est pas vendable aux
   * professionnels**, jamais « gratuit ». Depuis le 2026-10-27
   * (`documentation/pricing/saisie/saisir-un-prix.md`), une
   * déclinaison se publie dès qu'elle a le prix d'au moins une audience de sa
   * fiche ; le récepteur ne la sert qu'à l'audience dont elle a le prix.
   * Une déclinaison sans AUCUN prix reste exclue par l'émetteur, qui le dit.
   *
   * ⚠️ Élargi sans changer de version : un fait déjà stocké porte un nombre et
   * se relit tel quel ; un fait portant `null` n'est plus relisible par un code
   * d'avant — le retour arrière de ce changement se fait en avant.
   */
  priceMillicents: z.number().int().nonnegative().nullable(),
  weightGrams: z.number().int().positive().nullable(),
  isDefault: z.boolean(),
  position: z.number().int().nonnegative(),
  /**
   * **Le taux qui sera facturé sur cet article AU PROFESSIONNEL**, en
   * pourcentage, résolu à l'émission depuis le taux du contexte **`b2b`** de sa
   * famille.
   *
   * ⚠️ Cette phrase a dit « depuis le taux **à emporter** » jusqu'au
   * 2026-09-21, et c'était vrai — la projection lisait ce taux « faute de
   * mieux », un emprunt qu'aucun écran ne permettait de corriger. Elle lit le
   * contexte `b2b` depuis qu'il existe. Un JSDoc de contrat qui nomme le
   * mauvais contexte de TVA est la pire espèce : il se lit sans ouvrir le
   * code, et il parle d'argent.
   *
   * Porté par l'ARTICLE et non par la famille depuis la v2. La raison n'est pas
   * cosmétique : le récepteur vendait en rejoignant la famille pour retrouver
   * un taux, donc la ligne facturée dépendait d'une jointure et d'un
   * rafraîchissement de famille réussi. Un article se vend seul ; il doit
   * pouvoir se facturer seul.
   *
   * `null` = famille non réglée dans le PIM. L'article voyage quand même — un
   * écran de paramétrage n'a pas besoin de savoir facturer — mais il n'est pas
   * VENDABLE : le récepteur l'écarte de sa boutique plutôt que d'inventer un
   * taux.
   */
  vatRatePercent: z.number().nonnegative().nullable(),
  /**
   * **L'étiquette** — ce qu'un particulier lit et ce qu'il paie, taxe comprise,
   * en **centimes** entiers.
   *
   * En centimes et non en millicentimes, et ce n'est pas une inattention : c'est
   * un prix qu'un HUMAIN POSE, pas un dérivé. `@lfd/money` le dit — « seuls les
   * prix unitaires DÉRIVÉS » vont en millicentimes, « un tarif de catalogue
   * reste en centimes ».
   *
   * C'est aussi la valeur d'ENTRÉE dont `priceMillicents` est déjà le
   * descendant : le prix professionnel s'en dérive par le rapport des règles
   * comptables. Elle arrivait jusqu'à la projection et s'y arrêtait ; depuis la
   * v9 elle traverse, parce qu'une boutique grand public doit AFFICHER un TTC.
   *
   * **`null` = pas de prix public : l'article n'est pas vendable au public**,
   * jamais « gratuit » (2026-10-27, même plan que `priceMillicents`).
   * `publicByContext` est alors vide. Absent avant la v9 (cf.
   * {@link storedCatalogSnapshotSchema}).
   */
  publicTtcCents: z.number().int().nonnegative().nullable(),
  /**
   * **Le prix au kilo pro HORS TAXE saisi au référentiel**, en millicentimes —
   * l'unité du prix pro qu'il accompagne (`saisir-un-prix.md`, v13).
   *
   * 🔴 **Informatif** : saisi, jamais calculé depuis le prix et le poids, et
   * rien ne le lit pour tarifer. `null` = non saisi, et rien ne s'affiche.
   * Obligatoire sur le fil (un émetteur qui l'oublie échoue) ; absent avant la
   * v13 (cf. {@link storedCatalogSnapshotSchema}).
   */
  proPricePerKgMillicents: z.number().int().positive().nullable(),
  /**
   * **Le prix au kilo public TTC saisi**, en centimes — l'unité du prix public
   * qu'il accompagne. Même statut que le précédent : informatif, `null` = non
   * saisi, absent avant la v13.
   */
  publicPricePerKgTtcCents: z.number().int().positive().nullable(),
  /**
   * **L'unité de vente de la déclinaison** (`vente-au-poids.md`, v14) :
   * `piece`, ou `weight` — la quantité commandée se compte alors en grammes et
   * le prix s'entend au kilo. Obligatoire sur le fil ; absente avant la v14,
   * et lue `piece` (cf. {@link storedCatalogSnapshotSchema}) : c'est ce
   * qu'était tout article.
   */
  saleUnit: syncSaleUnitSchema,
  /**
   * Au poids, **le minimum commandable** en grammes ; `null` = pas de minimum,
   * ou vente à la pièce. Absent avant la v14.
   */
  weightMinGrams: z.number().int().positive().nullable(),
  /**
   * Au poids, **le pas de saisie** en grammes ; `null` = vente à la pièce, ou
   * pas encore saisi (l'activation le réclame au référentiel). Absent avant la
   * v14.
   */
  weightStepGrams: z.number().int().positive().nullable(),
  /**
   * **La quantité minimale d'achat**, par clientèle (v15).
   * Obligatoire sur le fil ; absente avant la v15 (cf.
   * {@link storedCatalogSnapshotSchema}).
   */
  minQuantities: syncMinQuantitiesSchema,
  /**
   * **Le multiple de commande**, par clientèle (v20).
   * Obligatoire sur le fil ; absent avant la v20 (cf.
   * {@link storedCatalogSnapshotSchema}).
   */
  orderMultiples: syncOrderMultiplesSchema,
  /**
   * **Le prix public, par contexte de vente** — une entrée par contexte RÉGLÉ
   * sur la famille, indexée par sa clé (`takeaway`, `eatIn`, …).
   *
   * 🔴 **Ce n'est PAS un doublon de `priceMillicents`.** Les deux sont des hors
   * taxe et c'est tout ce qu'ils partagent :
   *
   * - `priceMillicents` est le prix **PROFESSIONNEL** — l'étiquette diminuée du
   *   rapport pro, puis mise hors taxe ;
   * - `htMillicents` ici est le prix **PUBLIC** — l'étiquette elle-même, mise
   *   hors taxe au taux de CE contexte.
   *
   * Les confondre ferait facturer un particulier au tarif pro, ou l'inverse.
   *
   * **Une carte plutôt que des champs nommés**, et pour la raison que le contrat
   * des catégories donne déjà : ajouter un contexte (borne libre-service,
   * marché) doit être une ligne de données, pas une version de fil. Le récepteur
   * n'a pas à connaître les clés pour les transporter.
   *
   * ⚠️ **Le hors taxe est calculé ICI**, à l'émission, comme le prix pro et pour
   * la même raison : c'est le dernier endroit qui connaît encore l'assiette. Le
   * récepteur CHOISIT une entrée, il ne dérive rien.
   *
   * Un contexte sans taux réglé n'a **pas d'entrée** — on ne suppose pas un taux.
   */
  publicByContext: z.record(z.string().min(1), syncContextPriceSchema),
  /**
   * Les **codes allergènes GS1** déclarés pour cet article — le stockage
   * canonique, pas des libellés.
   *
   * Trois états, et les trois se distinguent :
   * - `null` — **aucune fiche réglementaire**. Rien n'a été déclaré ; le
   *   récepteur ne doit surtout pas l'afficher comme « sans allergène ».
   * - `[]` — fiche déclarée, **aucun allergène**. C'est une affirmation, pas un
   *   silence, et c'est ce qu'un client a le droit de lire.
   * - `["AW", "AM"]` — les codes déclarés.
   *
   * Confondre les deux premiers est la seule faute qui compte ici : elle
   * transforme un oubli de saisie en promesse au consommateur. C'est aussi ce
   * que l'agrégat encode déjà (`hasRegulatorySheet`), et ce que la version 2 du
   * fil perdait — les allergènes ne voyageaient pas du tout, si bien que la
   * boutique qui vend le produit ignorait ce qu'il contient.
   *
   * **Ce champ reste le stockage canonique**, et c'est lui qui porte les trois
   * états. {@link syncAllergenLabelsSchema} vient à côté, jamais à la place :
   * une liste de mentions d'étiquette ne se re-projette pas, ne s'exporte pas en
   * GDSN et ne se compare pas à ce que le référentiel déclare.
   */
  allergens: z.array(z.string().min(1)).nullable(),
  /**
   * Les mentions d'étiquette **déjà projetées**, par l'émetteur.
   *
   * ⚠️ **Renversement assumé de la v4.** Ce champ justifiait jusqu'ici que le
   * fil ne porte « que des codes, jamais des libellés : la projection appartient
   * à qui affiche ». La phrase supposait que le récepteur avait de quoi
   * projeter. Ce n'est plus vrai : le référentiel d'allergènes est devenu une
   * donnée administrable de la base PIM, et la plateforme B2B ne le lit pas
   * (D6 de `documentation/pim/data-model/05-allergenes-gs1-inco.md`). Projeter
   * là-bas exigerait d'y dupliquer un référentiel réglementaire, c'est-à-dire de
   * le laisser dériver. La projection reste donc **une** décision, prise là où
   * le référentiel vit.
   *
   * Suit `allergens` : `null` quand `allergens` vaut `null`, et **jamais**
   * l'inverse — « aucune fiche » ne doit pas se lire « aucun allergène ».
   */
  allergenLabels: syncAllergenLabelsSchema.nullable(),
  /**
   * **Les traces** (« peut contenir »), en codes GS1 — jamais un code servi
   * dans `allergens`.
   *
   * `null` = on ne sait pas : un envoi d'avant ce champ (2026-10-27). `[]` =
   * aucune trace. Sous la règle B de
   * `documentation/pim/plan-allergenes-jamais-bloquants.md`, l'union des
   * allergènes déclarés du catalogue publié, moins ceux de la composition.
   *
   * ⚠️ **Ajouté sans changer de version**, comme `focal` : un fait durable émis
   * avant le champ se rejoue, et l'absence s'y lit `null` — le sens d'avant.
   * Le défaut rend le champ requis en SORTIE : l'émetteur ne peut pas l'oublier.
   */
  mayContain: z.array(z.string().min(1)).nullable().default(null),
  /**
   * **Servie par précaution** (règle B) : personne ne s'est prononcé sur les
   * allergènes de la déclinaison. `allergens` porte alors ce que la
   * composition cite, et une liste VIDE ne se lit surtout pas « aucun
   * allergène ». Absent d'un envoi d'avant le champ : `false`, le sens d'avant.
   */
  allergensPrecautionary: z.boolean().default(false),
  /**
   * **Les libellés que le client lit, par langue** (`fr`, `en`, `it`) — une
   * entrée par langue ouverte au référentiel, le français toujours ; une
   * langue non traduite y porte le français, comme `readLocalized` le rend.
   *
   * Une carte plutôt que des champs nommés, pour la raison de
   * `publicByContext` : ouvrir une langue est une ligne de données, pas une
   * version de fil.
   *
   * `null` = on ne sait pas : un envoi d'avant ce champ (2026-10-27), ou une
   * déclinaison sans fiche (`allergens` à `null`). La vitrine ne montre alors
   * rien — jamais « aucun allergène ».
   *
   * ⚠️ **Ajouté sans changer de version**, comme `mayContain` : un fait
   * durable émis avant le champ se rejoue, et l'absence s'y lit `null`.
   */
  allergenTexts: z.record(z.string().min(1), syncAllergenTextsSchema).nullable().default(null),
  /**
   * **Sur mesure** — une recette faite pour un ou quelques clients (v18,
   * `documentation/catalogue/plan-sur-mesure-par-declinaison.md`, V1 et V3).
   * Un fait de la DÉCLINAISON : le récepteur le pose sur l'article de ce SKU
   * et décide à quels comptes il est attribué — le référentiel ne connaît
   * aucune société.
   *
   * Obligatoire : un émetteur qui l'oublie échoue à l'émission plutôt que de
   * laisser lire « ouvert à tous ».
   */
  customRecipe: z.boolean(),
  /**
   * **Les groupes d'options actifs** sur cette déclinaison (v19,
   * `documentation/catalogue/plan-options-de-commande.md`, § 3.2) — à la
   * pièce comme au poids. Vide = aucune option.
   *
   * Obligatoire : un émetteur qui l'oublie échoue à l'émission plutôt que de
   * laisser lire « aucune option » sur une fiche qui en active.
   */
  optionGroups: z.array(syncOptionGroupSchema),
  /**
   * **L'audience EFFECTIVE de cette déclinaison** — la sienne, sinon celle de
   * sa fiche, sinon celle de sa famille
   * (`documentation/catalogue/plan-audience-par-declinaison.md`, A6). Le
   * récepteur la pose sur l'article de ce SKU ; l'en-tête garde celle de la
   * fiche.
   *
   * ⚠️ **Ajouté sans changer de version**, et **facultatif** : absent (un fait
   * d'avant le champ, ou le push), le récepteur prend l'audience de l'en-tête —
   * ce qu'il faisait, donc rien ne s'élargit pendant le déploiement. L'autre
   * sens n'est pas couvert : un code d'avant qui relit un fait neuf ignore le
   * champ et écrit l'audience de l'en-tête sur l'article.
   */
  audience: z.enum(["pro", "public", "both", "resupply"]).optional(),
});

export type SyncVariant = z.infer<typeof syncVariantSchema>;

/**
 * **Une règle de l'échelle**, telle qu'elle traverse — le rang, et ce qu'il pose.
 *
 * ⚠️ **Renversement assumé de la v6.** Le fil portait la limite **résolue** de
 * chaque déclinaison, sur l'argument qu'« un article se vend seul, il doit
 * pouvoir dire seul quand il ferme ». L'argument valait pour le taux de TVA ; il
 * ne valait pas ici, et trois symptômes le disaient :
 *
 * - **une règle globale se recopiait sur N articles.** La changer réécrivait le
 *   catalogue entier, pour une décision qui tient en une ligne ;
 * - **le diff d'arrivée ne pouvait rien en dire.** Il compare des SKU, et un
 *   changement qui n'est pas par SKU n'y a pas de place : passer la limite
 *   globale de 18 h à 16 h produisait une livraison annoncée « 0 changement »,
 *   qu'un humain devait valider à l'aveugle ;
 * - **la boîte de réception n'avait donc rien à valider**, alors que fermer deux
 *   heures plus tôt sur toute la plateforme est exactement ce qu'on veut voir
 *   passer devant quelqu'un.
 *
 * Ce qui traverse est donc la **donnée**, plus le résultat de son calcul. Le
 * récepteur résout avec {@link resolveOrderTimeLimit}, la même descente que le
 * référentiel — une seule implémentation, dans ce paquet, parce qu'elle est
 * désormais partagée par les deux rives.
 *
 * Les trois valeurs sont **nullables séparément** : c'est l'héritage champ par
 * champ. « Le pain ferme à 16 h » ne redit pas le nombre de jours.
 */
export const syncOrderTimeLimitRuleSchema = z.object({
  scope: z.object({
    type: z.enum(["global", "category", "product", "variant"]),
    /** L'identifiant de la cible ; `null` — et seulement — pour le rang global. */
    id: z.string().min(1).nullable(),
  }),
  /** Combien de jours **avant** l'acheminement la limite tombe. `0` = le jour même. */
  daysBefore: z.number().int().min(0).max(14).nullable(),
  /** `HH:MM` en heure de pendule d'**Europe/Paris**, jamais un instant UTC. */
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/u, "heure attendue au format HH:MM")
    .nullable(),
  /** Le rattrapage après la limite, en minutes. `0` = limite ferme. */
  graceMinutes: z.number().int().min(0).max(720).nullable(),
  /**
   * L'équipe peut-elle passer outre cette limite ? Un article visé par
   * plusieurs règles ne le permet que si toutes le permettent. **Absente = `false`** : une règle émise ou rangée avant que la
   * case existe dit une limite infranchissable, jamais l'inverse.
   */
  staffMayExceed: z.boolean().default(false),
  /**
   * Les produits qu'une règle de famille ne vise pas, nommément. Ils échappent
   * à cette règle seulement. **Absente = aucun** : une règle rangée sans la
   * liste se lit sans exclusion.
   */
  excludedProductIds: z.array(z.string().min(1)).default([]),
});
export type SyncOrderTimeLimitRule = z.infer<typeof syncOrderTimeLimitRuleSchema>;

/**
 * **La limite d'un article, une fois l'échelle descendue** — les trois valeurs,
 * complètes.
 *
 * Elle ne traverse plus (cf. {@link syncOrderTimeLimitRuleSchema}) mais reste le
 * type de ce que la résolution rend, et de ce que le miroir range : une limite
 * n'existe que si le jour ET l'heure sont résolus, et le rattrapage a un défaut
 * honnête — pas de rattrapage déclaré vaut `0`, limite ferme.
 */
export interface SyncOrderTimeLimit {
  readonly daysBefore: number;
  readonly time: string;
  readonly graceMinutes: number;
  /** L'équipe peut passer outre cette limite (avec le droit, en saisie). */
  readonly staffMayExceed: boolean;
}

/** Un produit et ses déclinaisons vendables. Au moins une, sinon rien à vendre. */
/**
 * **Le visuel principal d'une fiche**, tel qu'une vitrine l'affiche.
 *
 * Un seul, et c'est le `hero` du référentiel : une boutique montre une pièce
 * par référence. La galerie reste chez l'émetteur — la transporter ferait
 * voyager des octets qu'aucun écran du récepteur ne demande.
 *
 * Les dimensions accompagnent l'URL parce qu'elles ne servent qu'ensemble :
 * sans elles, la grille ne peut pas réserver la place et la vitrine saute au
 * chargement. `null` = pas mesuré (visuel saisi par son URL), jamais zéro.
 */
export const syncMediaSchema = z.object({
  url: z.string().min(1),
  /** Le texte alternatif, **aplati en français** comme le reste du fil. */
  alt: z.string(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  /**
   * **Le point focal** posé à la médiathèque, en fractions de 0 à 1 — la
   * vitrine recadre autour de lui. `null` = personne ne s'est prononcé, et la
   * vitrine recadre au centre.
   *
   * ⚠️ **Facultatif, et sans changer de version** (cf.
   * `documentation/mediatheque/mediatheque.md` §7,
   * 2026-10-10). Un champ ajouté n'est pas une rupture de forme : un envoi qui
   * l'omet garde exactement le sens d'avant (« centre »), et un récepteur qui
   * ne le connaît pas l'ignore. Le rendre requis exigerait un bump ET ferait
   * du schéma stocké, qui réutilise celui-ci, un lecteur incapable de relire
   * une livraison en attente reçue la veille. L'absence se lit `null`.
   */
  focal: z
    .object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })
    .nullable()
    .optional(),
});
export type SyncMedia = z.infer<typeof syncMediaSchema>;

export const syncProductSchema = z.object({
  id: z.string().min(1),
  sku: z.string().min(1),
  name: z.string().min(1),
  categoryId: z.string().min(1),
  kind: z.enum(["daily", "made_to_order", "resale"]),
  variants: z.array(syncVariantSchema).min(1),
  /**
   * La **ligne de vitrine** — `descriptionShort` du référentiel, aplatie en
   * français. `null` = aucun éditorial saisi.
   *
   * La description longue (`descriptionLong`) voyage aussi, mais par le fait
   * du catalogue seul (`pim.catalog_product_changed`, champ `description`),
   * pas par ce fil : la fiche de la boutique l'affiche sous la ligne courte
   * (décision de Hugo, 2026-11-25). `story`, `pairing` et le SEO restent chez
   * l'émetteur : aucun écran du récepteur ne les lit, et en afficher un est
   * une décision de produit, pas un élargissement de tuyau.
   *
   * ⚠️ **`null` n'est pas la chaîne vide.** Rien n'a été écrit, ce qui n'est pas
   * la même chose qu'une ligne effacée ; l'écran de réception doit pouvoir dire
   * lequel des deux vient d'arriver.
   */
  note: z.string().nullable(),
  /** Le visuel principal — le `hero` du référentiel, ou `null`. */
  image: syncMediaSchema.nullable(),
  /**
   * La **vignette de rayon** — le `thumbnail` du référentiel, ou `null`.
   *
   * 🔴 Absente jusqu'à la v10, et c'était un trou visible depuis l'écran : le
   * référentiel proposait cinq usages, on pouvait en choisir un nommé
   * « vignette de rayon (4/3) »… et rien ne le transportait. Mettre une image
   * en vignette ne produisait AUCUN effet, même après un push. Un écran qui
   * offre un geste sans effet apprend à se méfier de lui.
   *
   * ⚠️ **Deux champs plutôt qu'une carte de rôles.** Le fil ne porte que ce
   * qu'un récepteur affiche : une boutique montre une pièce par référence dans
   * un rayon, et une ouverture dans la fiche. `lifestyle` et `print` restent
   * chez l'émetteur tant qu'aucun écran ne les demande — les faire voyager
   * donnerait au récepteur des champs à tenir à jour sans lecteur.
   *
   * ⚠️ `null` = la fiche n'en porte pas. Le récepteur retombe alors sur
   * {@link image} : une ouverture recadrée vaut mieux qu'un vide, et c'est
   * exactement ce que la boutique faisait avant la v10.
   */
  thumbnail: syncMediaSchema.nullable(),
  /**
   * **Vendu seulement pendant une opération** — la bûche, pas le croissant.
   *
   * 🔴 Un fait de l'ARTICLE, pas de son opération, depuis la v11 (D3 de
   * `documentation/operations-datees/architecture-operations-datees.md`). La première
   * conception le lisait dans la ligne d'opération : retirer la bûche de la
   * sélection, masquer Noël à la réception ou l'archiver au référentiel la
   * faisaient alors sortir de toute opération — donc vendre toute l'année.
   * Porté ici, tout ce qui retire une opération fait tomber l'article du bon
   * côté : invisible, jamais libre.
   *
   * Sur le PRODUIT comme la ligne et les visuels : le référentiel le range sur
   * la fiche, et le récepteur le descend sur chacun de ses articles.
   *
   * Obligatoire : un émetteur qui l'oublie échoue à l'émission, plutôt que de
   * produire un article qu'on lirait « courant » par défaut.
   */
  operationOnly: z.boolean(),
  /**
   * **Demande le froid** — conservation réfrigérée, depuis la v12 (lot 4 bis du
   * plan de préparation de tournée, v2-2 : une propriété du PRODUIT, une seule
   * vérité). Le récepteur le descend sur ses articles et le relaie à la
   * livraison, qui ne charge un produit froid qu'en bac isotherme.
   *
   * Obligatoire, comme `operationOnly` : un émetteur qui l'oublie échoue à
   * l'émission plutôt que de produire un article qu'on lirait « sec ».
   */
  requiresCold: z.boolean(),
  /**
   * **Montrer chaque déclinaison en vignette** (v16) — **relu, plus émis** :
   * toute déclinaison en vente paraît au rayon. Facultatif pour qu'un fait
   * émis avant reste lisible ; le récepteur l'ignore.
   */
  variantsAsTiles: z.boolean().optional(),
});
export type SyncProduct = z.infer<typeof syncProductSchema>;

/**
 * Un texte d'annonce **dans ses trois langues** — le français toujours.
 *
 * ⚠️ **Exception assumée au fil monolingue.** Le nom d'une famille ou d'un
 * article y voyage aplati en français, parce que la plateforme ne le montre
 * qu'en français. Celui d'une opération s'affiche TEL QUEL dans l'annonce de
 * la vitrine, qui est en trois langues : l'aplatir ici obligerait à le
 * rechercher ailleurs, et la plateforme n'a pas d'ailleurs (D10).
 */
export const syncLocalizedTextSchema = z.object({
  fr: z.string().min(1),
  en: z.string().min(1).optional(),
  it: z.string().min(1).optional(),
});
export type SyncLocalizedText = z.infer<typeof syncLocalizedTextSchema>;

/**
 * **Une opération datée** — Noël, Pâques, la galette — telle qu'elle traverse
 * depuis la v11 (D10 de `documentation/operations-datees/architecture-operations-datees.md`).
 *
 * Elle naît au référentiel (D1) et la plateforme la **reçoit** : elle peut la
 * restreindre à la réception, jamais l'étendre (D9). Seules les opérations NON
 * archivées traversent ; une clé qui disparaît d'un envoi est marquée retirée
 * par le récepteur, jamais effacée — une clé ne se réemploie pas, et la
 * surcharge locale doit garder son parent.
 */
export const syncOperationSchema = z.object({
  /** Minuscules, chiffres, tirets (`noel-2026`). Jamais réemployée. */
  key: z.string().min(1),
  name: syncLocalizedTextSchema,
  /** `null` = aucune accroche saisie. */
  lede: syncLocalizedTextSchema.nullable(),
  /**
   * Une image de la médiathèque, ou `null`. Sans dimensions : l'annonce les
   * recadre — autour de `focal`, lu à la médiathèque au moment du push (cf.
   * `documentation/mediatheque/mediatheque.md` §7 bis, 2026-10-11 ; entre
   * deux push, le fait `pim.operation_image_changed` le fait suivre).
   * Facultatif et sans changer de version, pour la raison de
   * {@link syncMediaSchema} : un envoi qui l'omet dit « centre ».
   */
  image: z
    .object({
      url: z.string().min(1),
      alt: z.string(),
      focal: z
        .object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })
        .nullable()
        .optional(),
    })
    .nullable(),
  /**
   * Trois INSTANTS : le rayon paraît, la commande ouvre, la commande ferme.
   * `orderFrom` à `null` = on commande dès l'annonce.
   */
  announceFrom: z.string().datetime({ offset: true }),
  orderFrom: z.string().datetime({ offset: true }).nullable(),
  orderUntil: z.string().datetime({ offset: true }),
  /**
   * Deux JOURS `AAAA-MM-JJ` : une commande porte un jour de retrait, pas un
   * instant. Le lendemain de `pickupUntil` à minuit, heure de Paris, tout
   * s'éteint — c'est au lecteur de faire cette traduction, par le fuseau, et
   * jamais en collant un `T00:00Z`.
   */
  pickupFrom: z.string().date(),
  pickupUntil: z.string().date(),
  audience: z.enum(["pro", "public", "both"]),
  /**
   * Les SKU de la sélection, **dans l'ordre du rayon**, et seulement ceux que
   * CET envoi porte : un article de la sélection qui ne part pas (non publié,
   * sans prix, canal fermé) est nommé dans les exclusions de l'émetteur, pas
   * transporté vers un récepteur qui ne le connaît pas.
   */
  skus: z.array(z.string().min(1)),
});
export type SyncOperation = z.infer<typeof syncOperationSchema>;

/**
 * Le payload complet d'un push.
 *
 * `generatedAt` est l'instant d'**émission**, pas de réception : c'est lui qui
 * permet de refuser un snapshot arrivé dans le désordre, ce qu'aucune horloge
 * du récepteur ne saurait faire.
 */
export const catalogSnapshotSchema = z.object({
  version: z.literal(CATALOG_SNAPSHOT_VERSION),
  generatedAt: z.string().datetime({ offset: true }),
  categories: z.array(syncCategorySchema),
  products: z.array(syncProductSchema),
  /**
   * **L'échelle des limites de commande**, telle que le référentiel la pose.
   *
   * Quelques lignes pour tout le catalogue, là où la v6 en recopiait une par
   * déclinaison. Un tableau **vide** est le cas courant et il est net : personne
   * n'a posé de limite, donc rien ne ferme. À ne pas confondre avec le champ
   * ABSENT d'un snapshot antérieur à la v7, où la limite voyageait ailleurs —
   * c'est la VERSION qui distingue les deux, jamais la longueur du tableau.
   */
  orderTimeLimits: z.array(syncOrderTimeLimitRuleSchema),
  /**
   * **Les opérations datées**, non archivées, depuis la v11.
   *
   * Un tableau **vide** est net : le référentiel n'en prépare aucune, et le
   * récepteur marque retirées celles qu'il tenait. À ne pas confondre avec le
   * champ ABSENT d'un envoi antérieur à la v11 — c'est la VERSION qui
   * distingue les deux, jamais la longueur du tableau.
   */
  operations: z.array(syncOperationSchema),
});
export type CatalogSnapshot = z.infer<typeof catalogSnapshotSchema>;

/**
 * **Le même snapshot, relu depuis un stockage** — et volontairement plus
 * tolérant que celui du fil.
 *
 * L'inbox de revue garde une arrivée en `jsonb` jusqu'à ce qu'un humain la
 * valide. Cette attente **traverse les déploiements** : une livraison mise en
 * file un mardi peut être relue le jeudi, sur un code qui a changé entre-temps.
 * La revalider avec le schéma du fil la rendrait illisible au premier champ
 * ajouté — c'est-à-dire qu'un ajout de champ ferait disparaître une livraison en
 * attente, sans rien casser visiblement au moment du déploiement.
 *
 * Deux assouplissements, et deux seulement :
 *
 * - **la version est acceptée si elle est CONNUE**, pas seulement si elle est la
 *   dernière. Une arrivée d'une version qu'on ne connaît pas reste refusée : le
 *   but est de relire le passé, jamais de deviner l'avenir ;
 * - **les champs ajoutés après coup peuvent manquer**, et prennent alors la
 *   valeur qui décrit le mieux ce silence — ici `null`, « aucune limite », ce
 *   qui est exactement le comportement d'avant leur existence.
 *
 * Le schéma du fil, lui, **reste strict** : un émetteur qui oublie un champ doit
 * échouer à l'émission, pas produire une arrivée dégradée.
 */
export const storedCatalogSnapshotSchema = catalogSnapshotSchema.extend({
  version: z.union([
    z.literal(5),
    z.literal(6),
    z.literal(7),
    z.literal(8),
    z.literal(9),
    z.literal(10),
    z.literal(11),
    z.literal(12),
    z.literal(13),
    z.literal(14),
    z.literal(15),
    z.literal(16),
    z.literal(17),
    z.literal(18),
    z.literal(19),
    z.literal(20),
  ]),
  products: z.array(
    syncProductSchema.extend({
      // Absent avant la v11 : aucun article n'était réservé aux opérations,
      // qui ne traversaient pas. Une arrivée d'avant la bascule se lit donc
      // « aucun article exclusif » — ce qui était vrai. Pas de `false` de
      // remplacement ici : c'est la VERSION qui dit comment lire.
      operationOnly: z.boolean().optional(),
      // Absent avant la v12 : le froid ne traversait pas, et aucun article
      // n'était déclaré froid. C'est la VERSION qui dit comment lire.
      requiresCold: z.boolean().optional(),
      // Le sur mesure de la FICHE, porté par la v17 seule : absent avant (il
      // se posait au commerce), et descendu sur la déclinaison depuis la v18.
      // C'est la VERSION qui dit comment lire.
      customRecipe: z.boolean().optional(),
      // Absents avant la v8 : l'éditorial et le visuel ne traversaient pas. Une
      // arrivée d'avant la bascule reste lisible, et se lit alors « ni ligne ni
      // visuel » — ce qui est exact : elle n'en portait pas.
      note: z.string().nullable().optional(),
      image: syncMediaSchema.nullable().optional(),
      // Absente avant la v10 : la vignette de rayon ne traversait pas, et une
      // arrivée d'avant la bascule se lit donc « pas de vignette » — ce qui
      // est exact, elle n'en portait pas. Le récepteur retombe sur `image`,
      // c'est-à-dire sur le comportement d'hier.
      thumbnail: syncMediaSchema.nullable().optional(),
      variants: z
        .array(
          syncVariantSchema.extend({
            // Absent avant la v7 : le fil n'y portait pas l'identifiant de la
            // déclinaison, faute d'en avoir eu besoin.
            id: z.string().min(1).optional(),
            // Absents avant la v9 : le prix PUBLIC ne traversait pas — seul son
            // dérivé professionnel le faisait. Une arrivée d'avant la bascule se
            // lit donc « on ne sait pas ce qu'un particulier paierait », ce qui
            // est exact : elle ne le portait pas. ⚠️ Le repli n'est PAS un prix
            // à zéro et ne peut pas l'être : un prix manquant qui se lit
            // « gratuit » est la faute que le fil refuse en le disant `null`
            // (« pas vendable au public »). Cette ligne invoquait jusqu'au
            // 2026-10-27 un `priceMillicents` requis ; il est nullable depuis
            // (`saisir-un-prix.md`), vérifié ce jour-là.
            publicTtcCents: z.number().int().nonnegative().nullable().optional(),
            publicByContext: z.record(z.string().min(1), syncContextPriceSchema).optional(),
            // Absents avant la v13 : les prix au kilo ne traversaient pas, et
            // une arrivée d'avant se lit « non saisi » — ce qui est exact.
            proPricePerKgMillicents: z.number().int().positive().nullable().optional(),
            publicPricePerKgTtcCents: z.number().int().positive().nullable().optional(),
            // Absents avant la v14 : la vente au poids n'existait pas, et une
            // arrivée d'avant se lit « à la pièce, sans pas ni minimum » — ce
            // qui est exact. C'est la VERSION qui dit comment lire.
            saleUnit: syncSaleUnitSchema.optional(),
            weightMinGrams: z.number().int().positive().nullable().optional(),
            weightStepGrams: z.number().int().positive().nullable().optional(),
            // Absente avant la v15 : aucune quantité minimale n'existait.
            minQuantities: syncMinQuantitiesSchema.optional(),
            // Absent avant la v20 : aucun multiple de commande n'existait.
            orderMultiples: syncOrderMultiplesSchema.optional(),
            // Absent avant la v18 : le sur mesure était un fait de la fiche
            // (v17), ou ne traversait pas. Jamais lu `false` : c'est la
            // VERSION qui dit comment lire.
            customRecipe: z.boolean().optional(),
            // Absentes avant la v19 : aucune option de commande ne traversait.
            // C'est la VERSION qui dit comment lire.
            optionGroups: z.array(syncOptionGroupSchema).optional(),
            // La limite RÉSOLUE, telle que la v6 la portait sur l'article. Elle
            // n'est plus émise, et reste lisible : une arrivée mise en file un
            // mardi peut être relue le jeudi, sur un code qui a changé.
            orderTimeLimit: z
              .object({
                daysBefore: z.number().int().min(0).max(14),
                time: z
                  .string()
                  .regex(/^([01]\d|2[0-3]):[0-5]\d$/u, "heure attendue au format HH:MM"),
                graceMinutes: z.number().int().min(0).max(720),
              })
              .nullable()
              .optional(),
          }),
        )
        .min(1),
    }),
  ),
  /** Absentes avant la v7 : l'échelle ne traversait pas. */
  orderTimeLimits: z.array(syncOrderTimeLimitRuleSchema).optional(),
  /**
   * Absentes avant la v11 : les opérations ne traversaient pas. ⚠️ Une arrivée
   * v10 acceptée après le déploiement se lit « aucune opération », et le
   * récepteur marque donc retirées toutes celles qu'il tenait jusqu'à l'envoi
   * suivant — sans danger, aucun article n'y étant exclusif (D10, et le
   * runbook : « Avant de déployer le fil v11 »).
   */
  operations: z.array(syncOperationSchema).optional(),
});

/**
 * Ce que le récepteur répond, pour que l'émetteur puisse **enregistrer** ce que
 * son push a réellement produit.
 *
 * Un push qui rend `200` sans rien dire laisse le PIM croire que 92 produits
 * sont en ligne alors que 3 ont été rejetés. Les compteurs sont donc la réponse,
 * pas un journal facultatif.
 */
export const catalogIngestionReportSchema = z.object({
  acceptedProducts: z.number().int().nonnegative(),
  acceptedVariants: z.number().int().nonnegative(),
  acceptedCategories: z.number().int().nonnegative(),
  /**
   * Les SKU **retirés** du catalogue par ce push : présents avant, absents du
   * snapshot. Nommés plutôt que comptés — un produit qui disparaît d'une
   * boutique est une nouvelle, et la première question est « lesquels ».
   */
  removedSkus: z.array(z.string().min(1)),
  appliedAt: z.string().datetime({ offset: true }),
  /**
   * Ce que la destination a **fait** du snapshot.
   *
   * `applied` : les faits de vente sont écrits, le client voit le nouveau
   * catalogue. `queued` : la livraison est reçue et **attend une validation
   * humaine** — rien n'est en vente, et les compteurs disent ce qui est ARRIVÉ,
   * pas ce qui est parti au client.
   *
   * ⚠️ Sans ce champ, un émetteur ne peut pas distinguer les deux : il lirait
   * « 92 acceptés, aucun retrait » et conclurait que le catalogue est en ligne,
   * alors que des retraits attendent précisément d'être relus. Le compteur est
   * exact dans les deux cas ; c'est son SENS qui change.
   *
   * Défaut `applied` : le contrat est servi, et une destination qui ne connaît
   * pas encore la réception applique, comme avant.
   */
  status: z.enum(["applied", "queued"]).default("applied"),
});
export type CatalogIngestionReport = z.infer<typeof catalogIngestionReportSchema>;

/**
 * Un snapshot **tel qu'il ressort d'un stockage** : une version connue, et les
 * champs récents éventuellement absents. Tout `CatalogSnapshot` en est un —
 * l'inverse n'est pas vrai.
 *
 * ⚠️ Les champs assouplis restent **optionnels en sortie**, sans valeur de
 * remplacement. Un `.transform(v => v ?? null)` serait plus confortable à lire
 * et rendrait le type de sortie exigeant : un snapshot du fil, qui ne porte plus
 * ces champs, cesserait d'en être un — et la phrase ci-dessus deviendrait
 * fausse. Surtout, la valeur de remplacement effacerait la seule chose qui
 * compte ici : la différence entre « absent » et « posé à rien ». C'est la
 * VERSION qui dit comment lire, jamais la présence d'un champ.
 */
export type StoredCatalogSnapshot = z.infer<typeof storedCatalogSnapshotSchema>;
