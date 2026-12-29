import { z } from "zod";

/**
 * **Les réglages du fournil** — l'arrêt du plan, en lecture, et les jours
 * fermés (plan `documentation/fournil/arret-du-plan.md`). Les heures sont
 * des heures de pendule d'Europe/Paris, `HH:MM`.
 */

/**
 * **L'arrêt automatique**, tel que l'heure limite générale le fixe : `daysBefore`
 * jours avant la journée servie, à `time`, rattrapage compris. `1` = la veille.
 * Une limite à 22:00 la veille avec trois heures de rattrapage se dit « le
 * jour même (`0`) à 01:00 ».
 */
export interface ProductionAutomaticCloseView {
  readonly daysBefore: number;
  readonly time: string;
}

/**
 * `GET /admin/production/settings`.
 *
 * Depuis le 2026-10-21, le fournil ne règle plus ni mode ni heure : le plan
 * d'une journée s'arrête tout seul à la fin du rattrapage de l'heure limite
 * générale (`documentation/fournil/arret-du-plan.md` §5).
 * La page le montre en lecture ; il se règle dans Réglages › Commandes ›
 * Heure limite.
 */
export interface ProductionSettingsView {
  /** `null` : aucune heure limite générale n'est posée — rien n'arrête le plan tout seul. */
  readonly automaticClose: ProductionAutomaticCloseView | null;
  /** Les jours fermés d'aujourd'hui (compris) à plus tard, `AAAA-MM-JJ`, dans l'ordre. */
  readonly closedDays: readonly string[];
  /** Les tranches de production (plan `fournil/le-previsionnel.md`, T1). */
  readonly tranches: ProductionTranchesView;
  /**
   * Le rangement des écrans et papiers du fournil (2026-10-30). Facultatif
   * dans le TYPE pour les fixtures ; le serveur l'émet toujours.
   */
  readonly display?: ProductionDisplayView;
  /**
   * Les exemplaires du dossier du jour, défauts compris. Facultatif dans le
   * TYPE pour les fixtures ; le serveur l'émet toujours.
   */
  readonly dossierCopies?: ProductionDossierCopyCounts;
  /**
   * Qui arrête le plan. Absent (serveur d'avant le réglage) vaut
   * `automatic`.
   */
  readonly planArrest?: ProductionPlanArrestView;
}

/** Le secours nomme son jour : la veille de la journée servie, ou le jour même. */
export const PLAN_ARREST_FALLBACK_DAYS_BEFORE = [1, 0] as const;
export type PlanArrestFallbackDaysBefore = (typeof PLAN_ARREST_FALLBACK_DAYS_BEFORE)[number];

/**
 * **L'arrêt de secours** du mode manuel : `daysBefore` jours avant la journée
 * servie (`1` la veille, `0` le jour même), à `time` (`HH:MM`, Paris). Il ne
 * sonne jamais avant l'heure d'arrêt du plan : la plus tardive l'emporte.
 */
export interface ProductionPlanArrestFallback {
  readonly daysBefore: PlanArrestFallbackDaysBefore;
  readonly time: string;
}

/**
 * **Qui arrête le plan** (`documentation/fournil/arret-du-plan.md`) :
 * `automatic`, il s'arrête seul à l'heure limite ; `manual`, une personne
 * l'arrête, et le secours le fait à sa place si elle oublie. Le mode manuel
 * sans secours n'existe pas dans le type.
 */
export type ProductionPlanArrestView =
  | { readonly mode: "automatic" }
  | { readonly mode: "manual"; readonly fallback: ProductionPlanArrestFallback };

/** Le plafond d'exemplaires d'une partie du dossier. */
export const MAX_DOSSIER_COPIES = 5;

/** Un nombre d'exemplaires par partie du dossier, toutes nommées. */
export interface ProductionDossierCopyCounts {
  readonly cover: number;
  readonly recap: number;
  readonly calendar: number;
  readonly orders: number;
  /** Le tableau des retraits particuliers. */
  readonly pickupTable: number;
  readonly deliveryNotes: number;
  readonly resupplies: number;
  readonly functionSheets: number;
  /** La récupération de contenant, la dernière page. */
  readonly crates: number;
}

/**
 * **Le rangement du fournil** (Hugo, 2026-10-30) : prévisionnel, fiche
 * d'atelier et dossier du jour rangent par catégorie RACINE. `showSubcategories`
 * ajoute, dans le groupe racine, un intertitre par sous-catégorie — jamais un
 * onglet. Sans réglage enregistré : `false`.
 */
