/**
 * Les textes des **e-mails de Folie Event** (`documentation/folie-event/plan-e2.md`,
 * § 6) — le public d'un événement : ses billets, ses liens, le rappel de la
 * veille, et ce qui s'annule. Section par clé du registre (`B2bMails`).
 *
 * `{event}` est le titre de la soirée, dans la langue du destinataire.
 */

/** Les libellés de la soirée, communs aux e-mails qui la situent. */
interface OccasionLabels {
  /** L'intitulé de la ligne « quand ». */
  readonly whenLabel: string;
  /** L'intitulé de la ligne « où » ; la ligne manque sans lieu. */
  readonly whereLabel: string;
}

/** **Vos billets** — une inscription, un achat, ou un renvoi par l'équipe. */
export interface FolieEventTicketsCopy extends OccasionLabels {
  /** Le sous-titre du bandeau d'en-tête, sous l'enseigne — rendu en capitales. */
  readonly kicker: string;
  /** Objet du message. `{event}`. */
  readonly subject: string;
  readonly title: string;
  /** Une inscription gratuite, ou un renvoi de ses billets. */
  readonly intro: string;
  /** Un achat payé. Jamais de coordonnées bancaires : le paiement est fait. */
  readonly introPaid: string;
  /** Où relire les conditions acceptées ; la ligne manque quand rien n'a été accepté. `{link}`. */
  readonly acceptedTerms: string;
  /** L'intitulé de la ligne de l'organisateur. */
  readonly organizerLabel: string;
  /** Le texte de remplacement du QR d'un billet. `{code}`. */
  readonly qrAlt: string;
  /** La légende sous le QR : le tarif, puis le code en clair. `{tariff}`, `{code}`. */
  readonly qrCaption: string;
  readonly cta: string;
  readonly footer: string;
}

/** **Vous avez déjà vos billets** — une adresse au maximum redemande. */
export interface FolieEventAlreadyRegisteredCopy extends OccasionLabels {
  readonly kicker: string;
  /** Objet du message. `{event}`. */
  readonly subject: string;
  readonly title: string;
  readonly intro: string;
  readonly cta: string;
  readonly footer: string;
}

/** **Retrouver mes billets** — les liens des inscriptions à venir d'une adresse. */
export interface FolieEventTicketLinksCopy {
  readonly kicker: string;
  readonly subject: string;
  readonly title: string;
  readonly intro: string;
  /** Une soirée de la liste. `{event}`, `{starts}`, `{link}`. */
  readonly line: string;
  readonly footer: string;
}

/** **C'est demain** — le rappel de la veille. */
export interface FolieEventReminderCopy extends OccasionLabels {
  readonly kicker: string;
  /** Objet du message. `{event}`. */
  readonly subject: string;
  readonly title: string;
  readonly intro: string;
  readonly cta: string;
  readonly footer: string;
}

/** **Un billet annulé** — rendu par son porteur, ou annulé par l'équipe. */
export interface FolieEventTicketCancelledCopy extends OccasionLabels {
  readonly kicker: string;
  /** Objet du message. `{event}`. */
  readonly subject: string;
  readonly title: string;
  /** Le porteur l'a rendu : la place revient à la vente. */
  readonly introByHolder: string;
  /** L'équipe l'a annulé. */
  readonly introByTeam: string;
  /** Un billet payé annulé par l'équipe : le remboursement suit, sans coordonnées. */
  readonly refund: string;
  /** L'intitulé de la ligne du code du billet. */
  readonly codeLabel: string;
  readonly footer: string;
}

/** **La soirée est annulée** — un e-mail par inscription, achat ou billet offert. */
export interface FolieEventEventCancelledCopy extends OccasionLabels {
  readonly kicker: string;
  /** Objet du message. `{event}`. */
  readonly subject: string;
  readonly title: string;
  readonly intro: string;
  /** Des billets payés : le remboursement suit, sans coordonnées. */
  readonly refund: string;
  readonly footer: string;
}

/**
 * **La séance est reportée** (`plan-e5.md`, § 6.3) — un e-mail par
 * inscription, achat ou billet offert : la nouvelle date, les billets neufs
 * (les anciens ne passent plus la porte) et, payés, jusqu'à quand demander le
 * remboursement.
 */
