/**
 * Contrat de la **fiche client, version commerciale** : ce qu'un commercial doit
 * avoir sous les yeux quand il décroche — qui est en face, ce que le compte pèse,
 * et ce qu'il peut faire dans la foulée.
 *
 * Trois blocs, et pas un de plus : l'**identité** (à qui je parle), les
 * **chiffres** (est-ce un gros compte, progresse-t-il), les **commandes
 * récentes** (de quoi il va me parler). Tout le reste est à un clic sur la fiche
 * complète — une fiche qui dit tout ne se lit pas pendant un appel.
 */
import { z } from "zod";

import type { OrderStatus } from "./order.js";
import type { SubAccountParentView } from "./sub-accounts.js";

/**
 * État commercial d'un compte. Déclaré ici parce que c'est la fiche qui le fait
 * enfin traverser la frontière — jusque-là il ne vivait qu'en base et dans un
 * type recopié côté admin.
 */
export const companyStatusSchema = z.enum([
  "pending",
  "active",
  "suspended",
  "terminated",
  "counter_opened",
]);
export type CompanyStatus = z.infer<typeof companyStatusSchema>;

/** Une commande, réduite à ce qui se lit en ligne dans une file. */
export interface CustomerOrderLine {
  readonly id: string;
  readonly orderNumber: string;
  /** Instant de la commande (ISO UTC). */
  readonly placedAt: string;
  /**
   * L'avancement, **en valeur d'enum** et non en `string`.
   *
   * Il n'a jamais rien porté d'autre — la lecture le prend dans la colonne
   * `OrderStatus` de Postgres — mais le déclarer `string` laissait l'écran
   * l'afficher tel quel, et c'est ce qu'il a fait : la carte « Dernières
   * commandes » écrivait `in_production` au commercial jusqu'au 2026-09-13.
   * Le type nommé rend `orderStatusLabel()` applicable, donc le mot français
   * obligatoire.
   */
  readonly status: OrderStatus;
  /** Total **TTC** encaissé, en centimes. */
  readonly totalCents: number;
}

/**
 * L'**évolution** des 30 derniers jours face aux 30 précédents.
 *
 * `percent` vaut `null` quand la période précédente est à zéro : on ne divise pas
 * par rien, et « +∞ % » ne dit rien à personne. La direction, elle, reste
 * lisible — passer de 0 à quelque chose, c'est monter.
 */
export interface CustomerSpendTrend {
  readonly last30Cents: number;
  readonly previous30Cents: number;
  readonly percent: number | null;
  readonly direction: "up" | "down" | "flat";
}

/** Les quatre chiffres qui disent le poids d'un compte. */
export interface CustomerStats {
  /** Tout ce que le compte a dépensé, commandes annulées exclues. */
  readonly totalSpentCents: number;
  readonly ordersCount: number;
  /** Paniers récurrents **actifs** des membres de la société. */
  readonly recurringBasketsCount: number;
  /** Panier moyen — `0` tant qu'aucune commande n'a été passée. */
  readonly averageTicketCents: number;
  readonly trend: CustomerSpendTrend;
}

/**
 * Une **interaction** avec le compte, telle que le journal l'a enregistrée.
 *
 * Le journal en est la source — on le **lit**, on ne tient pas un second
 * historique à côté, qui divergerait le jour où l'un des deux oublie un
 * événement. Mais on ne le déverse pas non plus : il est **filtré** aux
 * interactions commerciales (cf. `COMMERCIAL_TIMELINE_TYPES`). Une trace
 * technique — une reco affichée, une étape franchie — n'apprend rien avant un
 * appel et noie ce qui compte.
 */
export interface CustomerTimelineEntry {
  readonly id: string;
  /** Type du journal, ex. `order.placed` — c'est l'écran qui le met en mots. */
  readonly type: string;
  /** Instant **métier** de l'événement (ISO UTC), pas son ingestion. */
  readonly occurredAt: string;
  /** Qui l'a provoqué : `customer` · `staff` · `system`. */
  readonly actorType: string;
  /**
   * **Qui**, nommément — instantané figé au moment de l'acte. Vide pour les
   * événements antérieurs à cette trace, pour le système, et quand l'annuaire
   * ne connaissait pas l'acteur : l'écran retombe alors sur la nature (« un
   * membre du staff »), qui reste vraie, plutôt que d'inventer un nom.
   */
  readonly actorName: string;
  /**
   * Ce que l'interaction a **produit**, quand elle a produit quelque chose.
   *
   * C'est tout l'intérêt d'un historique commercial : un rendez-vous n'a pas de
   * valeur en soi, il en a par ce qui a suivi — un compte activé, une première
   * commande, un panier récurrent. On rattache donc au rendez-vous le premier
   * jalon survenu dans les jours qui suivent, avec son délai.
   *
   * `null` quand rien n'a suivi : c'est une information, pas un trou.
   */
  readonly outcome: TimelineOutcome | null;
  /**
   * Pour `company.activated` seulement : le site s'est activé **porté par son
   * principal**, sans geste « Activer ». Absent pour un clic manuel et pour un
   * fait écrit avant que le mode s'écrive. Un champ nommé plutôt que la charge
   * brute : la fiche ne sert que ce que l'écran met en mots.
   */
  readonly carriedBy?: TimelineCarrier | undefined;
}