export interface ProductionDisplayView {
  readonly showSubcategories: boolean;
  /**
   * Le rangement des lignes (`documentation/fournil/les-postes-du-fournil.md`) :
   * `shelf` (mode boutique, par rayon) ou `workstation` (mode prod, par
   * poste). Sans réglage enregistré : `shelf`. Facultatif dans le TYPE pour
   * les fixtures ; le serveur l'émet toujours.
   */
  readonly grouping?: ProductionGrouping;
  /**
   * L'ordre des produits dans chaque catégorie du dossier du jour. Sans
   * réglage enregistré : `quantity`. Facultatif dans le TYPE pour les
   * fixtures ; le serveur l'émet toujours.
   */
  readonly dossierLineOrder?: DossierLineOrder;
  /**
   * Le dossier du jour porte ses pages « par tranche horaire ». Sans réglage
   * enregistré : `true`. Facultatif dans le TYPE pour les fixtures ; le
   * serveur l'émet toujours.
   */
  readonly dossierCalendar?: boolean;
  /**
   * L'ordre des fiches de commande du dossier du jour. Sans réglage
   * enregistré : `reference`. Facultatif dans le TYPE pour les fixtures ; le
   * serveur l'émet toujours.
   */
  readonly dossierSheetOrder?: DossierSheetOrder;
  /**
   * Les parties que le dossier du jour ne porte pas, dans l'ordre du papier ;
   * les calendriers ont leur réglage à eux, {@link dossierCalendar}. Sans
   * réglage enregistré : aucune. Facultatif dans le TYPE pour les fixtures ;
   * le serveur l'émet toujours.
   */
  readonly dossierHiddenParts?: readonly HideableDossierPart[];
  /**
   * Le format des commandes de particuliers en retrait au dossier du jour :
   * une fiche et son BL par commande (`sheets`), ou une ligne du tableau des
   * retraits (`table`). Sans réglage enregistré : `sheets`. Facultatif dans
   * le TYPE pour les fixtures ; le serveur l'émet toujours.
   */
  readonly dossierPublicPickupLayout?: DossierPublicPickupLayout;
  /**
   * Les bons de commande et les BL du dossier du jour impriment la procédure
   * de livraison figée sur la commande (« 1. Titre — texte »). La note de
   * l'adresse, elle, y est toujours. Sans réglage enregistré : `false`.
   * Facultatif dans le TYPE pour les fixtures ; le serveur l'émet toujours.
   */
  readonly dossierDeliveryProcedure?: boolean;
}

/**
 * Les formats des retraits particuliers au dossier du jour : un bon et son BL par
 * commande, un tableau par point de retrait, ou ce tableau suivi des BL, sans bon
 * (`table_and_notes`, décidé par Hugo le 2026-12-29)
 * (`documentation/fournil/dossier-prod-du-jour.md`).
 */
export const DOSSIER_PUBLIC_PICKUP_LAYOUTS = ["sheets", "table", "table_and_notes"] as const;
export type DossierPublicPickupLayout = (typeof DOSSIER_PUBLIC_PICKUP_LAYOUTS)[number];

/**
 * Les parties du dossier qu'on peut retirer, dans l'ordre du papier. Sans
 * `calendar`, qui se retire par `dossierCalendar` : une partie n'a qu'un
 * réglage.
 */
export const HIDEABLE_DOSSIER_PARTS = [
  "cover",
  "recap",
  "orders",
  "deliveryNotes",
  "resupplies",
  "functionSheets",
  "crates",
] as const;
export type HideableDossierPart = (typeof HIDEABLE_DOSSIER_PARTS)[number];

/**
 * L'ordre des produits dans une catégorie du dossier : la plus grosse
 * quantité d'abord, ou l'alphabet.
 */
export const DOSSIER_LINE_ORDERS = ["quantity", "alphabetical"] as const;
export type DossierLineOrder = (typeof DOSSIER_LINE_ORDERS)[number];

/**
 * L'ordre des fiches de commande du dossier : par numéro de commande, par
 * heure prévue, par ordre alphabétique des clients, ou par heure prévue puis
 * par client.
 */
export const DOSSIER_SHEET_ORDERS = [
  "reference",
  "due_time",
  "customer",
  "due_time_customer",
] as const;
export type DossierSheetOrder = (typeof DOSSIER_SHEET_ORDERS)[number];

