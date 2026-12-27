import type { B2bMails } from "../../mail-templates.js";
import type { MailCases } from "./mail-cases.type.js";

/** Les cas des e-mails du compte client, de la facturation et du prélèvement. */

const NOTICE: B2bMails["customer.collection-notice"] = {
  kind: "notice",
  creditorName: "CRAZEATIVITY",
  creditorIdentifier: "FR00ZZZ900001",
  debtorName: "SAS des Trois Ponts",
  amount: "1 234,56 €",
  collectionDay: "jeudi 15 octobre 2026",
  mandateReference: "LFC-RUM-1",
  statementReference: "ARR-2026-10",
  invoiceNumbers: [],
  representedRejectionDay: null,
  previous: null,
};

const CREDIT_NOTE: B2bMails["customer.credit-note-issued"] = {
  creditNoteNumber: "AV-LFD-2026-000001",
  invoiceNumber: "FA-LFD-2026-000001",
  sellerName: "CRAZEATIVITY",
  buyerName: "SAS des Trois Ponts",
  issuedOn: "mercredi 30 septembre 2026",
  total: "123,45 €",
  reason: "Geste commercial",
  invoicesUrl: "https://shop.lfc.test/mes-factures",
  document: { fileName: "AV-LFD-2026-000001.pdf", pdfBase64: "JVBERi0=" },
  accountless: false,
  locale: "fr",
};

const MANUAL_QUOTE: B2bMails["customer.quote-sent"] = {
  quoteNumber: "DV-LFD-2026-000001",
  sellerName: "CRAZEATIVITY",
  buyerName: "SAS des Trois Ponts",
  issuedOn: "mercredi 30 septembre 2026",
  validUntil: "vendredi 30 octobre 2026",
  total: "123,45 €",
  document: { fileName: "DV-LFD-2026-000001.pdf", pdfBase64: "JVBERi0=" },
  accountless: false,
  locale: "fr",
};

const INVOICE: B2bMails["customer.invoice-issued"] = {
  invoiceNumber: "FA-LFD-2026-000001",
  sellerName: "CRAZEATIVITY",
  buyerName: "SAS des Trois Ponts",
  issuedOn: "mercredi 30 septembre 2026",
  period: "du 5 au 11 octobre 2026",
  total: "1 234,56 €",
  dueOn: "jeudi 15 octobre 2026",
  paymentMeans: "Prélèvement SEPA — mandat RUM-1",
  bankTransferReference: null,
  invoicesUrl: "https://shop.lfc.test/mes-factures",
  document: { fileName: "FA-LFD-2026-000001.pdf", pdfBase64: "JVBERi0=" },
  locale: "fr",
};

const QUOTE: B2bMails["customer.period-quote"] = {
  quoteNumber: "D-20261031-1",
  version: 1,
  sellerName: "CRAZEATIVITY",
  buyerName: "Caserne des Alpes",
  period: "du 01/10/2026 au 31/10/2026",
  total: "1 234,56 €",
  serviceCode: "SERV-RH",
  document: { fileName: "D-20261031-1-v1.pdf", pdfBase64: "JVBERi0=" },
  locale: "fr",
};

const RECAP: B2bMails["customer.in-house-recap"] = {
  payerName: "Restaurant du Port",
  month: "2026-10",
  recapNumber: "RBL-202610-0001",
  replacesNumber: null,
  document: { fileName: "RBL-202610-0001.pdf", pdfBase64: "JVBERi0=" },
  locale: "fr",
};

export const CUSTOMER_CASES: Pick<
  MailCases,
  | "customer.collection-notice"
  | "customer.invoice-issued"
  | "customer.credit-note-issued"
  | "customer.quote-sent"
  | "customer.period-quote"
  | "customer.in-house-recap"
  | "customer.mandate-to-sign"
  | "customer.sub-account-activity"
  | "customer.sub-account-gesture"
  | "customer.access-opened"
  | "customer.company-attached"
  | "customer.holder-transferred"
  | "customer.order-placed-with-your-email"
  | "customer.login-method-linked"
  | "customer.password-reset"
  | "customer.marketing-confirm"
  | "customer.recurring-sales-terms-changed"