/** Le principal qui a porté l'activation d'un site, avec son nom du moment. */
export interface TimelineCarrier {
  readonly id: string;
  readonly name: string;
}

/** Le jalon qui a suivi une interaction, et combien de jours après. */
export interface TimelineOutcome {
  /** Type du jalon (`company.activated`, `order.placed`, `subscription.created`). */
  readonly type: string;
  readonly days: number;
}

/**
 * Les types qui font un historique **commercial** : ce qui s'est joué entre eux
 * et nous. Le reste du journal (recos, étapes techniques) sert au scoring, pas à
 * préparer un appel.
 */
export const COMMERCIAL_TIMELINE_TYPES: readonly string[] = [
  "user.registered",
  "company.declared",
  "company.activated",
  // La vérification du KBIS est une DÉCISION, pas une trace technique : elle
  // ouvre (ou referme) la porte d'activation, et l'état courant n'en garde rien
  // une fois retirée. Sans elle dans l'historique, une suspension devient
  // inexplicable le lendemain.
  "company.kbis_certified",
  "company.kbis_revoked",
  // Un échange noté par l'équipe : il date la montée vers « Contactée » du
  // suivi commercial. L'historique ne sert que le type, l'instant et
  // l'auteur — la note reste au journal.
  "company.contacted",
  "company.follower_changed",
  "order.placed",
  "subscription.created",
  "appointment.requested",
  "appointment.confirmed",
  "appointment.cancelled",
  "appointment.honored",
  "appointment.no_show",
  "support.requested",
  "support.handled",
  "lead.captured",
  "lead.converted",
  "lead.lost",
];

/**
 * Les jalons qui **valent** comme conséquence d'un rendez-vous : le compte
 * s'ouvre, il commande, il s'engage dans la durée. Trois faits, pas une opinion.
 */
export const TIMELINE_OUTCOME_TYPES: readonly string[] = [
  "company.activated",
  // La vérification du KBIS est une DÉCISION, pas une trace technique : elle
  // ouvre (ou referme) la porte d'activation, et l'état courant n'en garde rien
  // une fois retirée. Sans elle dans l'historique, une suspension devient
  // inexplicable le lendemain.
  "company.kbis_certified",
  "company.kbis_revoked",
  "order.placed",
  "subscription.created",
];

/** La fiche complète rendue au commercial. */
export interface CustomerSheetView {
  readonly companyId: string;
  readonly reference: string;
  readonly raisonSociale: string;
  readonly enseigne: string;
  /** Code NAF — la **catégorie** d'activité, vide tant qu'inconnue. */
  readonly nafCode: string;
  readonly status: CompanyStatus;
  /** Inscription (création du compte) et activation commerciale, ISO UTC. */
  readonly createdAt: string;
  readonly activatedAt: string | null;
  readonly contactName: string;
  readonly contactEmail: string;
  readonly contactPhone: string;
  /**
   * Son principal, s'il est un sous-compte — `null` sinon. Porté par la fiche
   * plutôt que relu à part : l'en-tête n'a qu'une lecture (T28).
   */
  readonly parent: SubAccountParentView | null;
  readonly stats: CustomerStats;
  readonly recentOrders: readonly CustomerOrderLine[];
  /** L'historique d'interaction, du plus récent au plus ancien. */
  readonly timeline: readonly CustomerTimelineEntry[];
}

/**
 * Ce que le commercial peut faire de l'**état** du compte depuis sa fiche.
 *
 * `suspend` met en pause (le compte existe, il n'achète plus) ; `terminate`
 * résilie (état terminal) ; `reactivate` ramène un compte suspendu à l'actif —
 * une résiliation, elle, ne se défait pas : on rouvre un compte, on ne
 * ressuscite pas l'ancien.
 */
export const companyStatusActionSchema = z.enum(["suspend", "reactivate", "terminate"]);
export type CompanyStatusAction = z.infer<typeof companyStatusActionSchema>;

const REASON_MAX = 200;

/**
 * Suspendre ou résilier **exige un motif** : ce sont les deux gestes qu'on
 * relira dans six mois en se demandant pourquoi, et un motif qu'on ne demande
 * pas au moment du geste ne se retrouve jamais après coup.
 */
export const companyStatusPayloadSchema = z
  .object({
    action: companyStatusActionSchema,
    reason: z.string().trim().max(REASON_MAX, "motif trop long").default(""),
  })
  .superRefine((value, ctx) => {
    if (value.action !== "reactivate" && value.reason === "") {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "un motif est attendu" });
    }
  });
export type CompanyStatusPayload = z.infer<typeof companyStatusPayloadSchema>;

/**
 * « Supprimer le compte » (suppression douce : rien n'est effacé) : le motif, obligatoire. L'écran le
 * choisit dans une courte liste (« Doublon », « Créé par erreur ») ou le
 * saisit (« Autre ») ; le domaine refuse un motif vide ou trop long.
 */
export const deleteCompanyPayloadSchema = z.object({ reason: z.string() });
export type DeleteCompanyPayload = z.infer<typeof deleteCompanyPayloadSchema>;
