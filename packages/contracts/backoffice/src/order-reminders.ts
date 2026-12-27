import type { CompanyMemberRole, CompanyStatus, OrderOrigin } from "@lfd/contracts";

import type { CompanyContactMode } from "./company-contact-note.js";

/** Le dernier contact noté avec un client, tel que la liste des relances le lit. */
export interface OrderReminderContactView {
  /** Le fait noté au journal : ce que l'annulation désigne. */
  readonly contactId: string;
  /**
   * L'instant à partir duquel une commande compte comme venue après le
   * contact : celui de la note, ou le début du jour dit si elle a été notée
   * après coup.
   */
  readonly at: string;
  /** Le jour de l'échange, `AAAA-MM-JJ`. */
  readonly day: string;
  readonly mode: CompanyContactMode;
  /** Qui l'a noté, sous son nom du moment ; `null` si le journal ne le sait pas. */
  readonly by: string | null;
  readonly note: string | null;
}

/** La première commande passée après le dernier contact, encore vivante. */
export interface OrderAfterContactView {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly placedAt: string;
  /** Le jour servi, `AAAA-MM-JJ` ; `null` si la commande n'en porte pas. */
  readonly serviceDay: string | null;
  /** Par l'équipe (`back_office`), par le client, ou par son panier récurrent. */
  readonly origin: OrderOrigin;
  /** Le sous-compte qui l'a passée ; `null` : le client contacté lui-même. */
  readonly subAccountName: string | null;
  /** Combien de ses sous-comptes ont commandé depuis le contact. */
  readonly subAccountsSince: number;
}

/**
 * Une commande attendue pour le jour, pas encore passée : par un panier
 * récurrent (`basket`) ou par le planificateur du client (`planner`).
 *
 * `expected` se passera d'elle-même ; `incomplete` attend que le client choisisse
 * son mode et son heure ; `refused` et `missed` n'ont pas donné de commande.
 */
export interface ExpectedOrderView {
  readonly source: "basket" | "planner";
  readonly state: "expected" | "incomplete" | "refused" | "missed";
  /** La phrase du refus ; `null` sans refus. */
  readonly reason: string | null;
}

/** La dernière commande d'un compte, avec de quoi l'ouvrir. */
export interface ReminderLastOrderView {
  readonly orderId: string;
  readonly orderNumber: string;
  /** Le total HT commandé, en centimes ; `null` : commande interne, sans montant. */
  readonly pretaxCents: number | null;
  /** C'est aussi sa première : il n'en a pas passé d'autre, offertes à part. */
  readonly isFirst: boolean;
}

/** Ce que les sous-comptes d'un compte principal ont commandé. */
export interface ReminderSubAccountsView {
  readonly count: number;
  /** Combien d'entre eux ont une commande pour le jour demandé. */
  readonly orderedForDay: number;
  /** L'instant de leur dernière commande ; `null` : aucun n'a jamais commandé. */
  readonly lastOrderAt: string | null;
}

/** Quelqu'un à joindre chez le client. */
export interface ReminderPersonView {
  /** `null` : le détenteur, qui n'est pas une ligne du carnet. */
  readonly contactId: string | null;
  readonly name: string;
  /** `null` : rôle à préciser. */
  readonly role: CompanyMemberRole | null;
  readonly fonction: string;
  readonly email: string;
  readonly phone: string;
}

/** Un client ou un sous-compte, et où il en est de ses commandes. */
export interface OrderReminderRowView {
  readonly companyId: string;
  readonly reference: string;
  readonly name: string;
  readonly status: CompanyStatus;
  /** Le compte principal d'un sous-compte. */
  readonly parent: { readonly id: string; readonly name: string } | null;
  readonly contactName: string;
  /** Vide : aucun numéro sur la fiche. */
  readonly contactPhone: string;
  /** Le rôle de la personne à appeler ; `null` : la fiche n'a pas de détenteur. */
  readonly contactRole: CompanyMemberRole | null;
  /** Tous ses contacts, le détenteur en tête. */
  readonly contacts: readonly ReminderPersonView[];
  /** L'instant de sa dernière commande ; `null` : il n'a jamais commandé. */
  readonly lastOrderAt: string | null;
  /**
   * L'instant de la dernière commande que l'équipe lui a OFFERTE. Une offre est
   * du démarchage : elle ne compte dans aucun autre champ de la ligne.
   */
  readonly lastOfferedAt: string | null;
  /** `null` : il n'a jamais commandé. */
  readonly lastOrder: ReminderLastOrderView | null;
  /** Il a une commande vivante, non offerte, pour le jour demandé. */
  readonly orderedForDay: boolean;
  /** Combien il en a pour ce jour. */
  readonly ordersForDay: number;
  /** `null` : rien d'attendu, ou il a déjà une commande pour ce jour. */
  readonly expectedOrder: ExpectedOrderView | null;
  /** `null` : aucun contact noté dans la fenêtre. */
  readonly lastContact: OrderReminderContactView | null;
  /** `null` : il n'est le principal d'aucun sous-compte. */
  readonly subAccounts: ReminderSubAccountsView | null;
  /**
   * La suite du dernier contact : la sienne, ou celle d'un de ses sous-comptes.
   * `null` : rien depuis, ou pas de contact.
   */
  readonly orderAfterContact: OrderAfterContactView | null;
}

/**
 * `GET /admin/order-reminders?date=` — tous les clients et sous-comptes, qui a
 * commandé pour ce jour, qui l'équipe a contacté, et ce qui en est sorti.
 */
export interface OrderRemindersView {
  /** Le jour de service visé, `AAAA-MM-JJ`. */
  readonly date: string;
  /** Aujourd'hui à Paris, à l'horloge du serveur. */
  readonly today: string;
  /** Sur combien de jours les contacts sont relus. */
  readonly contactWindowDays: number;
  /**
   * Toutes les commandes vivantes du jour, offertes, particuliers et comptes fermés
   * compris : le nombre que montre la liste des commandes.
   */
  readonly ordersForDay: number;
  /** Celles d'entre elles qui sont offertes. */
  readonly offeredOrdersForDay: number;
  readonly rows: readonly OrderReminderRowView[];
}
