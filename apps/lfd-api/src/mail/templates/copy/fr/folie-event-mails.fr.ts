import type { FolieEventMailsCopy } from "../model/folie-event-mails.model.js";

/** La famille « Folie Event », en français — la langue de référence. */
export const FOLIE_EVENT_MAILS_FR: FolieEventMailsCopy = {
  "folie-event.tickets": {
    kicker: "Vos billets",
    subject: "{event} : vos billets",
    title: "Vos billets sont prêts.",
    intro:
      "Bonjour,\n\nVoici vos billets : un QR par place, à montrer à l'entrée sur votre téléphone ou imprimé.",
    introPaid:
      "Bonjour,\n\nMerci pour votre achat. Voici vos billets : un QR par place, à montrer à l'entrée sur votre téléphone ou imprimé.",
    acceptedTerms: "Les conditions que vous avez acceptées : {link}",
    whenLabel: "Quand",
    whereLabel: "Où",
    organizerLabel: "Organisateur",
    qrAlt: "Billet {code}",
    qrCaption: "{tariff}\n{code}",
    cta: "Voir mes billets",
    footer: "Ce lien ouvre vos billets : ne le transférez qu'aux personnes qui viennent avec vous.",
  },
  "folie-event.already-registered": {
    kicker: "Vos billets",
    subject: "{event} : vous avez déjà vos billets",
    title: "Vous avez déjà vos billets.",
    intro:
      "Bonjour,\n\nCette adresse a déjà le nombre de billets permis pour cette soirée. Vos billets restent valables : vous les retrouvez par le lien ci-dessous.",
    whenLabel: "Quand",
    whereLabel: "Où",
    cta: "Voir mes billets",
    footer: "Vous n'avez rien demandé ? Vous pouvez ignorer cet e-mail.",
  },
  "folie-event.ticket-links": {
    kicker: "Vos billets",
    subject: "Les liens de vos billets",
    title: "Retrouvez vos billets.",
    intro: "Bonjour,\n\nVoici les liens de vos billets pour les soirées à venir :",
    line: "{event} — {starts}\n{link}",
    footer: "Vous n'avez rien demandé ? Vous pouvez ignorer cet e-mail.",
  },
  "folie-event.reminder": {
    kicker: "C'est demain",
    subject: "{event} : c'est demain",
    title: "On se voit demain.",
    intro: "Bonjour,\n\nPetit rappel : votre soirée approche. Gardez vos billets à portée de main.",
    whenLabel: "Quand",
    whereLabel: "Où",
    cta: "Voir mes billets",
    footer:
      "Vous ne venez plus ? Rendez votre billet depuis le lien : la place reviendra à quelqu'un.",
  },
  "folie-event.ticket-cancelled": {
    kicker: "Billet annulé",
    subject: "{event} : un billet annulé",
    title: "Un billet est annulé.",
    introByHolder: "Bonjour,\n\nVous avez rendu ce billet : sa place revient à la vente.",
    introByTeam:
      "Bonjour,\n\nL'équipe de la soirée a annulé ce billet : il ne permet plus d'entrer.",
    refund:
      "Ce billet était payé : nous revenons vers vous pour son remboursement. Vous n'avez rien à faire.",
    whenLabel: "Quand",
    whereLabel: "Où",
    codeLabel: "Billet",
    footer: "Une question ? Répondez simplement à cet e-mail.",
  },
  "folie-event.event-cancelled": {
    kicker: "Soirée annulée",
    subject: "{event} : la soirée est annulée",
    title: "La soirée est annulée.",
    intro:
      "Bonjour,\n\nNous sommes désolés : cette soirée n'aura pas lieu. Vos billets sont annulés.",
    refund: "Vos billets étaient payés : leur remboursement suit. Vous n'avez rien à faire.",
    whenLabel: "Prévue le",
    whereLabel: "Où",
    footer: "Une question ? Répondez simplement à cet e-mail.",
  },
  "folie-event.session-rescheduled": {
    kicker: "Nouvelle date",
    subject: "{event} : la séance est reportée",
    title: "La séance est reportée.",
    intro:
      "Bonjour,\n\nLa séance prévue le {formerly} est reportée. Vos places suivent : voici vos nouveaux billets. Les anciens ne permettent plus d'entrer.",
    introGiven:
      "Bonjour,\n\nLa séance prévue le {formerly} est reportée. Vous aviez donné votre billet : la personne qui l'a reçu a son nouveau billet, et vous n'avez rien à faire.",
    refund:
      "La nouvelle date ne vous convient pas ? Demandez le remboursement de vos billets depuis le lien ci-dessous, jusqu'au {until} inclus.",
    whenLabel: "Nouvelle date",
    whereLabel: "Où",
    organizerLabel: "Organisateur",
    qrAlt: "Billet {code}",
    qrCaption: "{tariff}\n{code}",
    cta: "Voir mes billets",
    footer: "Une question ? Répondez simplement à cet e-mail.",
  },
  "folie-event.offered": {
    kicker: "Invitation",
    subject: "{event} : votre invitation",
    title: "Vous êtes invité.",
    intro:
      "Bonjour,\n\nL'équipe de la soirée vous offre ce billet. Montrez son QR à l'entrée, sur votre téléphone ou imprimé.",
    whenLabel: "Quand",
    whereLabel: "Où",
    organizerLabel: "Organisateur",
    qrAlt: "Billet {code}",
    qrCaption: "{tariff}\n{code}",
    cta: "Voir mon billet",
    footer: "Ce lien ouvre votre billet : ne le transférez pas.",
  },
  "folie-event.transfer-offered": {
    kicker: "Un billet pour vous",
    subject: "{giver} vous donne un billet pour {event}",
    title: "On vous donne un billet.",
    intro:
      "Bonjour,\n\n{giver} vous donne un billet. Acceptez-le pour recevoir votre QR code. Tant que vous ne l'avez pas accepté, le billet reste à {giver}.",
    refund: "Si la soirée est annulée, c'est {giver}, qui a payé ce billet, qui sera remboursé.",
    whenLabel: "Quand",
    whereLabel: "Où",
    tariffLabel: "Tarif",
    organizerLabel: "Organisateur",
    cta: "Recevoir mon billet",
    footer: "Vous n'attendiez rien ? Ignorez cet e-mail.",
  },
  "folie-event.transfer-accepted": {
    kicker: "Billet donné",
    subject: "{recipient} a accepté votre billet",
    title: "Votre billet a été accepté.",
    intro: "Bonjour,\n\nVotre billet {code} ne permet plus d'entrer : {recipient} a reçu le sien.",
    whenLabel: "Quand",
    whereLabel: "Où",
    footer: "Une question ? Répondez simplement à cet e-mail.",
  },
  "folie-event.ticket-resold": {
    kicker: "Billet vendu",
    subject: "Votre billet est vendu — {event}",
    title: "Votre billet est vendu.",
    intro:
      "Bonjour,\n\nVotre billet {code} a été acheté par quelqu'un d'autre : il ne permet plus d'entrer.",
    refund:
      "Nous rendons {amount} sur la carte qui l'a payé. Selon votre banque, le montant apparaît sous quelques jours.",
    others: "Si vous avez d'autres billets, ils restent valables.",
    whenLabel: "Quand",
    whereLabel: "Où",
    footer: "Une question ? Répondez simplement à cet e-mail.",
  },
  "folie-event.team-message": {
    kicker: "Un message de l'organisateur",
    subject: "{title} — {event}",
    title: "{title}",
    message: "{message}",
    cta: "Voir mes billets",
    whenLabel: "Quand",
    whereLabel: "Où",
    footer:
      "Vous recevez cet e-mail parce que vous avez un billet pour cette soirée. Une question ? Répondez simplement à cet e-mail.",
  },
};
