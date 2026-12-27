import type { BillingMailsCopy } from "../model/billing-mails.model.js";

/** La famille « facturation et prélèvement », en anglais. Traduction du français, pas une variante. */
export const BILLING_MAILS_EN: BillingMailsCopy = {
  "customer.invoice-issued": {
    kicker: "Your invoice",
    title: "Your invoice {number}",
    subject: "{title} — {seller}",
    greeting: "Hello,",
    intro:
      "{seller} has issued invoice {number} addressed to {buyer}{period}, for {total} including VAT.",
    periodClause: " for the orders {period}",
    separateOrderNote: "This invoice is for order {ref}, invoiced separately.",
    attachedNote:
      "It is attached to this message as a Factur-X PDF: your accounting software can read its data.",
    invoiceLabel: "Invoice",
    dateLabel: "Date",
    periodLabel: "Period",
    addressedToLabel: "Addressed to",
    dueLabel: "Due date",
    paymentLabel: "Payment",
    bankTransfer:
      "To be paid by bank transfer before {due}, quoting the reference {number}: the bank details are on the attached invoice.",
    publicDue: "{days} days from receipt of the invoice on Chorus Pro",
    publicBankTransfer:
      "By bank transfer (administrative mandate), quoting the reference {number}: the bank details are on the attached invoice.",
    cardLink: "By card, before {due}, with the “Pay the invoice” button below.",
    totalLabel: "Total incl. VAT",
    cta: "See my invoices",
    payCta: "Pay the invoice",
    footer:
      "This invoice is available at any time in your customer area, under “My invoices”. For any question, reply to this message.",
    accountlessFooter: "For any question, reply to this e-mail.",
  },
  "customer.quote-sent": {
    kicker: "Your quote",
    title: "Your quote {number}",
    subject: "{title} — {seller}",
    greeting: "Hello,",
    intro:
      "{seller} sends you quote {number}, drawn up for {buyer}, for {total} including VAT, valid until {validUntil}.",
    attachedNote: "It is attached to this message as a PDF.",
    quoteLabel: "Quote",
    dateLabel: "Date",
    validUntilLabel: "Valid until",
    addressedToLabel: "Addressed to",
    totalLabel: "Total incl. VAT",
    footer:
      "To accept this quote, reply to this message. Your invoices remain available in your customer area, under “My invoices”.",
    accountlessFooter: "To accept this quote or for any question, reply to this e-mail.",
  },
  "customer.credit-note-issued": {
    kicker: "Your credit note",
    title: "Your credit note {number}",
    subject: "{title} — {seller}",
    greeting: "Hello,",
    intro:
      "{seller} has issued credit note {number} on invoice {invoice}, addressed to {buyer}, for {total} including VAT.",
    attachedNote:
      "It is attached to this message as a Factur-X PDF: your accounting software can read its data.",
    creditNoteLabel: "Credit note",
    invoiceLabel: "On invoice",
    dateLabel: "Date",
    addressedToLabel: "Addressed to",
    reasonLabel: "Reason",
    totalLabel: "Total incl. VAT",
    cta: "See my invoices",
    footer:
      "This credit note is available at any time in your customer area, under “My invoices”. For any question, reply to this message.",
    accountlessFooter: "For any question, reply to this e-mail.",
  },
  "customer.collection-notice": {
    kicker: "Direct debit notice",
    title: {
      notice: "Direct debit notice",
      correction: "Corrected direct debit notice",
      cancellation: "Direct debit cancelled",
    },
    subject: "{title} — {creditor} · {day}",
    greeting: "Hello,",
    cancelled:
      "The direct debit of {amount} that we announced for {day} on the account of " +
      "{debtor} will not take place. No amount will be debited on that date.",
    correctionLead: "This notice replaces the previous one.",
    representationLead: "This is a new presentation of the direct debit rejected on {day}.",
    announced:
      "{creditor} will debit {amount} from the account of {debtor} on {day}, in payment of {pieces}.",
    piecesStatement: "billing statement {statement}",
    piecesOneInvoice: "invoice {number}",
    piecesInvoices: "invoices {numbers}",
    creditorLabel: "Creditor",
    creditorIdentifierLabel: "Creditor identifier (ICS)",
    mandateReferenceLabel: "Mandate reference (UMR)",
    cancelledAmountLabel: "Cancelled amount",
    announcedDayLabel: "Announced date",
    previousLabel: "Previously announced",
    previousValue: "{amount} on {day}",
    collectionDayLabel: "Debit date",
    representationLabel: "New presentation of the rejection of",
    statementLabel: "Billing statement",
    invoiceLabel: "Invoice",
    invoicesLabel: "Invoices",
    amountLabel: "Amount",
    footer:
      "This SEPA direct debit is made under the mandate referenced above. " +
      "For any question, reply to this message before the debit date.",
  },
  "customer.mandate-to-sign": {
    kicker: "Mandate to sign",
    scheme: {
      CORE: {
        documentName: "SEPA direct debit mandate",
        footer:
          "This mandate falls under the SEPA CORE scheme. You are entitled to a refund from " +
          "your bank under the terms and conditions of your agreement with it: a refund must be " +
          "claimed within 8 weeks starting from the date on which your account was debited for " +
          "an authorised debit.",
      },
      B2B: {
        documentName: "SEPA business-to-business direct debit mandate",
        footer:
          "Important: this mandate falls under the SEPA business-to-business (B2B) scheme. It " +
          "is intended solely for business-to-business transactions and gives no right to a " +
          "refund once your account has been debited. Before the first debit, register it " +
          "with your bank using the mandate reference and the creditor identifier above — " +
          "without this registration, your bank will refuse the debit.",
      },
    },
    subject: "Your {document} — {ref}",
    title: "Your {document} to sign",
    greeting: "Hello,",
    intro:
      "Please find attached the {document} drawn up for {company}. It is pre-filled: " +
      "all you need to do is date it, sign it, and send it back to us scanned or photographed.",
    mandateReferenceLabel: "Mandate reference (UMR)",
    creditorIdentifierLabel: "Creditor identifier (ICS)",
    creditorLabel: "Creditor",
  },
  "customer.in-house-recap": {
    kicker: "Delivery notes summary",
    title: "Delivery notes summary {number}",
    subject: "{title} — {period}",
    greeting: "Hello,",
    intro:
      "Here is the summary of the delivery notes handed over to {company} in {period}: the total quantity of each product, then the list of the delivery notes covered.",
    rectification:
      "This summary is a correction: it replaces {replaced}, which is no longer valid.",
    internalNote: "Internal document — not an invoice: no payment is due.",
    recapLabel: "Summary",
    periodLabel: "Month",
    footer:
      "The summary is attached to this message as a PDF. For any question, reply to this message.",
  },
  "customer.period-quote": {
    kicker: "Period quote",
    title: "Quote {number}",
    subject: "{title} — {seller}",
    greeting: "Hello,",
    intro:
      "{seller} sends you quote {number} for the orders of {buyer} {period}, amounting to {total} including VAT.",
    notAnInvoice:
      "This quote is not an invoice: it prices the orders of the period at the agreed prices, so that you can commit the expenditure.",
    returnRequest:
      "Please send it back with your commitment number by replying to this message: the invoice will then be issued, for the same amount, and filed on Chorus Pro.",
    quoteLabel: "Quote",
    versionLabel: "Version",
    periodLabel: "Period",
    addressedToLabel: "Addressed to",
    serviceCodeLabel: "Service code",
    totalLabel: "Total incl. VAT",
    footer:
      "The quote is attached to this message as a PDF. For any question, reply to this message.",
  },
};