/** Ce que le tri lit d'une fiche : ce qu'elle imprime. */
export interface SortableDossierSheet {
  readonly reference: string;
  /** Le nom en tête de la fiche. */
  readonly name: string;
  /** L'heure prévue `HH:mm` — le début de la fenêtre, sinon sa fin ; `null` : sans heure. */
  readonly dueAt: string | null;
}

/**
 * Compare deux fiches dans l'ordre réglé — le même pour le papier et pour son
 * aperçu à l'écran. Une fiche sans heure vient après toutes les autres ; à
 * égalité, le numéro de commande départage, pour que deux tirages rendent la
 * même pile.
 */
export function compareDossierSheets(
  order: DossierSheetOrder,
  left: SortableDossierSheet,
  right: SortableDossierSheet,
): number {
  const byTime = order === "due_time" || order === "due_time_customer";
  const byName = order === "customer" || order === "due_time_customer";
  return (
    (byTime ? compareClocks(left.dueAt, right.dueAt) : 0) ||
    (byName ? left.name.localeCompare(right.name, "fr") : 0) ||
    compareText(left.reference, right.reference)
  );
}

/** `HH:mm` zéro-paddé : l'ordre du texte est celui des heures. */
function compareClocks(left: string | null, right: string | null): number {
  if (left === null || right === null) {
    return Number(left === null) - Number(right === null);
  }
  return compareText(left, right);
}

function compareText(left: string, right: string): number {
  return left === right ? 0 : left < right ? -1 : 1;
}

/** Les deux rangements du fournil : par rayon de boutique, ou par poste. */
export const PRODUCTION_GROUPINGS = ["shelf", "workstation"] as const;
export type ProductionGrouping = (typeof PRODUCTION_GROUPINGS)[number];

/**
 * `PUT /admin/production/settings/display` — la forme. Un champ
 * facultatif absent : sa valeur en vigueur ne change pas.
 */
export const productionDisplayPayloadSchema = z
  .object({
    showSubcategories: z.boolean(),
    grouping: z.enum(PRODUCTION_GROUPINGS).optional(),
    dossierLineOrder: z.enum(DOSSIER_LINE_ORDERS).optional(),
    dossierCalendar: z.boolean().optional(),
    dossierSheetOrder: z.enum(DOSSIER_SHEET_ORDERS).optional(),
    dossierHiddenParts: z.array(z.enum(HIDEABLE_DOSSIER_PARTS)).optional(),
    dossierPublicPickupLayout: z.enum(DOSSIER_PUBLIC_PICKUP_LAYOUTS).optional(),
    dossierDeliveryProcedure: z.boolean().optional(),
  })
  .strict();
export type ProductionDisplayPayload = z.infer<typeof productionDisplayPayloadSchema>;

/**
 * **Les niveaux de suivi du fournil** (
 * `documentation/fournil/les-niveaux-de-suivi.md`) : `always_green` —
 * chaque palier est réputé sorti à son heure plus une marge, seul geste le
 * rouge ; `simple` — « Fait » ou « Problème » par produit ; `detailed` — les
 * fournées, plaques et paliers. Sans réglage enregistré : `always_green`.
 */
export const PRODUCTION_TRACKING_LEVELS = ["always_green", "simple", "detailed"] as const;
export type ProductionTrackingLevel = (typeof PRODUCTION_TRACKING_LEVELS)[number];

/**
 * `GET /admin/production/settings/tracking` — le niveau du fournil et sa
 * marge. Il vaut à partir de la prochaine journée arrêtée : une journée
 * arrêtée garde le niveau figé à son premier passage.
 */
export interface ProductionTrackingView {
  readonly level: ProductionTrackingLevel;
  /** Minutes ajoutées à l'heure d'un palier avant de le réputer sorti. */
  readonly marginMinutes: number;
  /**
   * La mise en service des niveaux de suivi (`TRACKING_LEVELS_SINCE`), ISO
   * 8601 : une journée arrêtée avant reste en détaillé.
   */
  readonly inServiceSince: string;
  /** La mise en service est passée : la prochaine journée arrêtée suivra ce niveau. */
  readonly inService: boolean;
}

/**
 * `PUT /admin/production/settings/tracking` — la forme. La borne de la marge
 * est jugée par le domaine, qui nomme le refus.
 */
export const productionTrackingPayloadSchema = z
  .object({
    level: z.enum(PRODUCTION_TRACKING_LEVELS),
    marginMinutes: z.number().int(),
  })
  .strict();
export type ProductionTrackingPayload = z.infer<typeof productionTrackingPayloadSchema>;