> = {
  "customer.collection-notice": {
    statement: NOTICE,
    oneInvoice: { ...NOTICE, invoiceNumbers: ["FA-1"] },
    correctionRepresented: {
      ...NOTICE,
      kind: "correction",
      invoiceNumbers: ["FA-1", "FA-2"],
      representedRejectionDay: "lundi 5 octobre 2026",
      previous: { amount: "1 000,00 €", collectionDay: "mardi 13 octobre 2026" },
    },
    cancellation: { ...NOTICE, kind: "cancellation", statementReference: "" },
  },
  "customer.invoice-issued": {
    full: INVOICE,
    bare: { ...INVOICE, period: null, paymentMeans: null, invoicesUrl: "", document: null },
    bankTransfer: { ...INVOICE, paymentMeans: null, bankTransferReference: "FA-LFD-2026-000001" },
    publicPayer: {
      ...INVOICE,
      paymentMeans: null,
      bankTransferReference: "FA-LFD-2026-000001",
      publicPaymentDeadlineDays: 30,
    },
    accountless: { ...INVOICE, invoicesUrl: "", accountless: true },
    cardLink: {
      ...INVOICE,
      paymentMeans: null,
      payByCardUrl: "https://boutique.lafoliedouce.fr/payer/tok_exemple",
    },
    separateOrder: { ...INVOICE, separateOrderNumber: "CMD-12" },
  },
  "customer.quote-sent": {
    full: MANUAL_QUOTE,
    accountless: { ...MANUAL_QUOTE, document: null, accountless: true },
  },
  "customer.credit-note-issued": {
    full: CREDIT_NOTE,
    accountless: {
      ...CREDIT_NOTE,
      reason: null,
      invoicesUrl: "",
      document: null,
      accountless: true,
    },
  },
  "customer.in-house-recap": {
    first: RECAP,
    rectification: { ...RECAP, recapNumber: "RBL-202610-0002", replacesNumber: "RBL-202610-0001" },
  },
  "customer.period-quote": {
    full: QUOTE,
    noServiceCode: { ...QUOTE, version: 2, serviceCode: null },
  },
  "customer.mandate-to-sign": {
    core: {
      scheme: "CORE",
      companyName: "Refuge du Col",
      reference: "RUM-1",
      creditorIdentifier: "FR00ZZZ900001",
      creditorName: "CRAZEATIVITY",
      pdfBase64: "JVBERi0=",
      fileName: "mandat-RUM-1.pdf",
    },
    b2b: {
      scheme: "B2B",
      companyName: "Refuge du Col",
      reference: "RUM-1",
      creditorIdentifier: "FR00ZZZ900001",
      creditorName: "CRAZEATIVITY",
      pdfBase64: "JVBERi0=",
      fileName: "mandat-RUM-1.pdf",
    },
  },
  "customer.sub-account-activity": {
    placed: {
      activity: "placed",
      siteName: "Chalet Gentiane",
      orderNumber: "ORD-1",
      totalCents: 12_345,
      requestedFor: "2026-10-13",
      enteredByTeam: false,
    },
    cancelledByTeam: {
      activity: "cancelled",
      siteName: "Chalet Gentiane",
      orderNumber: "ORD-1",
      totalCents: null,
      requestedFor: null,
      enteredByTeam: true,
    },
    abandoned: {
      activity: "abandoned",
      siteName: "Chalet",
      orderNumber: "ORD-2",
      totalCents: 0,
      requestedFor: "pas une date",
      enteredByTeam: false,
    },
    paymentFailed: {
      activity: "payment_failed",
      siteName: "Chalet",
      orderNumber: "ORD-3",
      totalCents: 100,
      requestedFor: "2026-10-14",
      enteredByTeam: true,
    },
  },
  "customer.sub-account-gesture": {
    problem: {
      gesture: "problem_reported",
      siteName: "Chalet",
      reference: "ORD-1",
      byTeam: false,
    },
    problemByTeam: {
      gesture: "problem_reported",
      siteName: "Chalet",
      reference: "ORD-1",
      byTeam: true,
    },
    contactWithReference: {
      gesture: "contact_added",
      siteName: "Chalet",
      reference: "X-9",
      byTeam: true,
    },
    ...Object.fromEntries(
      (
        [
          "delivery_address_added",
          "delivery_address_updated",
          "delivery_address_removed",
          "default_delivery_set",
          "contact_added",
          "contact_updated",
          "contact_removed",
          "primary_contact_changed",
          "bank_account_changed",
          "mandate_proof_attached",
          "subscription_created",
          "subscription_paused",
          "subscription_resumed",
          "subscription_stopped",
        ] as const
      ).map((gesture) => [
        gesture,
        { gesture, siteName: "Chalet", reference: null, byTeam: false },
      ]),
    ),
    // La carte n'est annoncée que posée par l'équipe (`carte-des-sites.md`, Q3).
    menu_changed: { gesture: "menu_changed", siteName: "Chalet", reference: null, byTeam: true },
    sites_menu_changed: {
      gesture: "sites_menu_changed",
      siteName: "Club",
      reference: null,
      byTeam: true,
    },
  },
  "customer.access-opened": {
    code: {
      firstName: "Jeanne",
      companyName: "Hôtel des Trois Ponts",
      email: "jeanne@example.test",
      signInUrl: "https://shop.lfc.test/connexion/code",
      passwordSetupUrl: "https://auth.test/ticket",
    },
    passwordOnly: {
      firstName: "",
      companyName: "Hôtel des Trois Ponts",
      email: "jeanne@example.test",
      signInUrl: null,
      passwordSetupUrl: "https://auth.test/ticket",
    },
  },
  "customer.company-attached": {
    named: { firstName: "Jeanne", companyName: "Refuge du Col" },
    anonymous: { firstName: "", companyName: "Refuge du Col" },
  },
  "customer.holder-transferred": {
    named: {
      firstName: "Jeanne",
      companyName: "Refuge du Col",
      newHolderEmail: "cuisine@refuge.test",
    },
    anonymous: {
      firstName: "",
      companyName: "Refuge du Col",
      newHolderEmail: "cuisine@refuge.test",
    },
  },
  "customer.order-placed-with-your-email": {
    named: { firstName: "Jeanne" },
    anonymous: { firstName: "" },
  },
  "customer.login-method-linked": {
    named: { firstName: "Jeanne", methodLabel: "Google" },
    anonymous: { firstName: "", methodLabel: "Facebook" },
  },
  "customer.password-reset": { only: { passwordSetupUrl: "https://auth.test/ticket" } },
  "customer.marketing-confirm": {
    fr: { confirmUrl: "https://shop.test/api/lfd/mail/marketing/confirm/t", locale: "fr" },
    it: { confirmUrl: "https://shop.test/api/lfd/mail/marketing/confirm/t", locale: "it" },
  },
  "customer.recurring-sales-terms-changed": {
    fr: {
      effectiveOn: "2027-01-04",
      basketsUrl: "https://shop.test/paniers-recurrents",
      document: { fileName: "cgv-professionnels-2026-12-05.pdf", pdfBase64: "JVBERi0=" },
      locale: "fr",
    },
    withoutShop: {
      effectiveOn: "2027-01-04",
      basketsUrl: "",
      document: { fileName: "cgv-particuliers-2026-12-05.pdf", pdfBase64: "JVBERi0=" },
      locale: "en",
    },
  },
};
