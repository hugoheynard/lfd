import type { ContentLocale } from "@lfd/contracts";

/**
 * **La soirée**, telle qu'un e-mail de Folie Event la situe
 * (`documentation/folie-event/plan-e2.md`, § 6) : la copie que le billet a
 * gardée à son émission (§ 5.6), jamais la fiche relue — corriger la fiche
 * ensuite ne change pas ce qu'on a promis.
 */
export interface FolieEventOccasion {
  /** Le titre, déjà dans la langue du destinataire. */
  readonly eventTitle: string;
  /** Le début de la séance, en ISO 8601 ; l'e-mail l'écrit à l'heure de Paris. */
  readonly startsAt: string;
  /** `null` : la ligne « où » manque. */
  readonly venueName: string | null;
}

/** Un billet dans un e-mail : son QR, son tarif, son code en clair. */
export interface FolieEventMailTicket {
  /** Le code court, celui qui se dicte à la porte. */
  readonly code: string;
  /** Le nom du tarif, dans la langue du destinataire. */
  readonly ticketTypeName: string;
  /** Le jeton signé que le QR porte (Ed25519, `plan-e2.md`, § 5.4). */
  readonly qr: string;
}

/**
 * **Vos billets** (`folie-event.tickets`) : une inscription émise, un achat
 * payé, ou le renvoi demandé par l'équipe. Un QR par billet valide.
 */
export interface FolieEventTicketsMailData extends FolieEventOccasion {
  /** La société qui organise, telle que le billet l'imprime. */
  readonly organizer: string;
  readonly tickets: readonly FolieEventMailTicket[];
  /** Le lien « mes billets », jeton compris ; vide : pas de bouton. */
  readonly ticketsUrl: string;
  /** Un achat payé ? L'introduction remercie ; aucune coordonnée bancaire n'y figure jamais. */
  readonly paid: boolean;
  /** Le texte accepté à l'achat ou à l'inscription, dans sa version ; vide ou absent : rien à citer. */
  readonly termsUrl?: string | undefined;
  readonly locale: ContentLocale;
}

/** **Vous avez déjà vos billets** (`folie-event.already-registered`). */
export interface FolieEventAlreadyRegisteredMailData extends FolieEventOccasion {
  /** Le lien de l'inscription qui tient déjà les billets ; vide : pas de bouton. */
  readonly ticketsUrl: string;
  readonly locale: ContentLocale;
}

/** Une soirée à venir dans « retrouver mes billets ». */
export interface FolieEventTicketLink {
  readonly eventTitle: string;
  readonly startsAt: string;
  readonly ticketsUrl: string;
}

/** **Retrouver mes billets** (`folie-event.ticket-links`). */
export interface FolieEventTicketLinksMailData {
  readonly links: readonly FolieEventTicketLink[];
  readonly locale: ContentLocale;
}

/** **C'est demain** (`folie-event.reminder`). */
export interface FolieEventReminderMailData extends FolieEventOccasion {
  readonly ticketsUrl: string;
  readonly locale: ContentLocale;
}

/** **Un billet annulé** (`folie-event.ticket-cancelled`). */
export interface FolieEventTicketCancelledMailData extends FolieEventOccasion {
  readonly code: string;
  /** `holder` : rendu par son porteur ; `team` : annulé par l'équipe. */
  readonly by: "holder" | "team";
  /** Un billet payé : la phrase du remboursement, sans coordonnées. */
  readonly paid: boolean;
  readonly locale: ContentLocale;
}

/** **La soirée est annulée** (`folie-event.event-cancelled`). */
export interface FolieEventEventCancelledMailData extends FolieEventOccasion {
  readonly paid: boolean;
  readonly locale: ContentLocale;
}

/**
 * **La séance est reportée** (`folie-event.session-rescheduled`) : la nouvelle
 * date (l'occasion), celle d'avant, et un QR par billet réémis. Aucun billet :
 * la personne les a payés puis donnés, et n'apprend que la date et son droit.
 */
export interface FolieEventSessionRescheduledMailData extends FolieEventOccasion {
  /** Le début de la séance d'avant, en ISO 8601. */
  readonly previousStartsAt: string;
  readonly organizer: string;
  readonly tickets: readonly FolieEventMailTicket[];
  readonly ticketsUrl: string;
  /**
   * Le dernier jour (`AAAA-MM-JJ`, à Paris) où le remboursement se demande —
   * la veille de la nouvelle date ; `null` : des billets non payés, la phrase manque.
   */
  readonly refundUntil: string | null;
  readonly locale: ContentLocale;
}

/** **Un billet offert** (`folie-event.offered`) — un e-mail par billet. */
export interface FolieEventOfferedMailData extends FolieEventOccasion {
  readonly organizer: string;
  readonly ticket: FolieEventMailTicket;
  readonly ticketsUrl: string;
  readonly locale: ContentLocale;
}

/**
 * **Un billet à accepter** (`folie-event.transfer-offered`) : quelqu'un donne
 * son billet au destinataire. Ni code ni QR : le billet reste au donneur tant
 * que l'offre n'est pas acceptée (`documentation/folie-event/plan-e6.md`, § 5).
 */
export interface FolieEventTransferOfferedMailData extends FolieEventOccasion {
  /** Le nom de qui donne le billet. */
  readonly giverName: string;
  readonly organizer: string;
  /** Le nom du tarif, dans la langue du destinataire. */
  readonly ticketTypeName: string;
  /** Le lien d'acceptation, secret compris ; vide : pas de bouton. */
  readonly acceptUrl: string;
  /** Un billet payé : la phrase qui dit qui serait remboursé. */
  readonly paid: boolean;
  readonly locale: ContentLocale;
}

/**
 * **Le billet donné est parti** (`folie-event.transfer-accepted`), au donneur :
 * l'ancien code, qui n'entre plus. Rien du billet neuf n'y figure.
 */
export interface FolieEventTransferAcceptedMailData extends FolieEventOccasion {
  /** Le nom de qui a accepté le billet. */
  readonly recipientName: string;
  /** Le code de l'ancien billet, celui du donneur. */
  readonly code: string;
  readonly locale: ContentLocale;
}

/**
 * **Le billet mis en vente est vendu** (`folie-event.ticket-resold`), au
 * vendeur : son code, qui n'entre plus, et ce qui lui est rendu. Rien de
 * l'acheteur ni de la carte n'y figure (`documentation/folie-event/plan-e6.md`,
 * § 6.5).
 */
export interface FolieEventTicketResoldMailData extends FolieEventOccasion {
  /** Le code du billet vendu, celui du vendeur. */
  readonly code: string;
  /** Ce que le vendeur reçoit, en centimes. */
  readonly refundCents: number;
  readonly locale: ContentLocale;
}

/**
 * **Un message de l'équipe** (`folie-event.team-message`) à qui tient un billet
 * d'une séance (`documentation/folie-event/plan-outils-equipe.md`, § 7). L'objet
 * et le corps sont du texte, écrits par une personne : jamais une mise en forme.
 */
export interface FolieEventTeamMessageMailData extends FolieEventOccasion {
  readonly title: string;
  readonly message: string;
  /** « Mes billets » ; vide sur un essai, qui ne tient aucun billet. */
  readonly ticketsUrl: string;
  readonly locale: ContentLocale;
}