/**
 * **Les tranches de production** (Hugo, 2026-10-28) : `fixed` — les heures
 * réglées ici, où chaque besoin tombe dans la dernière tranche au plus tard à
 * son heure ; `computed` — les heures des besoins eux-mêmes ; `waves` — des
 * tranches NOMMÉES (« Matin »), rangées comme les fixes sur leurs heures de
 * début (`documentation/fournil/plan-tranches-nommees.md`, décidé par Hugo le
 * 2026-12-14).
 */
export const PRODUCTION_TRANCHE_MODES = ["fixed", "computed", "waves"] as const;
export type ProductionTrancheMode = (typeof PRODUCTION_TRANCHE_MODES)[number];

/** Au plus huit heures fixes : au-delà, ce ne sont plus des repères d'atelier. */
export const MAX_FIXED_TRANCHES = 8;

/** Au plus huit vagues, comme les heures fixes. */
export const MAX_PRODUCTION_WAVES = 8;

/** Un nom de vague tient dans une en-tête de colonne. */
export const MAX_PRODUCTION_WAVE_LABEL_LENGTH = 30;

/** Une vague : son nom, et l'heure `HH:mm` à laquelle elle commence. */
export interface ProductionWaveView {
  readonly label: string;
  readonly startsAt: string;
}

/** Le réglage tel qu'il est servi. Sans réglage enregistré : `computed`, aucune heure. */
export interface ProductionTranchesView {
  readonly mode: ProductionTrancheMode;
  /** `HH:mm`, triées, sans doublon ; vides en mode fixe = une seule tranche, la journée. */
  readonly fixedTranches: readonly string[];
  /**
   * Triées par heure de début, gardées hors du mode `waves`. Facultatif dans
   * le TYPE pour les fixtures ; le serveur l'émet toujours.
   */
  readonly waves?: readonly ProductionWaveView[];
}

const payloadClockTime = () =>
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, "heure attendue au format HH:mm");

/**
 * `PUT /admin/production/settings/tranches` — la forme. Le tri, l'unicité, la
 * longueur d'un nom et la borne sont jugés par le domaine, qui nomme le refus.
 * `waves` absent : les vagues en vigueur ne changent pas.
 */
export const productionTranchesPayloadSchema = z
  .object({
    mode: z.enum(PRODUCTION_TRANCHE_MODES),
    fixedTranches: z.array(payloadClockTime()),
    waves: z
      .array(z.object({ label: z.string(), startsAt: payloadClockTime() }).strict())
      .optional(),
  })
  .strict();
export type ProductionTranchesPayload = z.infer<typeof productionTranchesPayloadSchema>;

/** `PUT /admin/production/settings/plan-arrest` : le manuel exige son secours. */
export const productionPlanArrestPayloadSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("automatic") }).strict(),
  z
    .object({
      mode: z.literal("manual"),
      fallback: z
        .object({
          daysBefore: z.union([z.literal(1), z.literal(0)]),
          time: payloadClockTime(),
        })
        .strict(),
    })
    .strict(),
]);
export type ProductionPlanArrestPayload = z.infer<typeof productionPlanArrestPayloadSchema>;

const copyCount = z
  .number()
  .int("un nombre d'exemplaires est un entier")
  .min(1, "au moins un exemplaire")
  .max(MAX_DOSSIER_COPIES, `au plus ${String(MAX_DOSSIER_COPIES)} exemplaires`);

/**
 * `PUT /admin/production/settings/dossier-copies` — un nombre par partie,
 * chacun de 1 à 5 ; le domaine les rejuge.
 */
export const productionDossierCopiesPayloadSchema = z
  .object({
    cover: copyCount,
    recap: copyCount,
    calendar: copyCount,
    orders: copyCount,
    deliveryNotes: copyCount,
    resupplies: copyCount,
    functionSheets: copyCount,
    // Facultatif : un écran servi avant la partie ne l'envoie pas, et garde
    // alors le nombre enregistré.
    crates: copyCount.optional(),
    pickupTable: copyCount.optional(),
  })
  .strict();
export type ProductionDossierCopiesPayload = z.infer<typeof productionDossierCopiesPayloadSchema>;

/** `POST /admin/production/settings/closed-days` — la forme ; la date est jugée par le domaine. */
export const productionClosedDayPayloadSchema = z.object({
  date: z.string().trim().min(1),
});
export type ProductionClosedDayPayload = z.infer<typeof productionClosedDayPayloadSchema>;
