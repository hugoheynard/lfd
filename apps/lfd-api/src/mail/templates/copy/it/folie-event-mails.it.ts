import type { FolieEventMailsCopy } from "../model/folie-event-mails.model.js";

/** La famille « Folie Event », en italiano. */
export const FOLIE_EVENT_MAILS_IT: FolieEventMailsCopy = {
  "folie-event.tickets": {
    kicker: "I tuoi biglietti",
    subject: "{event}: i tuoi biglietti",
    title: "I tuoi biglietti sono pronti.",
    intro:
      "Buongiorno,\n\nEcco i tuoi biglietti: un QR per posto, da mostrare all'ingresso sul telefono o stampato.",
    introPaid:
      "Buongiorno,\n\nGrazie per l'acquisto. Ecco i tuoi biglietti: un QR per posto, da mostrare all'ingresso sul telefono o stampato.",
    acceptedTerms: "Le condizioni che hai accettato: {link}",
    whenLabel: "Quando",
    whereLabel: "Dove",
    organizerLabel: "Organizzatore",
    qrAlt: "Biglietto {code}",
    qrCaption: "{tariff}\n{code}",
    cta: "Vedi i miei biglietti",
    footer: "Questo link apre i tuoi biglietti: condividilo solo con chi viene con te.",
  },
  "folie-event.already-registered": {
    kicker: "I tuoi biglietti",
    subject: "{event}: hai già i tuoi biglietti",
    title: "Hai già i tuoi biglietti.",
    intro:
      "Buongiorno,\n\nQuesto indirizzo ha già il numero di biglietti consentito per questa serata. I tuoi biglietti restano validi: li ritrovi dal link qui sotto.",
    whenLabel: "Quando",
    whereLabel: "Dove",
    cta: "Vedi i miei biglietti",
    footer: "Non hai chiesto nulla? Puoi ignorare questa e-mail.",
  },
  "folie-event.ticket-links": {
    kicker: "I tuoi biglietti",
    subject: "I link dei tuoi biglietti",
    title: "Ritrova i tuoi biglietti.",
    intro: "Buongiorno,\n\nEcco i link dei tuoi biglietti per le prossime serate:",
    line: "{event} — {starts}\n{link}",
    footer: "Non hai chiesto nulla? Puoi ignorare questa e-mail.",
  },
  "folie-event.reminder": {
    kicker: "È domani",
    subject: "{event}: è domani",
    title: "Ci vediamo domani.",
    intro:
      "Buongiorno,\n\nUn piccolo promemoria: la tua serata si avvicina. Tieni i biglietti a portata di mano.",
    whenLabel: "Quando",
    whereLabel: "Dove",
    cta: "Vedi i miei biglietti",
    footer: "Non vieni più? Restituisci il biglietto dal link: il posto andrà a qualcun altro.",
  },
  "folie-event.ticket-cancelled": {
    kicker: "Biglietto annullato",
    subject: "{event}: un biglietto annullato",
    title: "Un biglietto è annullato.",
    introByHolder: "Buongiorno,\n\nHai restituito questo biglietto: il suo posto torna in vendita.",
    introByTeam:
      "Buongiorno,\n\nLo staff della serata ha annullato questo biglietto: non permette più di entrare.",
    refund: "Questo biglietto era pagato: ti ricontatteremo per il rimborso. Non devi fare nulla.",
    whenLabel: "Quando",
    whereLabel: "Dove",
    codeLabel: "Biglietto",
    footer: "Una domanda? Rispondi semplicemente a questa e-mail.",
  },
  "folie-event.event-cancelled": {
    kicker: "Serata annullata",
    subject: "{event}: la serata è annullata",
    title: "La serata è annullata.",
    intro:
      "Buongiorno,\n\nCi dispiace: questa serata non avrà luogo. I tuoi biglietti sono annullati.",
    refund: "I tuoi biglietti erano pagati: il rimborso seguirà. Non devi fare nulla.",
    whenLabel: "Prevista il",
    whereLabel: "Dove",
    footer: "Una domanda? Rispondi semplicemente a questa e-mail.",
  },
  "folie-event.session-rescheduled": {
    kicker: "Nuova data",
    subject: "{event}: la serata è rinviata",
    title: "La serata è rinviata.",
    intro:
      "Buongiorno,\n\nLa serata prevista il {formerly} è rinviata. I tuoi posti ti seguono: ecco i nuovi biglietti. I vecchi non permettono più di entrare.",
    introGiven:
      "Buongiorno,\n\nLa serata prevista il {formerly} è rinviata. Avevi ceduto il tuo biglietto: chi l'ha ricevuto ha già quello nuovo, e non devi fare nulla.",
    refund:
      "La nuova data non ti va bene? Chiedi il rimborso dei biglietti dal link qui sotto, fino al {until} compreso.",
    whenLabel: "Nuova data",
    whereLabel: "Dove",
    organizerLabel: "Organizzatore",
    qrAlt: "Biglietto {code}",
    qrCaption: "{tariff}\n{code}",
    cta: "Vedi i miei biglietti",
    footer: "Una domanda? Rispondi semplicemente a questa e-mail.",
  },
  "folie-event.offered": {
    kicker: "Invito",
    subject: "{event}: il tuo invito",
    title: "Sei invitato.",
    intro:
      "Buongiorno,\n\nLo staff della serata ti offre questo biglietto. Mostra il suo QR all'ingresso, sul telefono o stampato.",
    whenLabel: "Quando",
    whereLabel: "Dove",
    organizerLabel: "Organizzatore",
    qrAlt: "Biglietto {code}",
    qrCaption: "{tariff}\n{code}",
    cta: "Vedi il mio biglietto",
    footer: "Questo link apre il tuo biglietto: non condividerlo.",
  },
  "folie-event.transfer-offered": {
    kicker: "Un biglietto per te",
    subject: "{giver} ti regala un biglietto per {event}",
    title: "Ti regalano un biglietto.",
    intro:
      "Buongiorno,\n\n{giver} ti regala un biglietto. Accettalo per ricevere il tuo codice QR. Finché non lo accetti, il biglietto resta a {giver}.",
    refund:
      "Se la serata viene annullata, il rimborso andrà a {giver}, che ha pagato questo biglietto.",
    whenLabel: "Quando",
    whereLabel: "Dove",
    tariffLabel: "Tariffa",
    organizerLabel: "Organizzatore",
    cta: "Ricevi il mio biglietto",
    footer: "Non aspettavi nulla? Ignora questa e-mail.",
  },
  "folie-event.transfer-accepted": {
    kicker: "Biglietto regalato",
    subject: "{recipient} ha accettato il tuo biglietto",
    title: "Il tuo biglietto è stato accettato.",
    intro:
      "Buongiorno,\n\nIl tuo biglietto {code} non permette più di entrare: {recipient} ha ricevuto il suo.",
    whenLabel: "Quando",
    whereLabel: "Dove",
    footer: "Una domanda? Rispondi semplicemente a questa e-mail.",
  },
  "folie-event.ticket-resold": {
    kicker: "Biglietto venduto",
    subject: "Il tuo biglietto è stato venduto — {event}",
    title: "Il tuo biglietto è stato venduto.",
    intro:
      "Buongiorno,\n\nIl tuo biglietto {code} è stato acquistato da un'altra persona: non permette più di entrare.",
    refund:
      "Rimborsiamo {amount} sulla carta con cui è stato pagato. A seconda della tua banca, l'importo compare entro qualche giorno.",
    others: "Se hai altri biglietti, restano validi.",
    whenLabel: "Quando",
    whereLabel: "Dove",
    footer: "Una domanda? Rispondi semplicemente a questa e-mail.",
  },
  "folie-event.team-message": {
    kicker: "Un messaggio dell'organizzatore",
    subject: "{title} — {event}",
    title: "{title}",
    message: "{message}",
    cta: "Vedi i miei biglietti",
    whenLabel: "Quando",
    whereLabel: "Dove",
    footer:
      "Ricevi questa e-mail perché hai un biglietto per questa serata. Una domanda? Rispondi semplicemente a questa e-mail.",
  },
};
