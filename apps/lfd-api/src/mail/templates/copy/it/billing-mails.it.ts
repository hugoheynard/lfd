import type { BillingMailsCopy } from "../model/billing-mails.model.js";

/** La famille « facturation et prélèvement », en italien. Traduction du français, pas une variante. */
export const BILLING_MAILS_IT: BillingMailsCopy = {
  "customer.invoice-issued": {
    kicker: "La sua fattura",
    title: "La sua fattura {number}",
    subject: "{title} — {seller}",
    greeting: "Buongiorno,",
    intro:
      "{seller} ha emesso la fattura {number} intestata a {buyer}{period}, per un importo di {total} IVA inclusa.",
    periodClause: " per gli ordini {period}",
    separateOrderNote: "Questa fattura riguarda l'ordine {ref}, fatturato a parte.",
    attachedNote:
      "È allegata a questo messaggio in formato PDF Factur-X: il suo software di contabilità può leggerne i dati.",
    invoiceLabel: "Fattura",
    dateLabel: "Data",
    periodLabel: "Periodo",
    addressedToLabel: "Intestata a",
    dueLabel: "Scadenza",
    paymentLabel: "Pagamento",
    bankTransfer:
      "Da pagare con bonifico entro il {due}, indicando il riferimento {number}: le coordinate bancarie figurano sulla fattura allegata.",
    publicDue: "{days} giorni dal ricevimento della fattura su Chorus Pro",
    publicBankTransfer:
      "Tramite bonifico (mandato amministrativo), indicando il riferimento {number}: le coordinate bancarie sono riportate nella fattura allegata.",
    cardLink: "Con carta, entro il {due}, con il pulsante «Paga la fattura» qui sotto.",
    totalLabel: "Totale IVA inclusa",
    cta: "Vedi le mie fatture",
    payCta: "Paga la fattura",
    footer:
      "Questa fattura è consultabile in qualsiasi momento nella sua area clienti, sezione «Le mie fatture». Per qualsiasi domanda, risponda a questo messaggio.",
    accountlessFooter: "Per qualsiasi domanda, risponda a questa e-mail.",
  },
  "customer.quote-sent": {
    kicker: "Il suo preventivo",
    title: "Il suo preventivo {number}",
    subject: "{title} — {seller}",
    greeting: "Buongiorno,",
    intro:
      "{seller} le invia il preventivo {number}, intestato a {buyer}, per un importo di {total} IVA inclusa, valido fino al {validUntil}.",
    attachedNote: "È allegato a questo messaggio in formato PDF.",
    quoteLabel: "Preventivo",
    dateLabel: "Data",
    validUntilLabel: "Valido fino al",
    addressedToLabel: "Intestato a",
    totalLabel: "Totale IVA inclusa",
    footer:
      "Per accettare questo preventivo, risponda a questo messaggio. Le sue fatture restano consultabili nella sua area clienti, sezione «Le mie fatture».",
    accountlessFooter:
      "Per accettare questo preventivo o per qualsiasi domanda, risponda a questa e-mail.",
  },
  "customer.credit-note-issued": {
    kicker: "La sua nota di credito",
    title: "La sua nota di credito {number}",
    subject: "{title} — {seller}",
    greeting: "Buongiorno,",
    intro:
      "{seller} ha emesso la nota di credito {number} sulla fattura {invoice}, intestata a {buyer}, per un importo di {total} IVA inclusa.",
    attachedNote:
      "È allegata a questo messaggio in formato PDF Factur-X: il suo software di contabilità può leggerne i dati.",
    creditNoteLabel: "Nota di credito",
    invoiceLabel: "Sulla fattura",
    dateLabel: "Data",
    addressedToLabel: "Intestata a",
    reasonLabel: "Motivo",
    totalLabel: "Totale IVA inclusa",
    cta: "Vedi le mie fatture",
    footer:
      "Questa nota di credito è consultabile in qualsiasi momento nella sua area clienti, sezione «Le mie fatture». Per qualsiasi domanda, risponda a questo messaggio.",
    accountlessFooter: "Per qualsiasi domanda, risponda a questa e-mail.",
  },
  "customer.collection-notice": {
    kicker: "Avviso di addebito",
    title: {
      notice: "Avviso di addebito diretto",
      correction: "Avviso di addebito diretto rettificato",
      cancellation: "Addebito diretto annullato",
    },
    subject: "{title} — {creditor} · {day}",
    greeting: "Buongiorno,",
    cancelled:
      "L'addebito di {amount} che le avevamo annunciato per {day} sul conto di " +
      "{debtor} non avrà luogo. Nessuna somma sarà addebitata in quella data.",
    correctionLead: "Questo avviso sostituisce il precedente.",
    representationLead: "Si tratta di una nuova presentazione dell'addebito respinto del {day}.",
    announced: "{creditor} addebiterà {amount} sul conto di {debtor} il {day}, a titolo {pieces}.",
    piecesStatement: "dell'estratto di fatturazione {statement}",
    piecesOneInvoice: "della fattura {number}",
    piecesInvoices: "delle fatture {numbers}",
    creditorLabel: "Creditore",
    creditorIdentifierLabel: "Identificativo del creditore (ICS)",
    mandateReferenceLabel: "Riferimento del mandato (RUM)",
    cancelledAmountLabel: "Importo annullato",
    announcedDayLabel: "Data annunciata",
    previousLabel: "Annunciato in precedenza",
    previousValue: "{amount} il {day}",
    collectionDayLabel: "Data dell'addebito",
    representationLabel: "Nuova presentazione del rifiuto del",
    statementLabel: "Estratto di fatturazione",
    invoiceLabel: "Fattura",
    invoicesLabel: "Fatture",
    amountLabel: "Importo",
    footer:
      "Questo addebito diretto SEPA è effettuato in virtù del mandato indicato sopra. " +
      "Per qualsiasi domanda, risponda a questo messaggio prima della data dell'addebito.",
  },
  "customer.mandate-to-sign": {
    kicker: "Mandato da firmare",
    scheme: {
      CORE: {
        documentName: "mandato di addebito diretto SEPA",
        footer:
          "Questo mandato rientra nello schema SEPA CORE. Ha diritto al rimborso da parte della " +
          "sua banca alle condizioni previste dal contratto stipulato con essa: la richiesta di " +
          "rimborso deve essere presentata entro 8 settimane dalla data di addebito sul suo " +
          "conto per un addebito autorizzato.",
      },
      B2B: {
        documentName: "mandato di addebito diretto SEPA B2B",
        footer:
          "Importante: questo mandato rientra nello schema SEPA B2B (tra imprese). È destinato " +
          "esclusivamente a transazioni tra imprese e non dà diritto ad alcun rimborso una volta " +
          "addebitato il suo conto. Prima del primo addebito, lo dichiari alla sua banca con il " +
          "riferimento del mandato e l'identificativo del creditore indicati sopra — senza questa " +
          "dichiarazione, la sua banca rifiuterà l'addebito.",
      },
    },
    subject: "Il suo {document} — {ref}",
    title: "Il suo {document} da firmare",
    greeting: "Buongiorno,",
    intro:
      "Trova in allegato il {document} predisposto per {company}. È precompilato: " +
      "le resta solo da datarlo, firmarlo e rinviarcelo scansionato o fotografato.",
    mandateReferenceLabel: "Riferimento del mandato (RUM)",
    creditorIdentifierLabel: "Identificativo del creditore (ICS)",
    creditorLabel: "Creditore",
  },
  "customer.in-house-recap": {
    kicker: "Riepilogo dei DDT",
    title: "Riepilogo dei DDT {number}",
    subject: "{title} — {period}",
    greeting: "Buongiorno,",
    intro:
      "Ecco il riepilogo dei documenti di trasporto consegnati a {company} in {period}: la quantità totale di ogni prodotto, poi l'elenco dei DDT coperti.",
    rectification:
      "Questo riepilogo è una rettifica: sostituisce il {replaced}, che non fa più fede.",
    internalNote: "Documento interno — senza fatturazione: non richiede alcun pagamento.",
    recapLabel: "Riepilogo",
    periodLabel: "Mese",
    footer:
      "Il riepilogo è allegato a questo messaggio in formato PDF. Per qualsiasi domanda, risponda a questo messaggio.",
  },
  "customer.period-quote": {
    kicker: "Preventivo del periodo",
    title: "Preventivo {number}",
    subject: "{title} — {seller}",
    greeting: "Buongiorno,",
    intro:
      "{seller} le invia il preventivo {number} degli ordini di {buyer} {period}, per un importo di {total} IVA inclusa.",
    notAnInvoice:
      "Questo preventivo non è una fattura: valorizza gli ordini del periodo ai prezzi concordati, affinché possa impegnare la spesa.",
    returnRequest:
      "Ce lo rinvii con il suo numero di impegno, rispondendo a questo messaggio: la fattura sarà allora emessa, per lo stesso importo, e depositata su Chorus Pro.",
    quoteLabel: "Preventivo",
    versionLabel: "Versione",
    periodLabel: "Periodo",
    addressedToLabel: "Intestato a",
    serviceCodeLabel: "Codice servizio",
    totalLabel: "Totale IVA inclusa",
    footer:
      "Il preventivo è allegato a questo messaggio in formato PDF. Per qualsiasi domanda, risponda a questo messaggio.",
  },
};
