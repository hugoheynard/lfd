import { z } from "zod";

import {
  DOSSIER_LINE_ORDERS,
  DOSSIER_PUBLIC_PICKUP_LAYOUTS,
  DOSSIER_SHEET_ORDERS,
  HIDEABLE_DOSSIER_PARTS,
  PRODUCTION_GROUPINGS,
  PRODUCTION_TRACKING_LEVELS,
} from "../production-settings.js";
import { clockTime, count, day, fact, payload, retired, subjectLabel } from "./fact.js";

/**
 * **Les réglages du fournil** (plan `documentation/fournil/arret-du-plan.md`,
 * lot A1, 2026-10-06) — l'arrêt du plan automatique ou manuel, et les jours
 * fermés.
 *
 * Le réglage d'arrêt est unique : son sujet n'a pas d'autre nom que son type,
 * d'où l'absence de `subjectLabel`. Un jour fermé se nomme par sa date.
 */
/** Un nombre d'exemplaires par partie du dossier. */
const dossierCopies = () =>
  payload({
    cover: count(),
    recap: count(),
    calendar: count(),
    orders: count(),
    deliveryNotes: count(),
    resupplies: count(),
    functionSheets: count(),
    // Absent des faits écrits avant la partie « récupération de contenant ».
    crates: count().optional(),
    // Absent des faits écrits avant le tableau des retraits particuliers.
    pickupTable: count().optional(),
  });

/** Qui arrête le plan, et le secours du mode manuel. */
const planArrest = () =>
  z.discriminatedUnion("mode", [
    payload({ mode: z.literal("automatic") }),
    payload({
      mode: z.literal("manual"),
      fallback: payload({
        daysBefore: z.union([z.literal(1), z.literal(0)]),
        time: clockTime(),
      }),
    }),
  ]);

const closeSettings = () =>
  payload({
    mode: z.enum(["auto", "manual"]),
    closeAt: clockTime().nullable(),
    alertAt: clockTime().nullable(),
  });

/** Une vague de production : un nom et son heure de début. */
const wave = () => payload({ label: z.string().min(1), startsAt: clockTime() });

/** Le rangement du fournil : par rayon de boutique ou par poste. */
const grouping = () => z.enum(PRODUCTION_GROUPINGS);

/**
 * Le rangement du fournil. Les champs facultatifs sont absents des faits
 * écrits avant qu'ils existent : ils valaient alors `shelf`, `quantity`,
 * `true`, `reference`, aucune partie retirée, `sheets` et `false`.
 */
const displaySettings = () =>
  payload({
    showSubcategories: z.boolean(),
    grouping: grouping().optional(),
    dossierLineOrder: z.enum(DOSSIER_LINE_ORDERS).optional(),
    dossierCalendar: z.boolean().optional(),
    dossierSheetOrder: z.enum(DOSSIER_SHEET_ORDERS).optional(),
    dossierHiddenParts: z.array(z.enum(HIDEABLE_DOSSIER_PARTS)).optional(),
    dossierPublicPickupLayout: z.enum(DOSSIER_PUBLIC_PICKUP_LAYOUTS).optional(),
    dossierDeliveryProcedure: z.boolean().optional(),
  });

/** Le niveau de suivi du fournil et sa marge, en minutes. */
const trackingSettings = () =>
  payload({ level: z.enum(PRODUCTION_TRACKING_LEVELS), marginMinutes: count() });

const closedDay = () => payload({ subjectLabel: subjectLabel(), serviceDay: day() });

/**
 * Un destinataire du dossier du jour (plan `dossier-prod-du-jour.md`, E2),
 * nommé « Prénom Nom » au moment du geste. Son adresse n'y est PAS : le
 * journal n'écrit aucun e-mail (`closure.spec.ts`). `staffUserId` dit si
 * c'était une fiche du personnel.
 */
const dossierRecipient = () =>
  payload({
    subjectLabel: subjectLabel(),
    kind: z.enum(["staff", "external"]),
    staffUserId: z.string().nullable(),
  });

/** Un raccourci du fournil : son nom, son produit, ses pièces. */
const batchShortcutFields = () => ({
  subjectLabel: subjectLabel(),
  sku: z.string().min(1),
  label: z.string().min(1),
  pieces: count(),
});

const batchShortcut = () => payload(batchShortcutFields());

