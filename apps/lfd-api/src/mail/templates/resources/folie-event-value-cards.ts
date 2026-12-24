import { SAME_SENSE, type MailValueCards } from "./mail-value-card.types.js";

/**
 * **Les fiches des valeurs des e-mails de Folie Event**
 * (`documentation/folie-event/plan-e2.md`, § 6) : la soirée et ses billets,
 * tels que le billet les a copiés à son émission.
 */
export const FOLIE_EVENT_VALUE_CARDS: Pick<
  MailValueCards,
  | "event"
  | "starts"
  | "code"
  | "tariff"
  | "link"
  | "formerly"
  | "until"
  | "giver"
  | "recipient"
  | "message"
> = {
  event: {
    label: "Titre de la soirée",
    description:
      "Le titre de la soirée, dans la langue de la personne, tel que le billet l'a copié.",
    example: "EXEMPLE — Nuit blanche",
    senses: {
      "folie-event.tickets": SAME_SENSE,
      "folie-event.already-registered": SAME_SENSE,
      "folie-event.ticket-links": SAME_SENSE,
      "folie-event.reminder": SAME_SENSE,
      "folie-event.ticket-cancelled": SAME_SENSE,
      "folie-event.event-cancelled": SAME_SENSE,
      "folie-event.session-rescheduled": SAME_SENSE,
      "folie-event.offered": SAME_SENSE,
      "folie-event.transfer-offered": SAME_SENSE,
      "folie-event.ticket-resold": SAME_SENSE,
      "folie-event.team-message": SAME_SENSE,
    },
  },
  starts: {
    label: "Début de la soirée",
    description: "Le jour et l'heure du début de la séance, à l'heure de Paris.",
    example: "samedi 13 mars à 21:00",
  },
  code: {
    label: "Code du billet",
    description: "Les huit caractères du billet, ceux qui se dictent à la porte. Il n'ouvre rien.",
    example: "EXEMPLE1",
    senses: {
      "folie-event.tickets": SAME_SENSE,
      "folie-event.session-rescheduled": SAME_SENSE,
      "folie-event.offered": SAME_SENSE,
      "folie-event.transfer-accepted": SAME_SENSE,
      "folie-event.ticket-resold": SAME_SENSE,
    },
  },
  tariff: {
    label: "Tarif du billet",
    description: "Le nom du tarif du billet, dans la langue de la personne.",
    example: "Entrée",
    senses: {
      "folie-event.tickets": SAME_SENSE,
      "folie-event.session-rescheduled": SAME_SENSE,
      "folie-event.offered": SAME_SENSE,
    },
  },
  link: {
    label: "Lien des billets",
    description: "Le lien « mes billets » d'une soirée, jeton compris.",
    example: "https://exemple.invalid/billets#EXEMPLE",
    senses: {
      "folie-event.tickets": {
        label: "Conditions acceptées",
        description: "Le lien vers la version des conditions que l'acheteur a acceptée.",
        example: "https://exemple.invalid/textes/EXEMPLE",
      },
      "folie-event.ticket-links": SAME_SENSE,
    },
  },
  formerly: {
    label: "Date d'avant le report",
    description: "Le jour et l'heure où la séance devait avoir lieu, à l'heure de Paris.",
    example: "samedi 6 mars à 21:00",
  },
  until: {
    label: "Dernier jour du remboursement",
    description: "La veille de la nouvelle date : le dernier jour où le remboursement se demande.",
    example: "vendredi 12 mars",
  },
  message: {
    label: "Ce que l'équipe a écrit",
    description: "Le corps du message, tel que l'équipe l'a écrit aux inscrits : du texte simple.",
    example: "EXEMPLE — Les portes ouvrent une heure plus tôt que prévu.",
  },
  giver: {
    label: "Qui donne le billet",
    description: "Le nom de la personne qui donne son billet.",
    example: "EXEMPLE — Jeanne Martin",
  },
  recipient: {
    label: "Qui reçoit le billet",
    description: "Le nom de la personne qui a accepté le billet donné.",
    example: "EXEMPLE — Paul Durand",
  },
};
