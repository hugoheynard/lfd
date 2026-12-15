import { z } from "zod";

import type { CatalogFamilyView } from "./catalog.js";
import {
  mercurialePromotionPolicySchema,
  type MercurialePromotionPolicyView,
} from "./mercuriale-promotion-policy.js";
import { discountLabelIn, type DiscountLabelView } from "./discount-label.js";
import {
  generalDiscountChangeSchema,
  generalDiscountSchema,
  type GeneralDiscountChangeView,
  type GeneralDiscountView,
} from "./mercuriale-general-discount.js";

/**
 * ## L'unité de l'argent, dans tout ce fichier
 *
 * **Un PRIX UNITAIRE est en millicentimes (10⁻⁵ €). Un MONTANT est en
 * centimes.** La frontière n'est pas « posé ou dérivé » : c'est « multiplié par
 * une quantité, ou pas ».
 *
 * Un prix unitaire se multiplie, donc son arrondi se multiplie avec lui. Deux
 * raisons l'ont fait descendre sous le centime, et elles se rejoignent :
 *
 * - un hors taxe **déduit** d'un prix d'étiquette ne tombe presque jamais juste
 *   (9,00 € TTC à 10 % font 8,181818… € HT) ;
 * - un devis grand compte se **pose** avec ses décimales, parce que le volume
 *   les rend visibles sur la facture.
 *
 * Les montants — total de ligne, sous-total, TVA, frais, remise, paiement —
 * restent en centimes : ce sont des sommes réellement échangées, et c'est en
 * les formant qu'on arrondit, **une seule fois**.
 *
 * Cf. `documentation/pricing/centime-et-tva/architecture-prix-ancre-ttc.md`.
 */

/**
 * Le vocabulaire du **prix** — cf.
 * `documentation/pricing/moteur/architecture-resolution-de-prix.md`.
 *
 * Il sert **deux publics**, et c'est pourquoi il ne s'appelle plus
 * « pricing-admin » : le staff qui saisit les règles, et le client qui lit la
 * trace figée sur sa commande. `PriceStepView` traverse les deux.
 *
 * Ce qui ne traverse jamais le fil, c'est le **calcul**. Ce qu'un écran reçoit
 * est le résultat d'une résolution faite par la fonction qui facture, jamais de
 * quoi la refaire côté navigateur : deux implémentations du prix finiraient par
 * en donner deux, et celle qu'on regarde le moins divergerait.
 */

/** Les étages, dans l'ordre où ils s'appliquent. L'ordre EST la décision. */
export const priceStageSchema = z.enum(["mercuriale", "volume", "promotion", "geste"]);
export type PriceStage = z.infer<typeof priceStageSchema>;

/**
 * Les étages qu'une règle **saisie** peut porter — l'étage `volume` en est
 * exclu, et c'est la porte fermée.
 *
 * Le volume n'est plus une règle : c'est un **barème**, une échelle entière qui
 * se pose d'un geste et qu'un agrégat refuse de laisser régresser. Tant que les
 * deux chemins coexistaient, on pouvait poser « 100+ à −5 % » en règle libre à
 * côté d'un barème accordant −10 % dès 50 : deux décisions au même étage, dont
 * aucune ne voyait l'autre, et dont la plus spécifique gagnait par accident. Le
 * barème existait précisément pour rendre ce cas impossible.
 *
 * L'étage, lui, **reste** dans {@link priceStageSchema} : le barème s'y présente
 * au moment du calcul, et toutes les traces déjà figées le nomment. Ce qui
 * disparaît, c'est la façon de l'écrire à la main — pas l'étage.
 *
 * ---
 *
 * **La mercuriale en est sortie le 2026-09-08**, et pour la même raison, un cran
 * plus tôt. Elle n'est pas une règle qu'on écrit : c'est une **grille posée sur
 * un client**, avec son écran, ses invariants et son unité. Deux façons de la
 * produire — la fiche d'un compte et une règle nue — donnaient deux objets que
 * rien ne pouvait rapprocher, et la seconde n'avait aucun appelant : le panneau
 * de saisie n'offre que « promotion » et « geste » depuis toujours.
 *
 * Ce qui se serait passé sinon : une mercuriale saisie à la main survivant dans
 * `price_rules` à côté de la grille du même client, deux décisions au même étage
 * qu'aucune contrainte ne voit ensemble, et `AmbiguousPriceRulesError` — un
 * **400 au paiement**. Exactement le cas que le barème a fermé ici même.
 *
 * L'étage, lui, **reste** dans {@link priceStageSchema}, comme pour le volume :
 * la grille s'y présente au moment du calcul, et toutes les traces figées le
 * nomment.
 */
export const authoredPriceStageSchema = z.enum(["promotion", "geste"]);
export type AuthoredPriceStage = z.infer<typeof authoredPriceStageSchema>;

/** Ce qu'une règle vise, du plus large au plus précis. */
export const priceScopeTypeSchema = z.enum(["global", "category", "product", "variant"]);
export type PriceScopeType = z.infer<typeof priceScopeTypeSchema>;

/** Qui elle vise, du plus large au plus précis. */
export const priceAudienceTypeSchema = z.enum(["all", "segment", "company"]);
export type PriceAudienceType = z.infer<typeof priceAudienceTypeSchema>;

export const priceDirectionSchema = z.enum(["increase", "decrease"]);
export type PriceDirection = z.infer<typeof priceDirectionSchema>;

export const priceModeSchema = z.enum(["percent", "amount"]);
export type PriceMode = z.infer<typeof priceModeSchema>;

/** Étiquettes des étages, écrites une fois — l'écran ne les réinvente pas. */
export const PRICE_STAGE_LABELS: Readonly<Record<PriceStage, string>> = {
  mercuriale: "Mercuriale",
  volume: "Volume",
  promotion: "Promotion",
  geste: "Geste",
};

export const PRICE_SCOPE_LABELS: Readonly<Record<PriceScopeType, string>> = {
  global: "Tout le catalogue",
  category: "Famille",
  product: "Produit",
  variant: "Déclinaison",
};

/**
 * La portée d'une règle ou d'un plancher.
 *
 * `id` est `null` **si et seulement si** `type === 'global'`. Le serveur le
 * refuse dans les deux sens : une portée « famille » sans famille ne vise rien,
 * et une portée « tout le catalogue » qui nomme une famille dit deux choses
 * contradictoires.
 */
export const priceScopeSchema = z.object({
  type: priceScopeTypeSchema,
  id: z.string().min(1).nullable(),
});
export type PriceScopePayload = z.infer<typeof priceScopeSchema>;

export const priceAudienceSchema = z.object({
  type: priceAudienceTypeSchema,
  id: z.string().min(1).nullable(),
});
export type PriceAudiencePayload = z.infer<typeof priceAudienceSchema>;

/**
 * Ce qu'une règle **fait** au prix : elle en pose un, ou elle modifie l'entrant.
 *
 * La distinction n'est pas cosmétique. Une mercuriale saisie en « −13 % » suit
 * le tarif de liste : le jour où il augmente, le prix négocié augmente avec lui
 * — ce n'est pas ce qu'on a promis au client. Un tarif négocié est un engagement
 * en euros, il se stocke en euros.
 */
export const priceEffectSchema = z
  .discriminatedUnion("nature", [
    z.object({
      nature: z.literal("replace"),
      /** Le prix posé, HT en **millicentimes**. Zéro passe — un article offert est réel. */
      amountMillicents: z.number().int().nonnegative(),
    }),
    z.object({
      nature: z.literal("alter"),
      direction: priceDirectionSchema,
      mode: priceModeSchema,
      /**
       * Points de base si `percent`, **millicentimes** si `amount`. Toujours
       * positif : le signe se dit par `direction`, jamais par le nombre.
       *
       * Millicentimes et non centimes, parce qu'une altération modifie un PRIX
       * UNITAIRE — et que tout prix unitaire vit en millicentimes dans ce
       * fichier. Le commentaire disait « centimes » ; trois panneaux de saisie
       * l'ont cru et ont converti les euros en centimes, si bien qu'une règle
       * « −0,05 € » retirait 0,00005 € (corrigé le 2026-09-03). Un montant de
       * PANIER — remise de retrait, frais de zone — reste, lui, en centimes :
       * c'est une somme échangée, pas un prix unitaire.
       */
      value: z.number().int().positive(),
    }),
  ])
  /**
   * **Une baisse en pourcentage ne dépasse pas 100 %.**
   *
   * Sans cette borne, « −150 % » se saisissait, se persistait, et rendait un
   * prix NÉGATIF au bout de la chaîne — que la ligne de commande refusait
   * ensuite : un checkout cassé pour le client, pendant que l'écran de
   * tarification affichait tranquillement « −3,00 € ».
   *
   * Portée sur l'union entière et non sur son membre : un `.refine` à
   * l'intérieur d'une union discriminée en fait un `ZodEffects`, que
   * `discriminatedUnion` refuse.
   *
   * Bornée ici et pas seulement dans l'agrégat : c'est la frontière que
   * traverse toute saisie, import et rattrapage compris.
   */
  .refine(
    (effect) => effect.nature !== "alter" || effect.mode !== "percent" || effect.value <= 10_000,
    {
      message: "Une baisse en pourcentage ne peut pas dépasser 100 % (10 000 points de base).",
      path: ["value"],
    },
  );
export type PriceEffectPayload = z.infer<typeof priceEffectSchema>;

/**
 * Créer une règle. Le serveur refuse tout ce que l'agrégat refuse.
 *
 * `stage` est l'étage **saisissable** : le volume ne s'écrit plus règle par
 * règle, il se pose en barème (cf. {@link authoredPriceStageSchema}).
 */
export const createPriceRulePayloadSchema = z.object({
  stage: authoredPriceStageSchema,
  scope: priceScopeSchema,
  audience: priceAudienceSchema,
  /** Palier de quantité. `null` = aucun seuil. */
  minQuantity: z.number().int().positive().nullable(),
  effect: priceEffectSchema,
  /** Ce que la trace affichera au client et au service client. */
  label: z.string().min(1).max(120),
  /** Borne basse **incluse**. */
  validFrom: z.string().datetime(),
  /** Borne haute **exclue**. `null` = ouverte. */
  validTo: z.string().datetime().nullable(),
  /**
   * **Cumuler par-dessus une mercuriale.**
   *
   * Une mercuriale scelle la chaîne : le tarif négocié est le prix, et les
   * étages suivants sont transparents. Cocher ceci sur une promotion dit « elle
   * vise AUSSI les comptes au tarif négocié » — donc une remise par-dessus une
   * remise déjà accordée.
   *
   * `false` par défaut, et le défaut est la décision : le cumul non voulu coûte
   * de la marge en silence, le cumul manquant se remarque au premier appel.
   */
  stacksOverMercuriale: z.boolean().default(false),
});
export type CreatePriceRulePayload = z.infer<typeof createPriceRulePayloadSchema>;

/**
 * La **condition de déverrouillage** d'un plancher dynamique.
 *
 * Deux termes, et **les deux** doivent être remplis — la plus stricte gagne. Un
 * terme absent est réputé rempli ; les deux absents feraient du plancher
 * dynamique un plancher tout court, ce que le serveur refuse.
 */
export const floorUnlockSchema = z.object({
  /** Quantité minimale **sur la commande**. `null` = pas de condition. */
  minQuantity: z.number().int().positive().nullable(),
  /**
   * Ratio de volume **observé** requis, en points de base (`12500` = ×1,25).
   * L'écran propose par défaut le ratio iso-chiffre de la baisse. `null` = pas
   * de condition.
   */
  minVolumeRatioBp: z.number().int().positive().nullable(),
});
export type FloorUnlockPayload = z.infer<typeof floorUnlockSchema>;

/** Un plancher plus bas, et la clé qui l'ouvre. */
export const dynamicFloorSchema = z.object({
  mode: priceModeSchema,
  value: z.number().int().positive(),
  unlock: floorUnlockSchema,
});
export type DynamicFloorPayload = z.infer<typeof dynamicFloorSchema>;

/**
 * **La clientèle d'une limite** : `pro` ou `public` — les valeurs de
 * `OrderClientele`, et le même enum Postgres en base.
 *
 * `pro` par défaut partout où elle entre : le front en ligne n'envoie rien, et
 * doit continuer de viser la limite pro (`limites-de-prix.md`).
 */
export const floorClienteleSchema = z.enum(["pro", "public"]);
export type FloorClientele = z.infer<typeof floorClienteleSchema>;

/** `?clientele=` sur confirmer, archiver et lister les limites. */
export const floorClienteleQuerySchema = z.object({
  clientele: floorClienteleSchema.default("pro"),
});
export type FloorClienteleQuery = z.infer<typeof floorClienteleQuerySchema>;

/**
 * Poser un plancher sur une portée. **Idempotent par portée** : re-poser
 * remplace, il n'y a jamais deux limites sur la même cible.
 *
 * `mode` / `value` décrivent le **mur** — jamais franchi, quoi qu'il arrive.
 * `dynamic` décrit la **porte** : un plancher plus bas que le volume ouvre.
 */