export const PRODUCTION_SETTINGS_FACTS = {
  /**
   * Le mode ou une heure a changé. `before` est le réglage en vigueur, défaut compris.
   * Retiré le 2026-10-21 : l'arrêt du plan suit l'heure limite générale, il
   * n'a plus de mode ni d'heure à lui (`fournil/arret-du-plan.md`
   * §5). Les lignes écrites avant restent lisibles.
   */
  "production_settings.close_changed": retired(
    payload({ before: closeSettings(), after: closeSettings() }),
  ),
  /**
   * L'arrêt du plan, automatique ou manuel : l'état posé et celui qu'il
   * remplace, défaut compris. Un réglage unique, sans `subjectLabel`.
   */
  "production_plan_arrest_setting.updated": fact(
    payload({ arrest: planArrest(), previous: planArrest() }),
  ),
  /**
   * Où le contrôle qualité se rend (Réglages › Commandes, décision de Hugo,
   * 2026-10-26) : l'état posé et celui qu'il remplace, défauts compris. Un
   * réglage unique, sans `subjectLabel`.
   */
  "production_quality_settings.updated": fact(
    payload({
      lineChecks: z.boolean(),
      orderChecks: z.boolean(),
      previous: payload({ lineChecks: z.boolean(), orderChecks: z.boolean() }),
    }),
  ),
  /**
   * Les tranches de production (Réglages › Production, plan
   * `fournil/le-previsionnel.md`, T1, 2026-10-28) : l'état posé
   * et celui qu'il remplace, défauts compris. Un réglage unique, sans
   * `subjectLabel`.
   */
  "production_tranche_settings.updated": fact(
    payload({
      mode: z.enum(["fixed", "computed", "waves"]),
      fixedTranches: z.array(clockTime()),
      // Absent des faits écrits avant les vagues.
      waves: z.array(wave()).optional(),
      previous: payload({
        mode: z.enum(["fixed", "computed", "waves"]),
        fixedTranches: z.array(clockTime()),
        waves: z.array(wave()).optional(),
      }),
    }),
  ),
  /**
   * Le rangement du fournil : sous-catégories, rayon ou poste
   * (`documentation/fournil/les-postes-du-fournil.md`), ordre des produits et
   * pages « par tranche horaire » du dossier. L'état posé et celui qu'il
   * remplace, défauts compris. Un réglage unique, sans `subjectLabel`.
   */
  "production_display_settings.updated": fact(
    payload({ ...displaySettings().shape, previous: displaySettings() }),
  ),
  /**
   * Les exemplaires du dossier du jour (Réglages › Production, 2026-11-29) :
   * combien de fois chaque document d'une partie sort, l'état posé et celui
   * qu'il remplace, défauts compris. Un réglage unique, sans `subjectLabel`.
   */
  "production_dossier_copy_settings.updated": fact(
    payload({ ...dossierCopies().shape, previous: dossierCopies() }),
  ),
  /**
   * Le niveau de suivi du fournil et sa marge (
   * `documentation/fournil/les-niveaux-de-suivi.md`) : l'état posé et
   * celui qu'il remplace, défaut compris. Il vaut à partir de la prochaine
   * journée arrêtée. Un réglage unique, sans `subjectLabel`.
   */
  "production_tracking_settings.updated": fact(
    payload({ ...trackingSettings().shape, previous: trackingSettings() }),
  ),
  /**
   * Un raccourci du fournil (plan `fournil/la-fiche-d-atelier.md`,
   * S1, 2026-10-28) : pour un produit, un nom et un nombre de pièces. Nommé
   * « 1 plaque (VIE-001) » — le nom et le SKU produit.
   */
  "production_batch_shortcut.created": fact(batchShortcut()),
  /** Son nom ou ses pièces ont changé ; `previous` dit ce qu'ils étaient. */
  "production_batch_shortcut.updated": fact(
    payload({
      ...batchShortcutFields(),
      previous: payload({ label: z.string(), pieces: count() }),
    }),
  ),
  /** Il est retiré — la ligne s'archive, elle ne s'efface pas. */
  "production_batch_shortcut.removed": fact(batchShortcut()),
  /** Un jour où le fournil ne produit pas. */
  "production_closed_day.added": fact(closedDay()),
  /** Ce jour redevient un jour de production. */
  "production_closed_day.removed": fact(closedDay()),
  /** Une personne recevra le dossier du jour à chaque arrêt du plan. */
  "production_dossier_recipient.added": fact(dossierRecipient()),
  /** Elle ne le recevra plus. */
  "production_dossier_recipient.removed": fact(dossierRecipient()),
  /**
   * Le dossier du jour est parti (plan `dossier-prod-du-jour.md`, E3) : à la
   * clôture, ou complété après un retirage. Des comptes seulement — aucune
   * adresse ni aucun nom de destinataire : les échecs se nomment dans la
   * cloche, pas au journal. L'auteur est le système.
   */
  "production_day.dossier_sent": fact(
    payload({
      subjectLabel: subjectLabel(),
      serviceDay: day(),
      sent: count(),
      failed: count(),
      completed: z.boolean(),
    }),
  ),
  /**
   * Le staff a renvoyé le dossier de la version courante du plan
   * (`les-versions-du-plan.md`) — à une personne, ou à tous ceux qui
   * n'étaient pas à jour. Des comptes seulement : `requested` est le nombre de
   * demandes passées à la boîte d'envoi, aucune adresse ni aucun nom.
   */
  "production_day.dossier_resent": fact(
    payload({
      subjectLabel: subjectLabel(),
      serviceDay: day(),
      version: count(),
      requested: count(),
    }),
  ),
} as const;