export interface FolieEventSessionRescheduledCopy extends OccasionLabels {
  readonly kicker: string;
  /** Objet du message. `{event}`. */
  readonly subject: string;
  readonly title: string;
  /** La date d'avant. `{formerly}`. */
  readonly intro: string;
  /** À qui a payé des billets donnés depuis : il n'en tient plus aucun. `{formerly}`. */
  readonly introGiven: string;
  /** Des billets payés : le remboursement se demande par le lien. `{until}`, le dernier jour. */
  readonly refund: string;
  readonly organizerLabel: string;
  /** Le texte de remplacement du QR. `{code}`. */
  readonly qrAlt: string;
  /** La légende sous le QR. `{tariff}`, `{code}`. */
  readonly qrCaption: string;
  readonly cta: string;
  readonly footer: string;
}

/** **Un billet offert** — par l'équipe, invitation comprise. */
export interface FolieEventOfferedCopy extends OccasionLabels {
  readonly kicker: string;
  /** Objet du message. `{event}`. */
  readonly subject: string;
  readonly title: string;
  readonly intro: string;
  /** L'intitulé de la ligne de l'organisateur. */
  readonly organizerLabel: string;
  /** Le texte de remplacement du QR. `{code}`. */
  readonly qrAlt: string;
  /** La légende sous le QR. `{tariff}`, `{code}`. */
  readonly qrCaption: string;
  readonly cta: string;
  readonly footer: string;
}

/** **Un billet à accepter** — un porteur donne son billet à quelqu'un. */
export interface FolieEventTransferOfferedCopy extends OccasionLabels {
  readonly kicker: string;
  /** Objet du message. `{giver}`, `{event}`. */
  readonly subject: string;
  readonly title: string;
  /** Qui donne, et que le billet lui reste tant qu'il n'est pas accepté. `{giver}`. */
  readonly intro: string;
  /** Un billet payé : une soirée annulée rembourse qui a payé. `{giver}`. */
  readonly refund: string;
  /** L'intitulé de la ligne du tarif. */
  readonly tariffLabel: string;
  /** L'intitulé de la ligne de l'organisateur. */
  readonly organizerLabel: string;
  readonly cta: string;
  readonly footer: string;
}

/** **Le billet donné est parti** — au donneur, une fois l'offre acceptée. */
export interface FolieEventTransferAcceptedCopy extends OccasionLabels {
  readonly kicker: string;
  /** Objet du message. `{recipient}`. */
  readonly subject: string;
  readonly title: string;
  /** L'ancien billet n'entre plus. `{code}`, `{recipient}`. */
  readonly intro: string;
  readonly footer: string;
}

/** **Le billet mis en vente est vendu** — au vendeur, son remboursement demandé. */
export interface FolieEventTicketResoldCopy extends OccasionLabels {
  readonly kicker: string;
  /** Objet du message. `{event}`. */
  readonly subject: string;
  readonly title: string;
  /** Le billet vendu n'entre plus. `{code}`. */
  readonly intro: string;
  /** Ce qui est rendu sur la carte, sans délai promis. `{amount}`. */
  readonly refund: string;
  /** Les autres billets du vendeur restent valables. */
  readonly others: string;
  readonly footer: string;
}

/** **Un message de l'équipe** aux inscrits d'une séance ; l'objet et le corps sont écrits par elle. */
export interface FolieEventTeamMessageCopy extends OccasionLabels {
  readonly kicker: string;
  /** Objet du message. `{title}`, `{event}`. */
  readonly subject: string;
  /** L'objet que l'équipe a écrit. `{title}`. */
  readonly title: string;
  /** Ce que l'équipe a écrit. `{message}`. */
  readonly message: string;
  readonly cta: string;
  /** Pourquoi la personne reçoit cet e-mail. */
  readonly footer: string;
}

/** La famille « Folie Event », une section par clé du registre. */
export interface FolieEventMailsCopy {
  readonly "folie-event.tickets": FolieEventTicketsCopy;
  readonly "folie-event.already-registered": FolieEventAlreadyRegisteredCopy;
  readonly "folie-event.ticket-links": FolieEventTicketLinksCopy;
  readonly "folie-event.reminder": FolieEventReminderCopy;
  readonly "folie-event.ticket-cancelled": FolieEventTicketCancelledCopy;
  readonly "folie-event.event-cancelled": FolieEventEventCancelledCopy;
  readonly "folie-event.session-rescheduled": FolieEventSessionRescheduledCopy;
  readonly "folie-event.offered": FolieEventOfferedCopy;
  readonly "folie-event.transfer-offered": FolieEventTransferOfferedCopy;
  readonly "folie-event.transfer-accepted": FolieEventTransferAcceptedCopy;
  readonly "folie-event.ticket-resold": FolieEventTicketResoldCopy;
  readonly "folie-event.team-message": FolieEventTeamMessageCopy;
}