export const setPriceFloorPayloadSchema = z.object({
  scope: priceScopeSchema,
  mode: priceModeSchema,
  /**
   * Points de base du **prix canonique** si `percent`, **millicentimes** si
   * `amount` — un plancher est un prix unitaire. Cf. `priceEffectSchema.value`
   * pour ce que « centimes » a coûté ici.
   */
  value: z.number().int().positive(),
  /** La porte, ou `null` s'il n'y en a pas. */
  dynamic: dynamicFloorSchema.nullable().default(null),
  /** La clientèle visée. Absente = `pro`, ce que le front en ligne envoie. */
  clientele: floorClienteleSchema.default("pro"),
});
/** La charge telle que le serveur la lit, défauts appliqués : `clientele` y est toujours. */
export type ParsedSetPriceFloorPayload = z.infer<typeof setPriceFloorPayloadSchema>;
/**
 * La charge telle qu'un client l'**envoie** : `clientele` y est facultative.
 *
 * Distincte de {@link ParsedSetPriceFloorPayload} pour ne pas casser le contrat
 * servi (`CLAUDE.md` §0) : le front en ligne construit cette charge sans
 * clientèle, et le type en sortie de Zod la rendrait obligatoire.
 */
export type SetPriceFloorPayload = Omit<ParsedSetPriceFloorPayload, "clientele"> & {
  readonly clientele?: FloorClientele;
};

/** Une règle telle que l'écran la lit. */
export interface PriceRuleView {
  readonly id: string;
  readonly stage: PriceStage;
  readonly scope: PriceScopePayload;
  readonly audience: PriceAudiencePayload;
  readonly minQuantity: number | null;
  readonly effect: PriceEffectPayload;
  readonly label: string;
  /**
   * Agit-elle **malgré** une mercuriale ? Cf. `createPriceRulePayloadSchema`.
   *
   * Sur l'écran, c'est ce qui distingue « promotion de rentrée » de « promotion
   * de rentrée, comptes négociés compris » — deux décisions dont l'écart se
   * mesure en marge, et qu'aucun autre champ ne laisse deviner.
   */
  readonly stacksOverMercuriale: boolean;
  readonly validFrom: string;
  readonly validTo: string | null;
  /**
   * L'id de la fiche staff de l'auteur, ou une valeur qui ne désigne personne —
   * un marqueur (`system`, `seed-pim`…) ou un `sub` que la conversion n'a
   * rattaché à aucune fiche. L'écran affiche `createdByName` et ne lit ce champ
   * que quand le nom manque.
   */
  readonly createdBy: string;
  /**
   * « Prénom Nom » de l'auteur, résolu au serveur par l'annuaire. `null` =
   * la valeur ne désigne aucune fiche (marqueur, `sub` jamais lié) :
   * l'écran affiche alors `createdBy` tel quel.
   */
  readonly createdByName: string | null;
  readonly createdAt: string;
  /**
   * Où en est la décision — cf. {@link ruleStatusSchema}.
   *
   * **Dérivé** des dates ci-dessous, jamais stocké : une colonne `status` aurait
   * pu contredire ce qui l'a produite, et l'écran aurait affiché « en vigueur »
   * sur une règle portant une date d'archivage.
   */
  readonly status: RuleStatus;
  /** Quand, et par qui, elle a été suspendue. `null` = elle ne l'est pas. */
  readonly pausedAt: string | null;
  /**
   * L'id de la fiche staff de l'auteur, ou une valeur qui ne désigne personne —
   * un marqueur (`system`, `seed-pim`…) ou un `sub` que la conversion n'a
   * rattaché à aucune fiche. L'écran affiche `pausedByName` et ne lit ce champ
   * que quand le nom manque.
   */
  readonly pausedBy: string | null;
  /**
   * « Prénom Nom » de l'auteur, résolu au serveur par l'annuaire. `null` =
   * la valeur ne désigne aucune fiche (marqueur, `sub` jamais lié) :
   * l'écran affiche alors `pausedBy` tel quel.
   */
  readonly pausedByName: string | null;
  /** Quand, par qui, et pourquoi elle a été archivée. */
  readonly archivedAt: string | null;
  /**
   * L'id de la fiche staff de l'auteur, ou une valeur qui ne désigne personne —
   * un marqueur (`system`, `seed-pim`…) ou un `sub` que la conversion n'a
   * rattaché à aucune fiche. L'écran affiche `archivedByName` et ne lit ce
   * champ que quand le nom manque.
   */
  readonly archivedBy: string | null;
  /**
   * « Prénom Nom » de l'auteur, résolu au serveur par l'annuaire. `null` =
   * la valeur ne désigne aucune fiche (marqueur, `sub` jamais lié) :
   * l'écran affiche alors `archivedBy` tel quel.
   */
  readonly archivedByName: string | null;
  readonly archiveReason: string | null;
}

/**
 * L'état d'une règle tarifaire.
 *
 * - `active` — elle s'applique quand sa fenêtre le dit ;
 * - `paused` — elle n'agit plus **et garde sa place** : la reprise ne peut donc
 *   pas échouer sur une jumelle posée entre-temps ;
 * - `archived` — terminal : elle n'agit plus et **rend sa place**.
 *
 * Rien ne s'efface. Une règle a facturé, elle a fait un prix, et la supprimer
 * effacerait l'explication d'une facture qui, elle, reste.
 */
export const ruleStatusSchema = z.enum(["active", "paused", "archived"]);
export type RuleStatus = z.infer<typeof ruleStatusSchema>;

export const RULE_STATUS_LABELS: Readonly<Record<RuleStatus, string>> = {
  active: "En vigueur",
  paused: "En pause",
  archived: "Archivée",
};

/**
 * Le **motif** d'un geste qui arrête quelque chose.
 *
 * Facultatif, délibérément : rendre le motif obligatoire produirait des « ok » et
 * des « . » — des champs remplis qui n'apprennent rien et donnent l'illusion
 * d'une traçabilité. Écrit, il l'est parce que quelqu'un avait à dire.
 */
export const pricingReasonPayloadSchema = z.object({
  reason: z.string().min(1).max(280).nullable().default(null),
});
/**
 * **Renommer une règle** — le libellé, et rien d'autre.
 *
 * Il n'y a pas de `PUT /rules/:id` qui remplacerait l'effet, la portée ou la
 * fenêtre : les changer sur une règle qui a déjà facturé réécrirait
 * l'explication de factures déjà payées. Pour cela, archiver-et-reposer, qui
 * laisse les deux décisions visibles côte à côte.
 */
export const renamePriceRulePayloadSchema = z.object({
  label: z.string().min(1).max(120),
});
export type RenamePriceRulePayload = z.infer<typeof renamePriceRulePayloadSchema>;

export type PricingReasonPayload = z.infer<typeof pricingReasonPayloadSchema>;

// ---------------------------------------------------------------------------
// Le journal — qui a posé, qui a arrêté, quand
// ---------------------------------------------------------------------------

/**
 * Ce qui peut arriver à une décision tarifaire.
 *
 * `confirmed` n'est pas un synonyme de `posed` : il dit « j'ai regardé l'écart et
 * je maintiens » — la valeur ne bouge pas, la date si. Les confondre effacerait
 * du journal la seule chose qu'on y cherche : quelqu'un a-t-il **revu** cette
 * limite, ou traîne-t-elle depuis deux ans ?
 */
export const pricingActSchema = z.enum([
  "posed",
  "paused",
  "resumed",
  "archived",
  "confirmed",
  "replaced",
  /** Le libellé a changé, **et rien d'autre** — aucun prix n'a bougé. */
  "renamed",
  /** Une mercuriale a reçu un avenant daté : un prix ajouté ou une ligne arrêtée. */
  "amended",
  /** Un plancher reporté sur la référence née d'un détachement : il ne remplace rien. */
  "carried",
  /**
   * Sur le compte tarifaire d'un sous-compte (sujet `company`) : il commence /
   * cesse de suivre la mercuriale de son principal (`sous-comptes.md`, S3).
   */
  "started",
  "ended",
  /** Sur le compte tarifaire du principal : un sous-compte rejoint / quitte sa mercuriale. */
  "joined",
  "left",
]);
export type PricingActKind = z.infer<typeof pricingActSchema>;

/** Ce sur quoi un acte porte : une règle, une limite, ou un barème de volume. */
/**
 * Ce sur quoi un acte tarifaire porte.
 *
 * `mercuriale` est arrivée le 2026-09-08, quand la grille d'un client a cessé
 * d'être N règles. Un sujet à part, et non `rule` : relire « pourquoi ce prix »
 * doit rendre UN acte — « posée le 8 septembre, 92 articles » — et non les N que
 * la pose écrivait, dont aucun ne disait à quelle grille il appartenait.
 *
 * `company` (2026-10-05, `sous-comptes.md`, S3) : le **compte tarifaire**
 * d'un client, `subjectId` = son identifiant. Il porte les suivis de
 * mercuriale entre un sous-compte et son principal, des deux côtés.
 */
export const pricingSubjectSchema = z.enum(["rule", "floor", "ladder", "mercuriale", "company"]);
export type PricingSubjectType = z.infer<typeof pricingSubjectSchema>;

export const PRICING_ACT_LABELS: Readonly<Record<PricingActKind, string>> = {
  posed: "Posée",
  paused: "Suspendue",
  resumed: "Reprise",
  archived: "Archivée",
  confirmed: "Confirmée",
  replaced: "Remplacée",
  renamed: "Renommée",
  amended: "Amendée",
  carried: "Reportée",
  started: "Alignement",
  ended: "Fin d'alignement",
  joined: "Sous-compte aligné",
  left: "Sous-compte désaligné",
};

/**
 * **Un acte, tel que le journal le rend.**
 *
 * `summary` est une phrase **figée à l'écriture**, pas un rendu de l'état
 * courant : la règle peut avoir changé, avoir été archivée, ou avoir disparu du
 * vocabulaire de l'écran. Un journal qui rendrait la phrase d'aujourd'hui pour un
 * acte d'hier raconterait l'histoire à l'envers.
 */
export interface PricingJournalEntryView {
  readonly id: string;
  readonly subjectType: PricingSubjectType;
  readonly subjectId: string;
  readonly act: PricingActKind;
  /**
   * L'id de fiche du membre du staff (un `sub` avant le 2026-09-18), ou `system`.
   *
   * L'id de la fiche staff de l'auteur, ou une valeur qui ne désigne personne —
   * un marqueur (`system`, `seed-pim`…) ou un `sub` que la conversion n'a
   * rattaché à aucune fiche. L'écran affiche `actorName` et ne lit ce champ que
   * quand le nom manque.
   */
  readonly actor: string;
  /**
   * « Prénom Nom » de l'auteur, résolu au serveur par l'annuaire. `null` =
   * la valeur ne désigne aucune fiche (marqueur, `sub` jamais lié) :
   * l'écran affiche alors `actor` tel quel.
   */
  readonly actorName: string | null;
  readonly occurredAt: string;
  readonly reason: string | null;
  readonly summary: string;
}

/** Au-delà, une page du journal n'est plus une page mais un export. */
const PRICING_JOURNAL_MAX_PAGE_SIZE = 100;
const PRICING_JOURNAL_DEFAULT_PAGE_SIZE = 20;

/**
 * **La page demandée du journal d'un sujet** — paramètres de requête, donc des
 * chaînes à l'arrivée : le schéma les convertit.
 *
 * Une pagination par NUMÉRO et non par curseur : l'écran pose un paginateur,
 * qui saute à la page 3 et annonce « 45 actes ». Un numéro glisse sur un fil
 * append-only lu par la tête — un acte écrit entre deux pages pousse tout d'un
 * rang. D'où l'**ancre** `asOf` : la page 1 la reçoit, les suivantes la
 * renvoient, et toutes lisent le même instantané.
 *
 * Une taille au-delà de 100 est un **refus**, pas une page ramenée à 100 : un
 * appelant qui croit lire 500 actes et en reçoit 100 conclurait à tort qu'il a
 * tout lu.
 */
export const pricingJournalPageQuerySchema = z.object({
  /** À partir de 1. Une page au-delà du total rend une liste vide, pas un refus. */
  page: z.coerce.number().int().min(1).default(1),
  /**
   * L'`id` de l'acte le plus récent de l'instantané — celui que la page 1 a
   * rendu dans `asOf`. Absent : un instantané neuf, ancré sur l'acte le plus
   * récent du sujet.
   */
  asOf: z.string().min(1).optional(),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(PRICING_JOURNAL_MAX_PAGE_SIZE)
    .default(PRICING_JOURNAL_DEFAULT_PAGE_SIZE),
});
export type PricingJournalPageQuery = z.infer<typeof pricingJournalPageQuerySchema>;

/**
 * **Une page du journal d'un sujet**, du plus récent au plus ancien.
 *
 * `total` compte les actes de l'instantané, pas ceux de la page : c'est lui qui
 * dit au paginateur combien de pages existent. `page` et `pageSize` renvoient
 * ce qui a été lu — valeurs par défaut comprises —, pour que l'écran n'ait pas à
 * les deviner.
 */
export interface PricingJournalPageView {
  readonly entries: readonly PricingJournalEntryView[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  /**
   * L'ancre de l'instantané lu, à renvoyer pour les pages suivantes. `null`
   * quand le sujet n'a encore aucun acte.
   */
  readonly asOf: string | null;
}

/**
 * **L'écart entre l'intention et le tarif d'aujourd'hui.**
 *
 * Une limite est une décision, et une décision date : le beurre prend 30 %, la
 * limite reste où elle était. Ce bloc ne calcule aucune marge — il compare le
 * tarif représentatif d'aujourd'hui à celui du jour où la limite a été posée.
 *
 * `null` sur une limite en **fraction** : « jamais sous 50 % du tarif » suit le
 * tarif par construction, elle ne peut pas dériver. Et `null` aussi quand aucune
 * référence n'a été enregistrée — annoncer « 0 % d'écart » ferait passer une
 * absence de mesure pour une confirmation.
 */
export interface FloorDriftView {
  readonly referenceCanonicalMillicents: number;
  readonly currentCanonicalMillicents: number;
  /** L'écart **signé**, en points de base (`1200` = +12 %). */
  readonly driftBp: number;
  readonly ageDays: number;
  /** L'écart justifie-t-il de rouvrir la décision ? */
  readonly stale: boolean;
}

/**
 * Un plancher tel que l'écran le lit — le **mur**, et la **porte** s'il y en a
 * une.
 *
 * `mode` / `value` sont ceux du mur : c'est la limite qui vaut toujours, donc
 * celle qu'un écran affiche quand il n'en montre qu'une.
 */
export interface PriceFloorView {
  readonly id: string;
  readonly scope: PriceScopePayload;
  readonly mode: PriceMode;
  readonly value: number;
  readonly dynamic: DynamicFloorPayload | null;
  /** L'intention a-t-elle vieilli ? Cf. {@link FloorDriftView}. */
  readonly drift: FloorDriftView | null;
  /**
   * L'id de la fiche staff de l'auteur, ou une valeur qui ne désigne personne —
   * un marqueur (`system`, `seed-pim`…) ou un `sub` que la conversion n'a
   * rattaché à aucune fiche. L'écran affiche `createdByName` et ne lit ce champ
   * que quand le nom manque.
   */
  readonly createdBy: string;
  /**
   * « Prénom Nom » de l'auteur, résolu au serveur par l'annuaire. `null` =
   * la valeur ne désigne aucune fiche (marqueur, `sub` jamais lié) :
   * l'écran affiche alors `createdBy` tel quel.
   */
  readonly createdByName: string | null;
  readonly updatedAt: string;
}

/**
 * **Les limites en vigueur d'une clientèle** — la vue Comptabilité › Limites
 * de prix (`GET /admin/pricing/floors?clientele=`, sous `lfc_price_limits:read`).
 *
 * La clientèle est rendue avec la liste : l'écran sait ce qu'il montre sans se
 * fier à ce qu'il a demandé. Sous `public`, les limites se posent et se datent
 * mais ne bornent encore aucun prix — il n'y a pas de promotion publique.
 */
export interface PriceLimitsView {
  readonly clientele: FloorClientele;
  readonly floors: readonly PriceFloorView[];
}

/**
 * **Quel étage de plancher a mordu**, et sur quelles preuves — figé avec le prix.
 *
 * C'est ce qui rend le plancher dynamique tenable. Faire dépendre un prix de
 * l'historique le rendrait inexplicable dès que l'historique bouge ; la mesure
 * est donc consignée au moment où elle a compté, et ne se relit jamais.
 */
export interface FloorDecisionView {
  readonly tier: "hard" | "dynamic";
  /** Le plancher appliqué, ramené en **millicentimes** sur cet article. */
  readonly floorMillicents: number;
  /** Le ratio de volume mesuré à cet instant. `null` = pas de référence. */
  readonly observedVolumeRatioBp: number | null;
  /** Les deux termes de la condition, tels qu'ils ont été évalués. */
  readonly quantityMet: boolean;
  readonly volumeMet: boolean;
}

/**
 * Un étage qui a produit un effet — l'unité de la trace.
 *
 * `label` est ce que le **client** lit ; `stage` est un mot de la maison
 * (« mercuriale », « geste ») qu'on ne lui montre pas. C'est toute la raison
 * d'être du libellé : sans lui, expliquer un prix reviendrait à exposer le
 * vocabulaire interne du barème.
 */
/**
 * **La règle qui a perdu cet étage**, telle que la trace la nomme.
 *
 * Portée par l'étape **gagnante**, et non par un `supersededBy` sur la perdante.
 * Ce n'est pas symétrique : la trace affiche le perdant DANS la cellule du
 * gagnant, barré — la seule façon de dire « ces deux règles se disputaient le
 * même étage » sans dessiner une seconde chaîne à côté de la première. Porté sur
 * la perdante, il faudrait balayer toutes les règles de la portée pour chaque
 * étape afin de retrouver qui a gagné.
 */
export interface PriceStepRivalView {
  readonly ruleId: string;
  readonly label: string;
}

/**
 * Le libellé d'une étape dans la langue du client : les trois langues figées
 * d'une promotion (L8b), le français sinon — toute trace d'avant.
 */
export function stepLabelIn(
  step: { readonly label: string; readonly labels?: DiscountLabelView | undefined },
  locale: string,
): string {
  return step.labels === undefined ? step.label : discountLabelIn(step.labels, locale);
}

export interface PriceStepView {
  readonly stage: PriceStage;
  readonly ruleId: string;
  /** Le libellé en français — lu par tout lecteur, toute trace l'a. */
  readonly label: string;
  /**
   * **Les trois langues**, écrites SEULEMENT par une promotion depuis L8b
   * (plan des promotions, § 15.8) : celles de l'audience de l'acheteur,
   * figées. ADDITIF — une trace d'avant n'a que `label`, et un lecteur qui
   * affiche dans la langue du client y retombe (`stepLabelIn`).
   */
  readonly labels?: DiscountLabelView | undefined;
  /**
   * **À quelle portée la règle a agi** — catalogue, famille, article.
   *
   * Portée par l'ÉTAPE plutôt que déduite de la règle, parce qu'une étape *est*
   * le fait qu'une règle a agi à cette portée-là. La déduire obligerait le
   * lecteur à retrouver la règle dans trois collections — et à la retrouver par
   * un `ruleId` qui survit volontairement à sa suppression (cf.
   * {@link OrderLinePricingTrace}), donc parfois pas du tout.
   *
   * `null` sur une trace **antérieure au 2026-09-09** : la portée n'y était pas
   * consignée, et lui en inventer une réécrirait l'explication d'une facture
   * déjà payée. Même arbitrage, mot pour mot, que
   * {@link CommitmentDecisionView.retainedQuantity}.
   *
   * ⚠️ **Ce paragraphe a dit « antérieure au 2026-09-03 » jusqu'au 2026-09-09**,
   * et il imputait à une date ce qui était un fil non branché : le schéma de
   * relecture accueillait ce champ depuis le 03, `jsonSteps` ne l'écrivait
   * pas. Il valait donc `null` sur **toutes** les traces, y compris celles
   * écrites le jour même. Une justification qui accuse le calendrier empêche de
   * chercher la cause (R25).
   */
  readonly scope: PriceScopePayload | null;
  /** Le prix **au sortir** de cet étage. */
  readonly resultMillicents: number;
  /**
   * Les règles que celle-ci a **évincées** dans son étage. Vide = aucune.
   *
   * 🔴 **Toujours vide sur une trace persistée, et pour une raison qui a
   * changé le 2026-09-09.**
   *
   * L'ancienne — « l'arbitrage entre deux règles explique un tableau de bord,
   * pas une facture » — était fausse : sur une commande close, l'éviction est
   * l'une des réponses à « pourquoi ma promotion ne s'est pas appliquée ? », et
   * elle y est indistinguable de l'expiration.
   *
   * La vraie raison est une **fuite**. Ce champ porte le LIBELLÉ COMMERCIAL des
   * règles rivales, et `GET /orders/mine`, `GET /orders/:id` et
   * `GET /companies/:id/orders` servent la trace au client **sans
   * rétrécissement** — alors que `POST /orders/quote` a été rétrécie
   * précisément pour cacher « les rivales qu'elle a évincées ». L'écrire
   * enverrait au client le nom des promotions qu'il n'a pas eues.
   *
   * Il sera persisté quand ces trois routes auront leur vue client. Le domaine
   * le calcule déjà, le schéma l'accueille déjà : il ne manque que le mur.
   */
  readonly supersedes: readonly PriceStepRivalView[];
}

/**
 * Le schéma des étages, pour **relire** une trace persistée.
 *
 * Elle a été écrite en JSON par une version du code et se relit par une autre,
 * des mois plus tard : c'est la seule barrière entre les deux. Déclaré ici parce
 * que la forme et sa validation doivent vivre au même endroit — deux fichiers
 * finiraient par décrire deux formes.
 */
export const priceStepsSchema = z.array(
  z.object({
    stage: priceStageSchema,
    ruleId: z.string(),
    label: z.string(),
    // Défailli comme les deux suivants, et pour la même raison : une trace
    // d'avant L8b (2026-10-30) n'a que `label`.
    labels: z.object({ fr: z.string(), en: z.string(), it: z.string() }).optional(),
    resultMillicents: z.number().int(),
    // Les deux champs sont **défaillis**, jamais requis, et c'est la seule
    // chose à ne pas changer ici : `parseTrace` rend `null` pour la trace
    // ENTIÈRE dès qu'une étape ne se lit pas. Un champ requis rendrait donc
    // muettes d'un coup toutes les commandes déjà passées — sans erreur, sans
    // bruit, juste un « pourquoi ce prix ? » sans réponse sur tout l'historique.
    //
    // ⚠️ Déclarés ici le 2026-09-03 et **écrits seulement le 2026-09-09** :
    // pendant six jours le lecteur les accueillait et l'écrivain ne les envoyait
    // pas, si bien que le défaut servait TOUTES les traces, y compris neuves.
    // Un défaut qui couvre un fil non branché ne rougit jamais (R25).
    scope: priceScopeSchema.nullable().default(null),
    supersedes: z.array(z.object({ ruleId: z.string(), label: z.string() })).default([]),
  }),
);

/**
 * L'engagement qui a décidé du palier, **et le cumul mesuré à cet instant**.
 *
 * Figé avec le prix pour la même raison que la décision de plancher : un prix
 * qui dépend de l'historique cesse d'être explicable dès que l'historique bouge.
 * Six mois plus tard, « pourquoi ce palier-là ? » n'aurait aucune réponse — le
 * cumul d'alors n'existerait plus nulle part.
 */
export interface CommitmentDecisionView {
  readonly commitmentId: string;
  readonly promisedQuantity: number;
  /** Le cumul de la période, **cette commande comprise**, au moment du calcul. */
  readonly cumulativeQuantity: number;
  /**
   * **La mesure sur laquelle le palier s'est jugé** : `max(promis, livré)`.
   *
   * Les deux autres nombres ne suffisent pas à relire la facture : une ligne
   * facturée au palier de 10 000 alors que 1 200 ont été livrés n'est explicable
   * que si l'on sait que c'est la PROMESSE qui a ouvert ce palier. Sans ce
   * champ, la trace laisserait croire à une erreur.
   *
   * `null` sur une trace **antérieure** au volume annoncé : le palier s'y jugeait
   * sur le cumul seul, et lui inventer une mesure retenue réécrirait l'histoire
   * d'une facture déjà payée.
   */
  readonly retainedQuantity: number | null;
}

/** Le schéma de l'engagement, pour **relire** une trace persistée. */
export const commitmentDecisionSchema = z.object({
  commitmentId: z.string(),
  promisedQuantity: z.number().int(),
  cumulativeQuantity: z.number().int(),
  /** `null` sur une trace antérieure : le palier s'y jugeait sur le cumul seul. */
  retainedQuantity: z.number().int().nullable().default(null),
});

/** Le schéma de la décision de plancher, pour **relire** une trace persistée. */
export const floorDecisionSchema = z.object({
  tier: z.enum(["hard", "dynamic"]),
  floorMillicents: z.number().int(),
  observedVolumeRatioBp: z.number().int().nullable(),
  quantityMet: z.boolean(),
  volumeMet: z.boolean(),
});

/**
 * **Pourquoi une règle n'a rien produit** — les cinq conditions d'application,
 * dans leur ordre, plus les deux décisions qui viennent après.
 */
export const rejectionCauseSchema = z.enum([
  "expired",
  "suspended",
  "out_of_scope",
  "out_of_audience",
  "below_threshold",
  "superseded",
  "sealed",
]);
export type RejectionCause = z.infer<typeof rejectionCauseSchema>;

/**
 * **Une règle que le moteur a regardée et écartée**, telle que la trace la
 * garde.
 *
 * Le **libellé** est figé avec l'identifiant, et ce n'est pas une commodité
 * d'affichage : une règle se renomme (`RenamePriceRuleCommand`), donc le nom
 * d'aujourd'hui n'est pas forcément celui qui a facturé. Une trace qui ne
 * porterait que des identifiants serait muette six mois plus tard — la panne
 * même que R25 ferme.
 */
export interface RejectedRuleView {
  readonly stage: PriceStage;
  readonly ruleId: string;
  readonly label: string;
  readonly scope: PriceScopePayload;
  readonly cause: RejectionCause;
}

/**
 * **Une décision qui était en vigueur le jour de la commande, et dont la trace
 * ne dit rien.**
 *
 * Les règles que le moteur a regardées puis écartées sont dans
 * {@link OrderLinePricingTrace.rejected} — figées, donc sûres. Celle-ci est
 * l'autre moitié : une décision qui n'a **jamais atteint** le moteur, parce que
 * son audience ou sa portée ne visait pas cette ligne.
 *
 * 🔴 **Elle est RECONSTRUITE, pas figée.** Ce qui la rend honnête tient en une
 * phrase, vérifiée le 2026-09-09 : la fenêtre, l'audience et la portée d'une
 * règle **ne se modifient jamais** — les seules commandes qui existent sont
 * créer, suspendre, reprendre, archiver et renommer, et l'archivage BORNE la
 * fenêtre au lieu de l'effacer. La règle d'aujourd'hui dit donc la vérité sur
 * ce qu'elle visait.
 *
 * Deux réserves, et l'écran doit les porter : un **libellé se renomme**, donc ce
 * nom est celui d'aujourd'hui ; et le **segment** d'un client n'est pas figé sur
 * la commande, donc une règle de segment ne se juge pas — sa cause reste `null`.
 */
export interface UnexplainedRuleView {
  readonly ruleId: string;
  readonly label: string;
  readonly stage: PriceStage;
  readonly scope: PriceScopePayload;
  /**
   * Pourquoi elle n'a rien produit, **quand on sait le dire**.
   *
   * `null` n'est pas « aucune raison » : c'est « on ne sait pas », et c'est le
   * cas d'une règle de segment, ou d'une règle qui visait tout le monde et
   * aurait dû agir. Le second cas mérite qu'on ouvre le dossier.
   */
  readonly cause: "suspended" | "out_of_audience" | null;
}

/**
 * **Ce que la trace figée ne pouvait pas dire**, reconstruit à la date de la
 * commande.
 *
 * `rules` vide **affirme** qu'aucune autre décision n'était en vigueur ce
 * jour-là sur cet article. C'est une réponse, pas une absence de réponse.
 */
export interface LineRuleReconstructionView {
  /** L'instant de la commande — tout ce qui précède y est jugé. ISO. */
  readonly at: string;
  readonly rules: readonly UnexplainedRuleView[];
}

/** Le schéma des règles écartées, pour **relire** une trace persistée. */
export const rejectedRulesSchema = z.array(
  z.object({
    stage: priceStageSchema,
    ruleId: z.string(),
    label: z.string(),
    scope: priceScopeSchema,
    cause: rejectionCauseSchema,
  }),
);

/**
 * **Le geste commercial ponctuel figé sur une ligne** (`plan-geste-commercial.md`,
 * § 2.1) — `value` : les points de base d'un `percent`, les millicentimes d'un
 * `unit_price`, absent d'un `offered`. `chainUnitMillicents` est le prix de la
 * chaîne AVANT le geste : la facture le compare à la promotion.
 */
export const orderLineGestureSchema = z.object({
  mode: z.enum(["offered", "percent", "unit_price"]),
  value: z.number().int().min(0).optional(),
  chainUnitMillicents: z.number().int().min(0),
  reasonCode: z.string().min(1),
});
export type OrderLineGestureView = z.infer<typeof orderLineGestureSchema>;

/**
 * **La trace figée sur une ligne de commande.**
 *
 * Elle répond à « pourquoi ce prix ? » six mois plus tard, quand les règles qui
 * l'ont produit peuvent avoir été retirées. C'est un **fait clos**, comme le
 * prix lui-même : on ne la recalcule jamais, on la relit.
 *
 * `ruleId` y survit à la suppression de la règle — volontairement. Le lien est
 * une piste pour le service client, pas une clé étrangère : une règle effacée ne
 * doit pas emporter l'explication d'une facture déjà payée.
 */
export interface OrderLinePricingTrace {
  /** Le prix canonique d'entrée, avant tout étage. */
  readonly basePriceMillicents: number;
  /** Les étages qui ont produit un effet, dans l'ordre. Vide = aucun. */
  readonly steps: readonly PriceStepView[];
  /** Le plancher a-t-il **relevé** le prix ? */
  readonly floored: boolean;
  /**
   * La chaîne est-elle **passée sous zéro**, et le prix ramené à zéro ?
   *
   * Consigné pour la même raison que {@link floored} : c'est un prix qu'aucune
   * règle n'a produit tel quel. Une baisse en euros plus grande que le prix de
   * l'article — « −5 € » sur une baguette à 2 € — est la façon la plus banale
   * d'y arriver, et elle ne se refuse pas à la saisie puisque le canonique
   * varie d'un article à l'autre.
   *
   * 🔴 **Il manquait ici jusqu'au 2026-09-09, et son absence tuait la
   * commande.** `resolvePrice` le calculait depuis toujours ; la trace figée ne
   * le portait pas, si bien que la ligne voyait un dernier étage à −300 000 et
   * un prix facturé à 0 sans rien pour expliquer l'écart — elle refusait
   * d'exister. Un 500 sur le chemin qui encaisse.
   *
   * `null` = commande **antérieure au 2026-09-09** : on ne sait pas. Ce n'est
   * pas `false` — la distinction porte, parce qu'une ligne clampée ET relevée
   * par un plancher pouvait s'écrire avant cette date sans que rien ne le
   * consigne.
   */
  readonly clampedToZero: boolean | null;
  /**
   * Quel étage de plancher s'appliquait, et sur quelles preuves. `null` quand
   * aucune limite n'était posée — ou sur une commande antérieure au plancher à
   * deux étages.
   */
  readonly floorDecision: FloorDecisionView | null;
  /**
   * L'engagement de volume qui a décidé du palier, et le cumul mesuré alors.
   * `null` = aucun engagement ne couvrait cette ligne, le palier s'est joué sur
   * la quantité de la commande.
   */
  readonly commitment: CommitmentDecisionView | null;
  /**
   * **Ce que le moteur a regardé et n'a pas appliqué**, avec la raison.
   *
   * 🔴 **Trois états, et il faut les trois.** `null` = ligne écrite avant le
   * 2026-09-09 : on ne consignait pas, donc on ne sait pas. `[]` **affirme** que
   * le moteur n'a écarté personne. Une valeur dit qui, et pourquoi. Réduire le
   * premier au second transformerait une ignorance en affirmation sur les seules
   * commandes qu'on ne peut plus vérifier — c'est la raison pour laquelle ces
   * faits ne pouvaient pas voyager dans {@link OrderLinePricingTrace.steps},
   * dont le défaut de relecture est `[]`.
   *
   * ⚠️ **Ne part pas au client** : il porte le libellé commercial des
   * promotions qu'il n'a PAS eues. `toCustomerOrder` est écrite champ par champ
   * précisément pour que ce genre d'oubli soit une décision (R27).
   */
  readonly rejected: readonly RejectedRuleView[] | null;
  /**
   * Le geste commercial ponctuel qui a réduit ce prix, après la chaîne et
   * avant la limite ; absent ou `null` : aucun.
   */
  readonly gesture?: OrderLineGestureView | null;
}

/**
 * **Ce qu'un commercial peut encore lâcher** sans franchir la limite.
 *
 * La différence entre le prix final hors geste et le plancher qui s'applique —
 * autrement dit la marge de négociation, celle qu'on peut accorder au téléphone
 * sans demander à personne.
 *
 * `null` quand **aucune limite** n'est posée : il n'y a alors pas de marge
 * définie, et afficher un nombre supposerait un plancher que personne n'a
 * décidé. Un article déjà relevé au plancher rend `0` — ce qui est une
 * information, pas une absence.
 */
export interface NegotiationRoom {
  /** Le plancher qui s'applique, ramené en **millicentimes** sur CET article. */
  readonly floorMillicents: number;
  /** Ce qu'on peut encore accorder, en **millicentimes**. Jamais négatif. */
  readonly maxDiscountMillicents: number;
  /** La même chose en points de base du prix final (`500` = 5 %). */
  readonly maxDiscountBp: number;
}

/**
 * Un article, avec tout ce qui décide de son prix — la ligne de l'écran.
 *
 * `supersededRuleIds` mérite son existence : une règle de famille et une règle
 * de produit **du même étage** ne se composent pas, la plus spécifique
 * **remplace** l'autre. Sans ce champ, l'écran afficherait deux altérations
 * l'une après l'autre et laisserait croire qu'elles s'enchaînent, alors que la
 * première n'a produit aucun effet sur cette ligne-là.
 */
export interface PricingItemView {
  readonly sku: string;
  readonly name: string;
  /** L'entrée du pipeline : le prix B2B s'il est posé, celui du PIM sinon. */
  readonly canonicalMillicents: number;
  /** Le plancher posé **sur cet article**, ou `null`. */
  readonly ownFloor: PriceFloorView | null;
  /**
   * Le barème de volume qui vise cet article, et ce qu'il donne palier par
   * palier. `null` quand aucun ne le vise.
   */
  readonly volumeTiers: readonly VolumeTierPriceView[] | null;
  /** Celui qui s'applique réellement — le sien, ou celui dont il hérite. */
  readonly effectiveFloor: PriceFloorView | null;
  /** Les règles qui visent cet article nommément. */
  readonly rules: readonly PriceRuleView[];
  /** Les règles de famille qu'une règle d'article évince, étage par étage. */
  readonly supersededRuleIds: readonly string[];
  /**
   * La **mercuriale** qui scelle la chaîne pour cet article, ou `null`.
   *
   * Voisin de `supersededRuleIds` et pourtant distinct : une règle évincée a
   * perdu **son étage** contre plus spécifique ; une règle scellée avait gagné
   * le sien, et c'est le tarif négocié du client qui l'écarte. Deux raisons de
   * ne pas s'appliquer, deux phrases différentes à l'écran.
   */
  readonly sealedByRuleId: string | null;
  /** Les règles qui auraient agi si la mercuriale n'avait pas scellé. */
  readonly sealedRuleIds: readonly string[];
  readonly steps: readonly PriceStepView[];
  /** Le plancher a-t-il **relevé** le prix ? */
  readonly floored: boolean;
  /**
   * La chaîne est-elle passée **sous zéro**, et le prix ramené à zéro ?
   *
   * Le cas se produit quand une baisse en euros dépasse le prix de l'article —
   * « −5 € sur le catalogue » sur un croissant à 2 €. Il ne se refuse pas à la
   * saisie (le canonique varie d'un article à l'autre), donc l'écran est le
   * SEUL endroit où on peut s'en apercevoir avant qu'un client ne commande.
   */
  readonly clampedToZero: boolean;
  readonly finalMillicents: number;
  /**
   * Ce que l'altération coûte en volume. `null` quand le prix n'a pas bougé —
   * il n'y a alors rien à compenser, et afficher « ×1,00 » ferait du bruit sur
   * quatre-vingt-dix lignes.
   */
  readonly elasticity: ItemElasticityView | null;
  /**
   * La remise commerciale maximale accordable — cf. {@link NegotiationRoom}.
   * `null` si aucune limite n'est posée sur cet article.
   */
  readonly negotiationRoom: NegotiationRoom | null;
}

// ---------------------------------------------------------------------------
// Le barème de volume — une échelle, pas N règles
// ---------------------------------------------------------------------------

/**
 * **Un palier** : à partir de cette quantité, cette remise.
 *
 * Le schéma sert aussi à **relire** les paliers persistés en JSON : ils ont été
 * écrits par une version du code et se relisent par une autre, des mois plus
 * tard. Déclaré ici parce que la forme et sa validation doivent vivre au même
 * endroit — deux fichiers finiraient par décrire deux formes.
 */
export const volumeTierSchema = z.object({
  /** Quantité minimale **sur la commande**. Strictement positive. */
  minQuantity: z.number().int().positive(),
  /**
   * La remise : points de base si `percent`, **millicentimes** si `amount`.
   * Positive. Un palier remise un prix unitaire — cf. `priceEffectSchema.value`.
   */
  value: z.number().int().positive(),
});
export type VolumeTierPayload = z.infer<typeof volumeTierSchema>;

export const volumeTiersSchema = z.array(volumeTierSchema);

/**
 * **Poser un barème de volume.**
 *
 * Une seule unité pour toute l'échelle : « 50+ à −5 %, 100+ à −0,20 € » ne se
 * compare pas sans connaître l'article, donc ne permet pas de vérifier que le
 * barème progresse. Un champ unique rend le mélange impossible, pas interdit.
 *
 * Le serveur refuse en plus ce qu'aucun palier isolé ne peut voir : une échelle
 * qui régresse (commander plus rapporterait moins), deux paliers à la même
 * quantité, une échelle vide.
 */
export const setVolumeLadderPayloadSchema = z.object({
  scope: priceScopeSchema,
  audience: priceAudienceSchema,
  unit: priceModeSchema,
  tiers: volumeTiersSchema.min(1),
  label: z.string().min(1).max(120),
  /** Borne basse **incluse**. */
  validFrom: z.string().datetime(),
  /** Borne haute **exclue**. `null` = ouverte. */
  validTo: z.string().datetime().nullable(),
});
export type SetVolumeLadderPayload = z.infer<typeof setVolumeLadderPayloadSchema>;

/**
 * Le barème, tel que l'écran le lit.
 *
 * `tiers` est **trié par quantité croissante** — le serveur le garantit, donc
 * l'écran peut l'afficher tel quel et marquer le palier atteint sans retrier.
 */
export interface VolumeLadderView {
  readonly id: string;
  readonly scope: PriceScopePayload;
  readonly audience: PriceAudiencePayload;
  readonly unit: PriceMode;
  readonly tiers: readonly VolumeTierPayload[];
  readonly label: string;
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly createdBy: string;
  readonly status: RuleStatus;
}

/**
 * **Ce que le barème donne, palier par palier**, sur UN article.
 *
 * C'est la grille que le commercial lit au téléphone — « à combien je lui fais
 * les 100 ? » — et elle ne peut se calculer qu'ici : il faut le prix canonique
 * de l'article, et l'arithmétique qui facture.
 */
export interface VolumeTierPriceView {
  readonly minQuantity: number;
  /** Le prix unitaire à ce palier, tous étages passés. */
  readonly unitPriceMillicents: number;
  /** L'écart au tarif d'entrée, en points de base d'une baisse (`1000` = −10 %). */
  readonly discountBp: number;
}

/**
 * **Ce qui se passe quand deux décisions se recouvrent dans le temps.**
 *
 * Une promotion du 1er au 20, un geste du 15 au 30 : du 15 au 20, les deux
 * jouent. Personne ne l'a décidé — chacune a été posée pour de bonnes raisons, à
 * des semaines d'intervalle — et le client, lui, paie le cumul.
 *
 * Le calcul vient du **serveur**, avec l'arithmétique qui facture : un cumul
 * recalculé dans le navigateur finirait par annoncer un chiffre que la caisse ne
 * pratique pas.
 */
export const overlapKindSchema = z.enum(["compose", "supersede"]);
export type OverlapKind = z.infer<typeof overlapKindSchema>;

export interface PriceOverlapView {
  /** Borne basse **incluse**. */
  readonly from: string;
  /** Borne haute **exclue**. `null` = le recouvrement ne se referme jamais. */
  readonly to: string | null;
  /** Toutes les règles en vigueur sur la tranche, gagnantes comprises. */
  readonly ruleIds: readonly string[];
  /**
   * Celles qu'une **plus spécifique évince** dans leur propre étage.
   *
   * Le cas dominant sur une lignée : une promotion famille recouvre en
   * permanence une promotion catalogue, et la famille gagne. Le tableau montrait
   * déjà la barrée ; il ne disait pas à partir de quand.
   */
  readonly evictedRuleIds: readonly string[];
  /**
   * `compose` — plusieurs étages survivent : elles se composent, et le client
   * paie le produit. `supersede` — une seule survit, les autres sont évincées
   * dans leur étage. Les confondre ferait crier au cumul là où il n'y a qu'une
   * relève.
   */
  readonly kind: OverlapKind;
  /**
   * L'effet cumulé des **gagnantes**, en points de base d'une baisse
   * (`2800` = −28 %).
   *
   * Composé et non additionné : −20 % puis −10 % font −28 %, parce que la
   * seconde s'applique au prix sortant de la première. Les évincées n'y entrent
   * pas — elles ne produisent rien, et les compter afficherait un cumul que la
   * caisse ne facture pas.
   *
   * `null` dès qu'une gagnante n'est pas une altération en pourcentage : un
   * montant ne se cumule pas en fraction sans connaître l'article.
   *
   * Quand un **barème** entre dans la tranche, c'est le cumul à son **premier
   * palier** — le plus faible. Cf. {@link composedTopBp}.
   */
  readonly composedBp: number | null;
  /**
   * Le même cumul, au palier le plus **haut** du barème en jeu.
   *
   * Égal à {@link composedBp} tant qu'aucun barème ne compose : un cumul de
   * règles ne dépend pas de la quantité. Dès qu'un barème compose, il en dépend —
   * et l'écran annonce une fourchette, parce qu'un chiffre unique serait faux
   * pour toutes les quantités sauf une.
   */
  readonly composedTopBp: number | null;
}

/**
 * Un **barème posé sur la frise** — juste de quoi tracer une barre datée.
 *
 * Volontairement plus maigre que {@link VolumeLadderView} : la frise ne montre
 * pas les paliers, elle montre une période. Les prix palier par palier vivent
 * dans la colonne du prix, où ils sont **résolus** article par article — donc
 * exacts, ce qu'une frise ne peut pas être.
 */
export interface PricingLadderBandView {
  readonly id: string;
  readonly label: string;
  readonly validFrom: string;
  readonly validTo: string | null;
  /** Pour dire « 3 paliers » sans les transporter tous. */
  readonly tierCount: number;
}

/**
 * Une famille et ses articles — la bande horizontale de l'écran.
 *
 * `id` et `name` sont ceux de {@link family} : gardés parce que servis, et
 * `id` est l'identifiant PIM de la famille — celui que vise une portée
 * `category` depuis le 2026-09-26, et non plus un code de rayon.
 */
export interface PricingCategoryView {
  readonly id: string;
  readonly name: string;
  /** La famille du référentiel, avec sa position — l'ordre des bandes. */
  readonly family: CatalogFamilyView;
  /** `null` = famille sans régime de TVA : ses articles ne sont pas vendables. */
  readonly vatRatePercent: number | null;
  readonly floor: PriceFloorView | null;
  readonly rules: readonly PriceRuleView[];
  /**
   * Les tranches où plusieurs règles de la **lignée** — catalogue puis famille —
   * couvrent le même instant.
   *
   * Portées par la famille et non par le catalogue, parce que le recouvrement
   * intéressant est **entre niveaux** : deux règles de même étage et même portée
   * ne peuvent pas se recouvrir (la contrainte d'exclusion l'interdit), donc une
   * frise du seul catalogue n'avait presque rien à montrer.
   */
  readonly overlaps: readonly PriceOverlapView[];
  /**
   * Les **barèmes** de la lignée — catalogue puis famille —, posés sur le même
   * axe que les règles. Sans eux, la frise se lirait « rien d'autre ne joue »
   * alors qu'un barème compose avec toute promotion en cours.
   */
  readonly ladders: readonly PricingLadderBandView[];
  readonly items: readonly PricingItemView[];
}

/**
 * Le tableau complet.
 *
 * `simulation` n'est pas décoratif : le prix montré est celui d'**un** article
 * commandé par **quelqu'un sans tarif négocié**, aujourd'hui. Les mercuriales et
 * les paliers de volume existent et ne se voient pas ici. Le taire ferait passer
 * cette colonne pour « le prix », alors qu'elle est le prix de vitrine.
 */
export interface PricingBoardView {
  readonly categories: readonly PricingCategoryView[];
  readonly globalFloor: PriceFloorView | null;
  /** Les règles de portée globale — elles s'appliquent à toutes les familles. */
  readonly globalRules: readonly PriceRuleView[];
  /**
   * **Depuis quand le tarif canonique est historisé**, en ISO — `null` si aucune
   * trace n'existe encore.
   *
   * Une lecture datée AVANT cet instant applique les décisions de ce jour-là aux
   * tarifs d'aujourd'hui : l'histoire commence quand on l'écrit, et avant elle
   * il n'y a rien. L'écran doit pouvoir le dire plutôt que de rendre un tableau
   * qui aurait l'air complet — c'est précisément le mensonge que cet historique
   * existe pour supprimer.
   */
  readonly canonicalHistoryStartsAt: string | null;
  /**
   * **Combien d'articles vendables n'ont pas de famille connue** — lu à la
   * volée, à chaque lecture.
   *
   * Leur famille du référentiel n'a pas de rayon côté commerce : ils restent
   * vendables et tarifés (décisions d'article et de catalogue seulement), mais
   * aucune famille du tableau ne les porte. Le compte les rend visibles plutôt
   * que de les ranger dans un rayon deviné (panne du 2026-09-26).
   */
  readonly unknownFamilyCount: number;
  readonly simulation: {
    readonly quantity: number;
    readonly at: string;
    readonly audience: "all";
  };
}

// ---------------------------------------------------------------------------
// Élasticité — ce qu'une altération coûte en volume
// ---------------------------------------------------------------------------

/** Une fenêtre d'observation. Borne basse incluse, borne haute exclue. */
export interface VolumeWindowView {
  readonly from: string;
  readonly to: string;
  readonly days: number;
}

/**
 * Une comparaison **volume réalisé contre objectif**, sur deux fenêtres de même
 * durée.
 *
 * `conclusive` n'est pas décoratif : quelques jours après la pose d'une règle,
 * l'écart n'a aucun sens, et l'afficher comme un résultat ferait juger une
 * décision sur du bruit. L'écran doit alors dire « trop tôt » plutôt qu'un
 * pourcentage.
 */
export interface ElasticityComparison {
  readonly baseline: VolumeWindowView;
  readonly baselineVolume: number;
  readonly observed: VolumeWindowView;
  readonly observedVolume: number;
  /** Le volume à atteindre pour tenir le chiffre. `null` = pas de référence. */
  readonly targetVolume: number | null;
  /** Où en est le réalisé vis-à-vis de l'objectif, en bp. `null` = pas d'objectif. */
  readonly attainmentBp: number | null;
  /** La fenêtre observée est-elle assez longue pour conclure ? */
  readonly conclusive: boolean;
}

/**
 * **Ce que l'altération d'un article coûte en volume.**
 *
 * Attachée à l'ARTICLE et non à la règle, parce que c'est là que le prix et le
 * volume existent tous les deux sans ambiguïté : une règle de famille exprimée
 * en euros n'implique pas le même ratio sur un croissant et sur une pièce
 * montée. Une règle en pourcentage, elle, porte son ratio intrinsèquement —
 * l'écran l'affiche alors sur le nœud de la règle aussi.
 */
export interface ItemElasticityView {
  readonly fromMillicents: number;
  readonly toMillicents: number;
  /** Le volume qu'il faut vendre pour le même chiffre, en bp (`12500` = ×1,25). */
  readonly isoRevenueRatioBp: number | null;
  /**
   * Avant / après le **changement de prix** — la seule comparaison qui juge la
   * règle. `null` quand rien n'a changé, ou quand la date du changement est
   * inconnue.
   */
  readonly sinceChange: ElasticityComparison | null;
  /** Fenêtre glissante — où on en est aujourd'hui, indépendamment de la règle. */
  readonly rolling: ElasticityComparison;
}

/**
 * **Un article vu de deux instants**, et ce qui a bougé entre les deux.
 *
 * Le prix vient de la résolution — la fonction qui facture — appelée à chacune
 * des deux dates. Le volume vient des commandes réelles sur la fenêtre qui les
 * sépare, comparé à la fenêtre **miroir** juste avant, de même durée : comparer
 * trente jours à quatre-vingt-dix ferait passer une saison pour un effet.
 */
export interface PricingComparisonItemView {
  readonly sku: string;
  readonly name: string;
  readonly categoryId: string;
  readonly categoryName: string;
  /** Le prix résolu au premier marqueur, puis au second. HT, en **millicentimes**. */
  readonly fromMillicents: number;
  readonly toMillicents: number;
  /**
   * Les **paliers de volume** à chaque marqueur, ou `null` s'il n'y a pas de
   * barème ce jour-là.
   *
   * Des deux côtés, parce qu'un barème naît, change et s'arrête comme le reste :
   * ne montrer que ceux d'aujourd'hui ferait lire une baisse de prix unitaire
   * sans voir que le barème qui l'accompagnait a disparu.
   *
   * Ils ne coûtent aucune lecture de plus : la comparaison lit déjà les deux
   * catalogues, et les paliers y sont — chacun étant une résolution complète à la
   * quantité de son palier.
   */
  readonly fromTiers: readonly VolumeTierPriceView[] | null;
  readonly toTiers: readonly VolumeTierPriceView[] | null;
  /** L'écart de prix en points de base (`-1500` = −15 %). `null` si le premier vaut zéro. */
  readonly priceVariationBp: number | null;
  /** Les pièces vendues sur la fenêtre, puis sur la fenêtre miroir d'avant. */
  readonly volume: number;
  readonly previousVolume: number;
  /** `null` quand la fenêtre miroir n'a rien vendu : ce n'est pas une variation. */
  readonly volumeVariationBp: number | null;
}

/**
 * **Deux marqueurs, et tout ce qui les sépare.**
 *
 * Ce que cette vue dit : quelles décisions étaient en vigueur à chaque instant,
 * et ce que le catalogue valait sous elles. Ce qu'elle **ne dit pas** : le prix
 * facturé ce jour-là. Le tarif canonique vient du PIM au présent — il n'est pas
 * historisé — donc une lecture passée applique les décisions d'hier aux tarifs
 * d'aujourd'hui. La vérité de ce qui a été facturé vit sur les lignes de
 * commande, figée à la passation.
 */
export interface PricingComparisonView {
  /** Les deux marqueurs, bornes de la fenêtre observée. */
  readonly from: string;
  readonly to: string;
  /** La fenêtre miroir, celle d'avant — même durée. */
  readonly previousFrom: string;
  readonly days: number;
  /** Combien d'articles ont changé de prix entre les deux instants. */
  readonly changedCount: number;
  readonly items: readonly PricingComparisonItemView[];
}

/**
 * **L'engagement de volume** — un client promet un volume sur une période, et
 * le barème se juge alors sur le **cumul** de la période au lieu de la quantité
 * de chaque commande.
 *
 * C'est la forme retenue le 2026-08-18, contre le prix fixe daté, et le motif
 * est entièrement dans les **conditions de sortie**. Au volume promis, les deux
 * formes donnent le même prix ; elles divergent quand la promesse n'est pas
 * tenue. Un prix fixe n'a alors aucune réponse arithmétique : il faut une
 * clause, et un rattrapage facturé rétroactivement — donc réécrire l'explication
 * de factures déjà payées, ce que la trace figée interdit précisément. Le cumul,
 * lui, laisse le client au palier qu'il a **réellement atteint** : chaque
 * facture reste juste au moment où elle est émise, et rien n'est jamais révisé.
 *
 * Ce que l'engagement **n'est pas** : une réservation. Rien n'est bloqué, rien
 * n'est dû. Il déclare une période et un volume visé ; le prix, lui, ne dépend
 * que de ce qui a été commandé.
 */
export const createVolumeCommitmentPayloadSchema = z.object({
  companyId: z.string().min(1),
  scope: priceScopeSchema,
  /**
   * Le volume visé sur la période. **Il fait le prix**, il ne sert pas qu'à
   * l'écran : le palier se juge sur `max(promis, livré)`, donc la promesse
   * l'ouvre dès la première commande (décidé le 2026-08-18, corrigé le
   * 2026-08-19). La phrase « sert à l'écran, jamais au calcul » a survécu ici
   * jusqu'au 2026-09-09.
   */
  promisedQuantity: z.number().int().positive(),
  /** Borne basse **incluse**. */
  validFrom: z.string().datetime(),
  /**
   * Borne haute **exclue**, et **obligatoire** : un engagement sans terme est
   * une mercuriale, qui a son propre étage. C'est la période qui donne un sens
   * au cumul — sans elle, il n'y a rien à cumuler sur quoi que ce soit.
   */
  validTo: z.string().datetime(),
});
export type CreateVolumeCommitmentPayload = z.infer<typeof createVolumeCommitmentPayloadSchema>;

/** Un engagement, tel que l'écran le lit. */
export interface VolumeCommitmentView {
  readonly id: string;
  readonly companyId: string;
  readonly scope: PriceScopePayload;
  readonly promisedQuantity: number;
  readonly validFrom: string;
  readonly validTo: string;
  /**
   * L'id de la fiche staff de l'auteur, ou une valeur qui ne désigne personne —
   * un marqueur (`system`, `seed-pim`…) ou un `sub` que la conversion n'a
   * rattaché à aucune fiche. L'écran affiche `createdByName` et ne lit ce champ
   * que quand le nom manque.
   */
  readonly createdBy: string;
  /**
   * « Prénom Nom » de l'auteur, résolu au serveur par l'annuaire. `null` =
   * la valeur ne désigne aucune fiche (marqueur, `sub` jamais lié) :
   * l'écran affiche alors `createdBy` tel quel.
   */
  readonly createdByName: string | null;
  readonly createdAt: string;
  readonly archivedAt: string | null;
  /**
   * L'id de la fiche staff de l'auteur, ou une valeur qui ne désigne personne —
   * un marqueur (`system`, `seed-pim`…) ou un `sub` que la conversion n'a
   * rattaché à aucune fiche. L'écran affiche `archivedByName` et ne lit ce
   * champ que quand le nom manque.
   */
  readonly archivedBy: string | null;
  /**
   * « Prénom Nom » de l'auteur, résolu au serveur par l'annuaire. `null` =
   * la valeur ne désigne aucune fiche (marqueur, `sub` jamais lié) :
   * l'écran affiche alors `archivedBy` tel quel.
   */
  readonly archivedByName: string | null;
  readonly archiveReason: string | null;
  /**
   * Le volume **déjà commandé** sur la période, à l'instant de la lecture.
   *
   * Mesuré, jamais promis — l'écart avec `promisedQuantity` est toute
   * l'information que le suivi apporte. Ce n'est pas lui seul qui décide du
   * palier : c'est `max(promis, livré)`.
   *
   * 🔴 `null` = **il n'y a rien à mesurer à cette portée**. Une famille ou le
   * catalogue entier ne sont pas des SKU, et la seule mesure disponible compte
   * par SKU. Ce champ valait `0` jusqu'au 2026-09-09, sous un JSDoc qui disait
   * « mesuré » : une ignorance présentée comme une mesure, et le suivi d'un
   * engagement de famille affichait « 0 atteint » avec l'aplomb d'un chiffre
   * relevé (R16). `0` veut désormais dire zéro.
   */
  readonly orderedQuantity: number | null;
}

/**
 * **La projection de prix** — ce que coûterait l'article à des niveaux de cumul
 * qui n'existent pas encore.
 *
 * C'est ce qui rend le devis temporel possible sans rien inventer : plutôt que
 * de rejouer côté écran la règle « le plus haut palier atteint gagne », on
 * demande au serveur de RÉSOUDRE à chaque niveau de cumul. Chaque point rendu
 * est donc un prix produit par la fonction qui facture.
 *
 * ⚠️ **« exactement comme si le client y était » a été retiré le 2026-09-09**,
 * et l'écart est nommé plutôt que tu : la charge ne dit pas quelle COMMANDE
 * amène à chaque niveau, alors que la porte d'un plancher dynamique se juge sur
 * la commande. Faute de la connaître, le serveur ne l'ouvre pas — un point peut
 * donc être relevé par le mur dur là où la commande réelle l'aurait fait
 * tomber. L'écart penche du côté de la maison ; il ne penche pas du côté de la
 * vérité (R15).
 *
 * `cumulativeQuantities` sont des niveaux de **cumul**, pas des quantités de
 * commande : c'est la mesure sur laquelle l'étage volume se juge sous
 * engagement.
 */
export const priceProjectionPayloadSchema = z.object({
  /** `null` = client de passage : seules les règles ouvertes à tous jouent. */
  companyId: z.string().nullable(),
  sku: z.string().min(1),
  /**
   * Bornée à vingt-quatre : chaque niveau est une résolution complète, et une
   * projection sur trois scénarios de douze échéances en fait déjà trente-six.
   * La borne dit non plutôt que de rendre une réponse tronquée sans le dire.
   */
  cumulativeQuantities: z.array(z.number().int().positive()).min(1).max(24),
});
export type PriceProjectionPayload = z.infer<typeof priceProjectionPayloadSchema>;

/** Un niveau de cumul, et le prix qu'il donne. */
export interface PriceProjectionPointView {
  readonly cumulativeQuantity: number;
  /** Le tarif d'entrée, avant tout étage. */
  readonly canonicalMillicents: number;
  /** Le prix unitaire **résolu** à ce niveau de cumul. */
  readonly unitPriceMillicents: number;
  readonly steps: readonly PriceStepView[];
  readonly floored: boolean;
}

export interface PriceProjectionView {
  readonly productName: string;
  readonly points: readonly PriceProjectionPointView[];
}

/**
 * **Un gabarit tarifaire** — la grille qu'un commercial prépare une fois et
 * repose chez plusieurs clients.
 *
 * Une seule forme dans la base : une **liste de paliers**, chacun portant un
 * prix en euros. Le « prix fixe » n'en est pas une seconde : c'est le gabarit à
 * **un seul palier, à partir de 1**. Les deux façons de saisir — « 0,80 € quoi
 * qu'il arrive » et « 0,85 € puis 0,80 € à partir de 5 000 » — ne changent que
 * la manière d'arriver au prix, jamais ce qui est stocké ni ce qui est appliqué.
 *
 * C'est aussi pour cela qu'un gabarit n'introduit **aucune primitive de calcul**.
 * Posé chez un client, il devient N règles de l'étage mercuriale, à des seuils
 * différents — une forme que le moteur sait déjà résoudre, et dont la contrainte
 * d'exclusion en base garantit déjà l'unicité (elle porte sur `min_quantity`).
 */
export const priceTemplateKindSchema = z.enum(["mercuriale", "devis"]);
export type PriceTemplateKind = z.infer<typeof priceTemplateKindSchema>;

/** Un palier du gabarit : à partir de cette quantité, ce prix. */
export const templateTierSchema = z.object({
  /** Quantité minimale. `1` = le prix d'entrée, donc le cas « prix fixe ». */
  minQuantity: z.number().int().positive(),
  /** Le prix posé, HT en **millicentimes**. Zéro passe — un article offert est réel. */
  unitPriceMillicents: z.number().int().nonnegative(),
});
export type TemplateTierPayload = z.infer<typeof templateTierSchema>;

export const templateLineSchema = z.object({
  sku: z.string().min(1),
  /**
   * Les paliers, du plus bas seuil au plus haut. Un seul = un prix fixe.
   *
   * Bornés à douze : au-delà, ce n'est plus une grille qu'on lit au téléphone.
   */
  tiers: z.array(templateTierSchema).min(1).max(12),
  /**
   * **Le volume prévu sur la saison**, s'il a été posé.
   *
   * Il ne change AUCUN prix : un gabarit posé chez un client produit les mêmes
   * règles avec ou sans lui. C'est l'hypothèse de la négociation — « ma saison,
   * c'est 10 000 baguettes » — et elle mérite d'être gardée avec la grille,
   * sinon toute simulation est à ressaisir au prochain chargement.
   *
   * `null` par défaut, et pas zéro : un article sans volume prévu n'est pas au
   * plan, il n'y est pas pour une quantité nulle. Le défaut rend aussi les
   * gabarits écrits AVANT ce champ relisibles sans migration — les lignes sont
   * en JSON, c'est le schéma qui fait foi.
   */
  plannedVolume: z.number().int().positive().nullable().default(null),
});
export type TemplateLinePayload = z.infer<typeof templateLineSchema>;

export const savePriceTemplatePayloadSchema = z.object({
  kind: priceTemplateKindSchema,
  label: z.string().min(1).max(120),
  /** Bornées à trois cents : le catalogue B2B en compte moins d'une centaine. */
  lines: z.array(templateLineSchema).min(1).max(300),
});
export type SavePriceTemplatePayload = z.infer<typeof savePriceTemplatePayloadSchema>;

/** Une ligne du gabarit, telle que l'écran la lit — avec de quoi la comparer. */
export interface PriceTemplateLineView {
  readonly sku: string;
  readonly productName: string;
  /**
   * Le **tarif catalogue B2B** d'aujourd'hui, pour cet article.
   *
   * La colonne de comparaison, et la seule qui donne un sens aux autres : « 0,80 € »
   * ne se juge pas, « 0,80 € contre 1,00 € au catalogue » se juge. Elle est lue
   * au moment de l'affichage et **jamais figée** dans le gabarit — un tarif
   * catalogue recopié vieillirait en silence, et l'écart affiché serait faux
   * sans que rien ne le signale.
   *
   * `null` quand le catalogue ne connaît plus ce SKU : le gabarit garde la
   * ligne, l'écran dit qu'elle ne vise plus rien.
   */
  readonly catalogPriceMillicents: number | null;
  readonly tiers: readonly TemplateTierPayload[];
  /** Le volume prévu gardé avec la grille. `null` = article hors du plan. */
  readonly plannedVolume: number | null;
}

export interface PriceTemplateView {
  readonly id: string;
  readonly kind: PriceTemplateKind;
  readonly label: string;
  readonly lines: readonly PriceTemplateLineView[];
  /**
   * L'id de la fiche staff de l'auteur, ou une valeur qui ne désigne personne —
   * un marqueur (`system`, `seed-pim`…) ou un `sub` que la conversion n'a
   * rattaché à aucune fiche. L'écran affiche `createdByName` et ne lit ce champ
   * que quand le nom manque.
   */
  readonly createdBy: string;
  /**
   * « Prénom Nom » de l'auteur, résolu au serveur par l'annuaire. `null` =
   * la valeur ne désigne aucune fiche (marqueur, `sub` jamais lié) :
   * l'écran affiche alors `createdBy` tel quel.
   */
  readonly createdByName: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt: string | null;
}

/**
 * **Poser un gabarit chez un client** : la fenêtre, et rien d'autre.
 *
 * Le contenu ne se re-choisit pas ici — c'est le gabarit qui le porte. Laisser
 * amender au moment de poser aurait fait deux sources pour un même prix, et la
 * question « qu'est-ce qu'on lui a mis, au juste ? » n'aurait plus de réponse
 * unique.
 */
export const applyPriceTemplatePayloadSchema = z.object({
  companyId: z.string().min(1),
  validFrom: z.string().datetime(),
  /** `null` = sans terme. Une mercuriale ouverte est un cas courant. */
  validTo: z.string().datetime().nullable(),
});
export type ApplyPriceTemplatePayload = z.infer<typeof applyPriceTemplatePayloadSchema>;

/**
 * **Ce que le marché paie déjà pour cet article.**
 *
 * L'indicateur d'aide à la négociation : avant d'accorder un prix, savoir où il
 * se situe par rapport aux mercuriales **en place chez les autres clients**.
 *
 * La **médiane** et non la moyenne : sur une poignée de clients, un contrat
 * exceptionnel — le tout premier, celui qu'on a arraché — tirerait la moyenne et
 * ferait passer un prix normal pour une largesse. La médiane ne bouge pas pour
 * un point extrême, et c'est précisément la propriété qu'on veut ici.
 *
 * Les bornes accompagnent la médiane parce qu'un seul nombre cache la
 * dispersion : « médiane 1,15 € » ne dit pas si tout le monde est à 1,15 ou si
 * l'on va de 0,90 à 1,60.
 */
export interface MercurialeBenchmarkView {
  readonly sku: string;
  readonly medianMillicents: number;
  readonly lowMillicents: number;
  readonly highMillicents: number;
  /** Sur combien de clients la médiane est calculée — un chiffre sur deux se dit. */
  readonly companyCount: number;
}

/**
 * **Ce que paie UN client** — la tarification lue à son audience.
 *
 * ## Pourquoi une vue à part, et pas `PricingBoardView` avec un `companyId`
 *
 * Le tableau général répond à « qu'est-ce qui joue sur ce prix », toutes
 * audiences confondues : il liste, article par article, **toutes** les règles
 * qui le visent — y compris les mercuriales des autres clients. C'est ce qu'on
 * veut quand on règle les prix publics ; c'est faux dès qu'on ouvre la fiche
 * d'un compte, où chaque ligne affirmerait « voici ce qui s'applique à lui ».
 *
 * La lecture par client est donc **filtrée à la source** : seules les règles
 * ouvertes à tous et celles qui visent nommément cette société entrent dans la
 * résolution. Aucune règle d'un tiers ne peut ni gagner un étage, ni apparaître.
 *
 * Elle laisse aussi tomber ce que le tableau général porte pour la frise —
 * recouvrements, bandes de barèmes, élasticité. Ce sont des questions posées sur
 * le catalogue entier, pas sur un dossier client.
 */
export interface CompanyPricingCategoryView {
  /** L'identifiant PIM de la famille, comme {@link PricingCategoryView.id}. */
  readonly id: string;
  readonly name: string;
  readonly family: CatalogFamilyView;
  readonly items: readonly PricingItemView[];
  /**
   * Les SKU de `items` **hors de la carte** du sous-compte
   * (`carte-des-sites.md`, § 3.6) : la ligne reste, son prix se règle,
   * mais le site ne peut pas la commander. Vide hors sous-compte ou sans carte.
   */
  readonly offMenuSkus: readonly string[];
}

/**
 * L'état d'une mercuriale posée, **à l'instant lu** — et non le cycle de vie de
 * ses règles ({@link RuleStatus}), qui ne dit rien de sa fenêtre.
 *
 * Les deux sont nécessaires et différents : une règle « en vigueur » dont la
 * fenêtre commence en janvier n'agit pas aujourd'hui, et l'écran qui la donnerait
 * pour active ferait chercher un prix que la caisse n'applique pas.
 */
export type PosedMercurialeStatus = "active" | "scheduled" | "expired" | "suspended";

export const POSED_MERCURIALE_STATUS_LABELS: Readonly<Record<PosedMercurialeStatus, string>> = {
  active: "En vigueur",
  scheduled: "À venir",
  expired: "Terminée",
  suspended: "Suspendue",
};

/**
 * **Une mercuriale posée chez ce client**, reconstituée à la lecture.
 *
 * ⚠️ Elle n'existe pas en base. Poser un gabarit produit N règles indépendantes
 * — une par palier —, et `price_rules` ne porte aucune colonne qui les relie.
 * Ce regroupement les recolle par **(libellé, fenêtre)**, qui est ce que
 * `templateToRules` leur donne en commun.
 *
 * Ce que ça ne sait donc pas faire, et qu'il faut lire en le sachant : deux
 * gabarits **de même libellé posés sur la même fenêtre** chez le même client se
 * confondent en une seule ligne. C'est la limite de la reconstitution, pas un
 * défaut du regroupement — et c'est ce qui plaide pour donner une identité à la
 * pose plutôt que de la déduire.
 */
/**
 * Pourquoi le client ne peut plus commander l'article d'une ligne posée :
 * réservé à un autre compte (`plan-articles-sur-mesure.md`, Q1), ou hors de
 * la carte du sous-compte (`carte-des-sites.md`, § 3.6). Réservé
 * ailleurs l'emporte.
 */
export type PosedMercurialeLockedReason = "reserved_to_other_account" | "off_menu";

/**
 * **Une ligne d'une mercuriale posée** — ce qu'on a réellement accordé.
 *
 * Une par RÈGLE et non par article : une mercuriale à paliers en porte
 * plusieurs sur le même SKU, et les fondre en une ligne obligerait à choisir
 * laquelle montrer. `minQuantity` dit à partir de quelle quantité celle-ci
 * s'applique ; il vaut `1` sur une mercuriale à prix fixe, et c'est alors
 * l'écran qui décide de ne pas l'afficher.
 */
export interface PosedMercurialeLineView {
  readonly sku: string;
  /** Le nom du catalogue, ou le SKU nu s'il ne le connaît plus. */
  readonly productName: string;
  /** Le prix accordé, HT en millicentimes. */
  readonly unitPriceMillicents: number;
  readonly minQuantity: number;
  /**
   * **La fenêtre et l'état de la LIGNE**, présents seulement quand ils
   * diffèrent de ceux de la mercuriale : une ligne ajoutée par avenant, ou une
   * ligne de la grille qu'un avenant arrête (2026-10-29). Absents, la ligne
   * suit la mercuriale.
   */
  readonly validFrom?: string;
  readonly validTo?: string | null;
  readonly status?: PosedMercurialeStatus;
  /** L'avenant qui a ouvert cette ligne, et son motif. Absents = la grille. */
  readonly amendmentId?: string;
  readonly amendmentReason?: string;
  /**
   * **L'article n'est plus commandable par ce client** — réservé à un autre
   * compte, ou hors de la carte du sous-compte : la ligne reste, le prix
   * négocié survit. Absent sinon.
   */
  readonly lockedReason?: PosedMercurialeLockedReason;
}

/** **Un avenant daté**, tel que le dossier staff le liste sous la grille. */
export interface PosedMercurialeAmendmentView {
  readonly id: string;
  readonly validFrom: string;
  /** `null` = jusqu'à la fin de la mercuriale. */
  readonly validTo: string | null;
  readonly reason: string;
  /** Les articles dont il ouvre un prix. */
  readonly openedSkus: readonly string[];
  /** Les articles dont il arrête la ligne en cours, à `validFrom`. */
  readonly endedSkus: readonly string[];
  /**
   * La politique de promotions qu'il ouvre à `validFrom`, ou `null` s'il n'y
   * touche pas (`plan-la-mercuriale-decide.md`, § 8).
   */
  readonly promotionPolicy?: MercurialePromotionPolicyView | null;
  /**
   * Ce qu'il dit de la remise générale, sur SA fenêtre, ou `null` s'il n'y
   * touche pas (`la-remise-generale.md`, § 2.1).
   */
  readonly generalDiscount?: GeneralDiscountChangeView | null;
  readonly createdBy: string;
  readonly createdByName: string | null;
}

export interface PosedMercurialeView {
  /**
   * **Son identifiant.** Existe depuis le 2026-09-08, date à laquelle une
   * mercuriale a cessé d'être N règles que l'écran recollait par
   * `(libellé, fenêtre)`.
   *
   * C'est lui qui désigne la mercuriale pour la clore ou la renommer. Le
   * triplet reste accepté un déploiement — un onglet ouvert sur l'ancien bundle
   * ne peut pas envoyer un identifiant qu'il n'a jamais reçu.
   */
  readonly id: string;
  readonly label: string;
  readonly validFrom: string;
  /** `null` = sans terme. Une mercuriale ouverte est le cas courant. */
  readonly validTo: string | null;
  readonly status: PosedMercurialeStatus;
  /**
   * Combien de paliers la composent — un article à prix fixe en pèse un.
   *
   * @deprecated depuis le 2026-09-08. Le nom disait vrai quand une mercuriale
   * ÉTAIT N règles ; elle est un objet désormais, et ce nombre ne compte plus
   * que ses paliers. Conservé le temps qu'un onglet ouvert sur l'ancien bundle
   * cesse de le lire. Ce qu'un écran veut afficher est `skuCount`.
   */
  readonly ruleCount: number;
  /** Sur combien d'articles distincts elle porte. */
  readonly skuCount: number;
  /**
   * **Qui l'a établie** — le membre du staff qui l'a posée.
   *
   * Sur un tarif négocié, la question posée six mois plus tard est toujours
   * « qui a accordé ça ». La réponse vit déjà sur chaque règle ; elle remonte
   * ici pour être lisible sans ouvrir le journal.
   *
   * L'id de la fiche staff de l'auteur, ou une valeur qui ne désigne personne —
   * un marqueur (`system`, `seed-pim`…) ou un `sub` que la conversion n'a
   * rattaché à aucune fiche. L'écran affiche `createdByName` et ne lit ce champ
   * que quand le nom manque.
   */
  readonly createdBy: string;
  /**
   * « Prénom Nom » de l'auteur, résolu au serveur par l'annuaire. `null` =
   * la valeur ne désigne aucune fiche (marqueur, `sub` jamais lié) :
   * l'écran affiche alors `createdBy` tel quel.
   */
  readonly createdByName: string | null;
  /**
   * **Ce qu'elle accorde**, article par article, du moins cher au plus cher.
   *
   * Porté par la lecture et non demandé à la demande : une mercuriale fait au
   * plus quelques dizaines de lignes, et une seconde route pour les obtenir
   * ferait payer un aller-retour à un écran ouvert pour lire. C'est aussi la
   * seule façon de consulter une mercuriale **à venir** ou **terminée** — la
   * grille de saisie, elle, ne montre que ce qui est scellé aujourd'hui.
   */
  readonly lines: readonly PosedMercurialeLineView[];
  /**
   * Ses avenants non rangés, dans l'ordre d'écriture. Optionnel le temps
   * qu'un front en ligne ne le lise pas encore.
   */
  readonly amendments?: readonly PosedMercurialeAmendmentView[];
  /**
   * Le dernier avenant non rangé, ou `null` — ce qu'un geste sur le document
   * renvoie en `basedOnAmendmentId` (corriger les dates). Optionnel le temps
   * qu'un front en ligne ne le lise pas encore.
   */
  readonly latestAmendmentId?: string | null;
  /**
   * **Sa politique de promotions à l'instant de la lecture** — à son début
   * si elle n'a pas commencé (`plan-la-mercuriale-decide.md`, § 8). Celle de
   * départ, puis celles des avenants, se lisent sur eux.
   */
  readonly promotionPolicy?: MercurialePromotionPolicyView;
  /** Sa politique de DÉPART, posée avec elle. */
  readonly initialPromotionPolicy?: MercurialePromotionPolicyView;
  /**
   * **Sa remise générale à l'instant de la lecture** — à son début si elle
   * n'a pas commencé —, ou `null` : aucune, ou un avenant l'arrête
   * (`la-remise-generale.md`). Celle des avenants se lit sur eux.
   */
  readonly generalDiscount?: GeneralDiscountView | null;
  /** Sa remise générale de DÉPART, posée avec elle, ou `null`. */
  readonly initialGeneralDiscount?: GeneralDiscountView | null;
}

export interface CompanyPricingView {
  readonly companyId: string;
  /** L'instant de lecture, en ISO : tout ce que la vue affirme y est daté. */
  readonly at: string;
  readonly categories: readonly CompanyPricingCategoryView[];
  /** Ses mercuriales, de la plus récemment ouverte à la plus ancienne. */
  readonly mercuriales: readonly PosedMercurialeView[];
  /**
   * Sur combien d'articles une mercuriale **scelle** le prix aujourd'hui.
   *
   * Compté sur le scellement et non sur « une règle le vise » : une mercuriale
   * dont la fenêtre est passée vise encore l'article et n'y change plus rien.
   */
  readonly negotiatedSkuCount: number;
  /**
   * Sur combien d'articles la **remise générale** d'une mercuriale fait le
   * prix aujourd'hui — couverts, sans prix ferme (`la-remise-generale.md`,
   * § 4). Ils ne comptent ni dans `negotiatedSkuCount` ni dans `averageGapBp`.
   */
  readonly generalDiscountSkuCount: number;
  /**
   * L'écart moyen au tarif catalogue, en points de base, sur les seuls articles
   * scellés par un prix ferme. **Signé** : positif = le client paie moins cher que le catalogue.
   *
   * `null` quand aucun article n'est scellé — une moyenne sur rien vaudrait
   * « 0 % », ce qui se lirait « il paie le tarif », alors qu'il n'a pas de tarif
   * négocié du tout.
   */
  readonly averageGapBp: number | null;
}

/**
 * **Une ligne de la mercuriale d'un client : un article, un prix.**
 *
 * ⚠️ **Pas de palier, et c'est délibéré.** Un gabarit porte une grille de
 * paliers ; la mercuriale qu'on établit depuis la fiche d'un compte porte un
 * prix fixe par article, point. Les deux formes sont séparées **à la racine** —
 * contrat, écran, commande — plutôt que la seconde ne soit la première avec un
 * seul palier : une case unique se lit et se remplit sur quatre-vingt-douze
 * lignes, une grille dépliable non.
 *
 * Les mercuriales à paliers viendront ; elles arriveront comme une forme de
 * plus, pas comme un mode caché de celle-ci.
 */
export const companyMercurialeLineSchema = z.object({
  sku: z.string().min(1),
  /** Le prix négocié, HT en millicentimes. Zéro passe — un article offert est réel. */
  unitPriceMillicents: z.number().int().nonnegative(),
});
export type CompanyMercurialeLinePayload = z.infer<typeof companyMercurialeLineSchema>;

/**
 * **Poser une mercuriale chez ce client.**
 *
 * **La fin est facultative** (décidé par Hugo le 2026-11-11) : sans elle, la
 * mercuriale court jusqu'à ce qu'on la close. Le domaine et la contrainte
 * d'exclusion savaient déjà la tenir ouverte.
 */
export const poseCompanyMercurialePayloadSchema = z.object({
  /** Ce que le client lira dans la trace de son prix. */
  label: z.string().min(1).max(120),
  validFrom: z.string().datetime(),
  /** Borne haute **exclue**, comme partout dans ce contexte. `null` = sans fin. */
  validTo: z.string().datetime().nullable(),
  /**
   * Bornées à trois cents : le catalogue B2B en compte moins d'une centaine.
   * Vide admis à côté d'une remise générale ; le domaine refuse une
   * mercuriale qui ne porte ni l'un ni l'autre.
   */
  lines: z.array(companyMercurialeLineSchema).max(300),
  /**
   * Sa politique de promotions de départ (`plan-la-mercuriale-decide.md`,
   * § 8). Absente = « Aucune promotion ».
   */
  promotionPolicy: mercurialePromotionPolicySchema.optional(),
  /** Sa remise générale (`la-remise-generale.md`). Absente ou `null` = aucune. */
  generalDiscount: generalDiscountSchema.nullable().optional(),
});
export type PoseCompanyMercurialePayload = z.infer<typeof poseCompanyMercurialePayloadSchema>;

/**
 * **Clore une mercuriale en cours**, pour pouvoir en poser une autre.
 *
 * La mercuriale se désigne par ce que la lecture lui a donné — son libellé et sa
 * fenêtre —, faute d'identité en base (cf. {@link PosedMercurialeView}). C'est
 * la même clé des deux côtés, donc l'écran ne peut pas viser autre chose que ce
 * qu'il affiche.
 *
 * Clore **archive** ses règles : elles cessent d'agir et rendent leur place dans
 * la contrainte d'exclusion, ce qui est exactement la condition pour reposer sur
 * la même période. Rien n'est effacé — une lecture datée d'avant la clôture les
 * retrouve, et ce qu'elles ont facturé est figé sur les commandes.
 */
export const closeCompanyMercurialePayloadSchema = z.object({
  /**
   * **L'identifiant, quand l'écran le connaît.** C'est la désignation juste
   * depuis que la mercuriale existe en base.
   */
  id: z.string().min(1).optional(),
  /**
   * L'ancienne désignation — libellé et fenêtre —, acceptée **le temps d'un
   * déploiement**. Un onglet ouvert sur le bundle d'avant le 2026-09-08 ne peut
   * pas envoyer un identifiant qu'il n'a jamais reçu ; le refuser fermerait
   * l'écran de quelqu'un qui n'a rien fait de mal.
   *
   * @deprecated Se retire quand plus aucun front en ligne ne l'envoie.
   */
  label: z.string().min(1).max(120).optional(),
  validFrom: z.string().datetime().optional(),
  validTo: z.string().datetime().nullable().optional(),
  /** Pourquoi on la ferme. Facultatif — cf. `pricingReasonPayloadSchema`. */
  reason: z.string().max(500).nullable().default(null),
});
export type CloseCompanyMercurialePayload = z.infer<typeof closeCompanyMercurialePayloadSchema>;

/**
 * **Renommer une mercuriale posée.**
 *
 * 🔴 **Le libellé n'est pas décoratif : il est la MOITIÉ de l'identité.** Une
 * mercuriale n'existe pas en base (cf. {@link PosedMercurialeView}) — elle est
 * recollée par **(libellé, fenêtre)**. Renommer ne retouche donc pas une
 * étiquette à côté d'un objet, ça déplace la clé sous laquelle il existe.
 *
 * Ça reste sûr, à une condition : **toutes** ses règles changent de nom dans la
 * même transaction, ce qui les garde groupées sous le nouveau libellé. Rien du
 * calcul ne bouge — le libellé n'entre dans aucune résolution de prix, et les
 * commandes déjà passées portent leur montant figé.
 *
 * La condition qui reste, et que le serveur refuse : **un nom déjà pris sur la
 * même fenêtre chez ce client**. Les deux mercuriales fusionneraient à la
 * lecture suivante en une seule ligne, sans que rien ne permette de les
 * redistinguer. C'est la seule perte irréversible du geste, d'où le refus.
 */
export const renameCompanyMercurialePayloadSchema = z.object({
  /** L'identifiant, quand l'écran le connaît. Cf. `closeCompanyMercurialePayloadSchema`. */
  id: z.string().min(1).optional(),
  /** @deprecated l'ancienne désignation, acceptée le temps d'un déploiement. */
  label: z.string().min(1).max(120).optional(),
  validFrom: z.string().datetime().optional(),
  validTo: z.string().datetime().nullable().optional(),
  /** Le nouveau libellé. Vide interdit. */
  newLabel: z.string().min(1).max(120),
});
export type RenameCompanyMercurialePayload = z.infer<typeof renameCompanyMercurialePayloadSchema>;

/**
 * **Corriger les dates d'une mercuriale à venir** — `PATCH admin/pricing/
 * companies/:companyId/mercuriale/:mercurialeId/window`
 * (`documentation/pricing/mercuriales/comprendre-une-mercuriale.md`, § 9).
 *
 * Possible tant qu'elle n'a pas commencé, ni close ni en pause. Le nouveau
 * début est aujourd'hui ou plus tard, la fin vide ou après lui, et chaque
 * avenant non rangé reste dedans. Le motif est obligatoire.
 */
export const correctMercurialeWindowPayloadSchema = z.object({
  /** Le nouveau début, inclus. */
  validFrom: z.string().datetime(),
  /** La nouvelle fin, exclue. `null` = sans terme. */
  validTo: z.string().datetime().nullable(),
  reason: z.string().min(1).max(500),
  /**
   * Le dernier avenant non rangé que l'écran a vu (`null` = aucun), tel que
   * `PosedMercurialeView.latestAmendmentId` le rend. Refusé (409) si un autre
   * a été enregistré depuis.
   */
  basedOnAmendmentId: z.string().min(1).nullable(),
});
export type CorrectMercurialeWindowPayload = z.infer<typeof correctMercurialeWindowPayloadSchema>;

/**
 * **Amender une mercuriale posée** : un avenant daté
 * (`documentation/pricing/mercuriales/l-avenant-date.md`).
 *
 * Il ouvre des lignes (`lines`) et/ou arrête, à sa date d'effet, des lignes
 * qui couraient (`endedSkus`) — de la grille ou d'un avenant antérieur. Changer
 * un prix = arrêter l'article et le rouvrir dans le même avenant.
 *
 * Le motif est OBLIGATOIRE : c'est un invariant du domaine, et le schéma le
 * dit pour que l'écran le sache. Jamais rétroactif : `validFrom` absent vaut
 * « maintenant », et une date passée est refusée.
 */
export const amendCompanyMercurialePayloadSchema = z.object({
  /** Date d'effet, incluse. Absente = maintenant. */
  validFrom: z.string().datetime().optional(),
  /** Borne haute exclue des lignes ouvertes. `null` = jusqu'à la fin de la mercuriale. */
  validTo: z.string().datetime().nullable().default(null),
  reason: z.string().min(1).max(500),
  lines: z.array(companyMercurialeLineSchema).max(300).default([]),
  /** Les articles dont la ligne en cours s'arrête à `validFrom`. */
  endedSkus: z.array(z.string().min(1)).max(300).default([]),
  /**
   * Une NOUVELLE politique de promotions à partir de `validFrom`
   * (`plan-la-mercuriale-decide.md`, § 8). Absente = inchangée. Un avenant
   * qui ne porte qu'elle est valide.
   */
  promotionPolicy: mercurialePromotionPolicySchema.optional(),
  /**
   * Ce qu'il dit de la remise générale, sur sa fenêtre seulement :
   * `{ set: null }` l'arrête, une valeur la remplace. Absent = rien.
   */
  generalDiscount: generalDiscountChangeSchema.optional(),
  /**
   * Le dernier avenant que l'écran a vu en calculant l'écart (`null` = aucun),
   * tel que l'aperçu le rend. Présent, l'avenant est refusé (409) si un autre
   * a été enregistré depuis : deux commerciaux ne s'écrasent pas. Absent = pas
   * de contrôle, pour les appelants qui ne partent pas d'un aperçu.
   */
  basedOnAmendmentId: z.string().min(1).nullable().optional(),
});
export type AmendCompanyMercurialePayload = z.infer<typeof amendCompanyMercurialePayloadSchema>;

/** D'où vient le prix d'un article dans l'aperçu d'un avenant. */
export type MercurialeAmendmentPreviewSource = "firm" | "general_discount" | "chain";

/** Un article du catalogue du client, avant et après l'avenant proposé. */
export interface MercurialeAmendmentPreviewItem {
  readonly sku: string;
  /** Ce qu'il paie à `at` sans l'avenant, en millicentimes, à l'unité. */
  readonly beforeMillicents: number;
  /** Ce qu'il paierait à `at` avec l'avenant. Égal à `before` si l'avenant est refusé. */
  readonly afterMillicents: number;
  /** Le prix d'après est relevé par la limite. */
  readonly floored: boolean;
  /** D'où vient le prix d'après : un prix ferme, la remise générale, ou la chaîne normale. */
  readonly source: MercurialeAmendmentPreviewSource;
}

/** Un refus du domaine, rendu au lieu d'une erreur pour que l'écran désigne la ligne. */
export interface MercurialeAmendmentPreviewRefusal {
  /** Le code de l'erreur (`pricing.mercuriale.amendment.…`). */
  readonly code: string;
  /** L'article fautif, quand le refus en nomme un. */
  readonly sku: string | null;
  readonly message: string;
}

/**
 * **L'aperçu d'un avenant** — `POST admin/pricing/companies/:companyId/
 * mercuriale/:mercurialeId/amendments/preview`, corps
 * `AmendCompanyMercurialePayload`. Une lecture : rien n'est écrit.
 *
 * Chaque prix est résolu par la caisse à la date d'effet, sur la mercuriale
 * telle qu'elle est puis sur une copie amendée en mémoire.
 */
export interface MercurialeAmendmentPreviewView {
  /** La date d'effet résolue (ISO) : `validFrom`, ou maintenant. */
  readonly at: string;
  /** Le dernier avenant non rangé — à renvoyer en `basedOnAmendmentId`. */
  readonly basedOnAmendmentId: string | null;
  /** La mercuriale à `at`, AVANT l'avenant : l'état de référence de l'écart. */
  readonly state: {
    readonly firm: readonly {
      readonly sku: string;
      readonly tiers: readonly {
        readonly minQuantity: number;
        readonly unitPriceMillicents: number;
      }[];
    }[];
    readonly generalDiscount: GeneralDiscountView | null;
    readonly promotionPolicy: MercurialePromotionPolicyView;
  };
  readonly items: readonly MercurialeAmendmentPreviewItem[];
  readonly refusals: readonly MercurialeAmendmentPreviewRefusal[];
}

/** L'avenant écrit : son identifiant, que l'écran relit ensuite. */
export interface AmendedMercurialeResponse {
  readonly amendmentId: string;
}

/**
 * **Reporter** sur la référence née d'un détachement le prix négocié que
 * l'ancienne porte dans une mercuriale — `POST admin/pricing/sale-references/
 * :sku/decisions/mercuriales/:mercurialeId/carry-over`, où `:sku` est
 * l'ANCIENNE référence (`documentation/pricing/mercuriales/l-avenant-date.md`, § 6).
 *
 * Un avenant comme un autre, dont l'origine est dite : mêmes paliers, dès
 * maintenant, jusqu'à la fin de la mercuriale. Le motif est obligatoire ;
 * l'écran le préremplit. Répond `AmendedMercurialeResponse`.
 */
export const carryOverMercurialeLinePayloadSchema = z.object({
  /** La NOUVELLE référence, qui doit être née de l'ancienne. */
  toSku: z.string().min(1),
  reason: z.string().min(1).max(500),
});
export type CarryOverMercurialeLinePayload = z.infer<typeof carryOverMercurialeLinePayloadSchema>;

/**
 * **Reporter une décision** — règle, plancher, barème, engagement — sur la
 * référence née d'un détachement, ou **remplacer** l'ancienne référence par
 * la nouvelle dans un gabarit (`saisir-un-prix.md`, § 4) :
 * `POST admin/pricing/{rules|volume-ladders|floors|commitments|templates}/:id/carry-over`,
 * chaque route sous la surface de SA famille. Répond `CreatedIdResponse` —
 * l'identifiant de la décision posée, ou celui du gabarit édité.
 */
export const carryOverDecisionPayloadSchema = z.object({
  /** L'ANCIENNE référence, celle que la décision nomme. */
  fromSku: z.string().min(1),
  /** La NOUVELLE référence, qui doit être née de l'ancienne. */
  toSku: z.string().min(1),
  /** Gardé au journal tarifaire ; l'écran le préremplit. */
  reason: z.string().min(1).max(500),
});
export type CarryOverDecisionPayload = z.infer<typeof carryOverDecisionPayloadSchema>;

/** Ce qu'une pose ou une clôture a touché — un palier, une règle. */
export interface AffectedRulesResponse {
  readonly affectedRules: number;
}

/**
 * **Le brouillon de mercuriale d'un client** — une négociation en cours.
 *
 * Il ne tarife RIEN : aucune lecture de prix ne le regarde, et le supprimer ne
 * change aucune facture. C'est du texte en attente, pas une décision. Ce qui
 * engage est la règle posée.
 *
 * Un seul par société, et enregistrer remplace : une négociation se reprend,
 * elle ne se collectionne pas.
 */
export const saveMercurialeDraftPayloadSchema = z.object({
  label: z.string().max(120),
  /**
   * Les bornes envisagées, ou `null` : on écrit la grille avant de la dater.
   *
   * C'est la différence avec une pose, qui les exige toutes les deux — un
   * brouillon a le droit d'être incomplet, c'est même sa raison d'être.
   */
  validFrom: z.string().datetime().nullable(),
  validTo: z.string().datetime().nullable(),
  lines: z.array(companyMercurialeLineSchema).max(300),
  /** La politique de promotions envisagée. Absente = « Aucune promotion ». */
  promotionPolicy: mercurialePromotionPolicySchema.optional(),
  /** La remise générale envisagée. Absente ou `null` = aucune. */
  generalDiscount: generalDiscountSchema.nullable().optional(),
});
export type SaveMercurialeDraftPayload = z.infer<typeof saveMercurialeDraftPayloadSchema>;

export interface MercurialeDraftView extends SaveMercurialeDraftPayload {
  /**
   * Qui l'a touché en dernier — une négociation se reprend souvent à deux.
   *
   * L'id de la fiche staff de l'auteur, ou une valeur qui ne désigne personne —
   * un marqueur (`system`, `seed-pim`…) ou un `sub` que la conversion n'a
   * rattaché à aucune fiche. L'écran affiche `updatedByName` et ne lit ce champ
   * que quand le nom manque.
   */
  readonly updatedBy: string;
  /**
   * « Prénom Nom » de l'auteur, résolu au serveur par l'annuaire. `null` =
   * la valeur ne désigne aucune fiche (marqueur, `sub` jamais lié) :
   * l'écran affiche alors `updatedBy` tel quel.
   */
  readonly updatedByName: string | null;
  readonly updatedAt: string;
}

/**
 * **La réponse enveloppe le brouillon**, plutôt que de rendre `null` nu.
 *
 * Un `null` rendu par un contrôleur part en corps VIDE : sur le fil, « pas de
 * brouillon » devient indistinguable de « pas de corps », et un client qui
 * bronche sur l'un traiterait l'autre pareil. L'enveloppe rend l'absence
 * explicite — et laisse la place à ce qui l'accompagnera plus tard.
 */
export interface MercurialeDraftResponse {
  readonly draft: MercurialeDraftView | null;
}
