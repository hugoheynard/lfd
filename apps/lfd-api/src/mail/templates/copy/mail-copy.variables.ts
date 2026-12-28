import type { MailCopy } from "./mail-copy.model.js";

/**
 * Les variables qu'un texte d'une section **peut** porter, par chemin dans la
 * section (`subject`, `title.paid`…). Un texte absent d'ici n'en porte aucune.
 */
export type MailSectionVariables = Readonly<Record<string, readonly string[]>>;

/** Une entrée par e-mail du registre — la carte est exhaustive, comme le dictionnaire. */
export type MailCopyVariables = { readonly [K in keyof MailCopy]: MailSectionVariables };

/**
 * **Les variables permises de chaque texte** (plan
 * `documentation/contenu-ecommerce/plan-textes-des-e-mails.md`, C5).
 *
 * Ce sont les valeurs que le gabarit passe à `fill` pour ce texte — la seule
 * liste qu'un texte réécrit a le droit d'employer : une variable que le
 * gabarit ne fournit pas resterait affichée telle quelle (`{ref}`) dans la
 * boîte du client. Les variables **obligatoires** ne s'écrivent pas ici :
 * ce sont celles que le texte français par défaut contient, et le manifeste
 * (`pnpm tool mail-copy:digest`) les en déduit.
 *
 * `mail-copy.spec.ts` refuse un texte qui emploie une variable non déclarée
 * ici, et un chemin déclaré qui n'existe plus au dictionnaire.
 */
const DECLARED_VARIABLES = {
  "customer.order-placed": {
    subject: ["ref"],
    intro: ["ref"],
    windowBetween: ["start", "end"],
    windowBefore: ["end"],
    windowExact: ["end"],
    recapPieces: ["count"],
    recapWeighed: ["name", "weight"],
    recapDiscountBase: ["base"],
    recapFreeDeliveryValue: ["amount"],
    recapVatRate: ["rate"],
    qrAlt: ["ref"],
  },
  "customer.order-ready": {
    subject: ["ref"],
    piecesLabel: ["count"],
    weighedLabel: ["name", "weight"],
    qrAlt: ["ref"],
    subjectReminder: ["ref"],
    introReminder: ["site"],
  },
  "customer.delivery-en-route": {
    windowBetween: ["start", "end"],
    windowBefore: ["end"],
    windowExact: ["end"],
  },
  "customer.order-delayed": { subject: ["ref"] },
  "customer.order-not-collected": { subject: ["ref"] },
  "customer.order-placed-with-your-email": { title: ["firstName"] },
  "customer.payment-failed": { subject: ["ref"] },
  "customer.payment-expired": { subject: ["ref"] },
  "customer.order-modification-failed": { subject: ["ref"] },
  "customer.order-payment-link": { subject: ["ref"], intro: ["ref"] },
  "customer.order-cancelled": {
    subject: ["ref"],
    intro: ["ref", "day"],
    introWithoutDay: ["ref"],
    introBySelf: ["ref", "day"],
    introBySelfWithoutDay: ["ref"],
    introByMember: ["name", "company", "ref", "day"],
    introByMemberWithoutDay: ["name", "company", "ref"],
    introByPrincipal: ["name", "principal", "ref", "day"],
    introByPrincipalWithoutDay: ["name", "principal", "ref"],
    refundToCard: ["amount"],
    voucherReturned: ["value", "day"],
    voucherMerged: ["value", "day", "remainder"],
  },
  "customer.invoice-issued": {
    title: ["number"],
    subject: ["title", "seller"],
    intro: ["seller", "number", "buyer", "period", "total"],
    periodClause: ["period"],
    separateOrderNote: ["ref"],
    bankTransfer: ["due", "number"],
    publicDue: ["days"],
    publicBankTransfer: ["number"],
    cardLink: ["due"],
  },
  "customer.quote-sent": {
    title: ["number"],
    subject: ["title", "seller"],
    intro: ["seller", "number", "buyer", "total", "validUntil"],
  },
  "customer.credit-note-issued": {
    title: ["number"],
    subject: ["title", "seller"],
    intro: ["seller", "number", "invoice", "buyer", "total"],
  },
  "customer.in-house-recap": {
    title: ["number"],
    subject: ["title", "period"],
    intro: ["company", "period"],
    rectification: ["replaced"],
  },
  "customer.period-quote": {
    title: ["number"],
    subject: ["title", "seller"],
    intro: ["seller", "number", "buyer", "period", "total"],
  },
  "customer.collection-notice": {
    subject: ["title", "creditor", "day"],
    cancelled: ["amount", "day", "debtor"],
    representationLead: ["day"],
    announced: ["creditor", "amount", "debtor", "day", "pieces"],
    piecesStatement: ["statement"],
    piecesOneInvoice: ["number"],
    piecesInvoices: ["numbers"],
    previousValue: ["amount", "day"],
  },
  "customer.mandate-to-sign": {
    subject: ["document", "ref"],
    title: ["document"],
    intro: ["document", "company"],
  },
  "customer.access-opened": {
    subject: ["company"],
    title: ["firstName"],
    opened: ["company"],
    signInWithCode: ["email"],
  },
  "customer.company-attached": {
    subject: ["company"],
    title: ["firstName"],
    attached: ["company"],
  },
  "customer.holder-transferred": {
    subject: ["company"],
    title: ["firstName"],
    transferred: ["company", "email"],
  },
  "customer.login-method-linked": {
    subject: ["method"],
    title: ["firstName"],
    linked: ["method"],
  },
  "customer.password-reset": {
    linkRules: ["validity"],
    validityOneHour: ["count"],
    validityHours: ["count"],
  },
  "customer.marketing-confirm": {},
  "customer.recurring-sales-terms-changed": { intro: ["date"] },
  "customer.sub-account-activity": {
    subject: ["site", "title", "order"],
    body: ["site", "action", "order"],
    bodyEnteredByTeam: ["site", "action", "order"],
  },
  "customer.sub-account-gesture": {
    subject: ["site", "title"],
    subjectWithReference: ["site", "title", "reference"],
    body: ["site", "action"],
    bodyWithReference: ["site", "action", "reference"],
    bodyByTeam: ["site", "action"],
    bodyWithReferenceByTeam: ["site", "action", "reference"],
    "bodyByTeamOf.sites_menu_changed": ["site", "action"],
  },
  "staff.appointment-booked": { subject: ["contact", "when"] },
  "staff.account-alert": { subject: ["company", "rule"], title: ["rule", "company"] },
  "staff.invited": { title: ["firstName"] },
  "staff.password-reset": { title: ["firstName"] },
  "staff.access-suspended": { title: ["firstName"] },
  "staff.access-restored": { title: ["firstName"] },
  "staff.production-dossier": {
    subject: ["day"],
    subjectCompleted: ["day"],
    greeting: ["firstName"],
    arrested: ["day", "by", "at"],
    arrestedWithoutAuthor: ["day", "at"],
    completed: ["day", "by", "at"],
    completedWithoutAuthor: ["day", "at"],
    figures: ["figures"],
    figuresPlain: ["orders", "pieces"],
    figuresSplit: ["orders", "split", "pieces"],
    figuresWithResupplies: ["head", "resupplies", "share"],
    ordersWithSplit: ["orders", "split"],
    pickupShare: ["count"],
    deliveryShare: ["count"],
    resupplyPieceShare: ["pieces", "count"],
    orderOne: ["count"],
    orderMany: ["count"],
    pieceOne: ["count"],
    pieceMany: ["count"],
    resupplyOne: ["count"],
    resupplyMany: ["count"],
  },
  "staff.production-dossier-updated": {
    subject: ["day"],
    greeting: ["firstName"],
    intro: ["day", "since", "version"],
    introNothingReceived: ["version", "day", "since"],
    productionLine: ["product", "before", "after", "delta"],
    enteredArrested: ["shipment"],
    enteredRetaken: ["shipment", "at"],
    enteredRetakenOffPlan: ["shipment", "at"],
    enteredRearrested: ["shipment"],
    enteredRearrestedOffPlan: ["shipment"],
    enteredUnknown: ["shipment"],
    revised: ["shipment", "lines"],
    modifiedDuringReopen: ["shipment", "lines"],
    linesChanged: ["shipment", "lines"],
    lineChange: ["product", "before", "after"],
    withdrawn: ["shipment"],
    leftAfterWithdrawal: ["shipment"],
    otherChange: ["count"],
    otherChanges: ["count"],
    shipmentRank: ["reference", "rank"],
    resupplyLaunched: ["site"],
    resupplyEntered: ["site"],
    resupplyLeft: ["site"],
    resupplyNamed: ["site", "name"],
    toCheckLine: ["shipment"],
  },
  "staff.support-requested": { subject: ["contact", "purpose"] },
  "staff.customer-request": {
    subject: ["form", "reason", "author"],
    subjectWithOrder: ["form", "reason", "order", "author"],
    urgentSubject: ["subject"],
    title: ["form"],
    photosValue: ["count"],
  },
  "staff.link-payment-received": {
    subject: ["amount", "payer"],
    subjectRefused: ["amount", "payer"],
    linkByName: ["author", "day"],
    linkByTeam: ["day"],
    linkBySystem: ["day"],
  },
  "customer.order-revised": {
    subject: ["ref"],
    intro: ["ref"],
    totalShift: ["previous", "total"],
    sameTotal: ["total"],
    pretaxAmount: ["pretax"],
    bothAmounts: ["withTax", "pretax"],
    cardCharged: ["amount"],
    cardRefunded: ["amount"],
  },
  "customer.order-change-applied": {
    subject: ["ref"],
    intro: ["ref"],
    moreToPay: ["amount", "previous"],
    lessToPay: ["amount", "previous"],
    pretaxAmount: ["pretax"],
    bothAmounts: ["withTax", "pretax"],
  },
  "customer.order-change-refused": { subject: ["ref"], intro: ["ref"] },
  "customer.order-shortfall": {
    subject: ["ref"],
    intro: ["ref"],
    line: ["quantity", "product"],
  },
  "customer.order-shortfall-refunded": { subject: ["ref"], intro: ["amount", "ref"] },
  "ops.deploy-check": { subject: ["revision"] },
  "staff.pay-link-test": {},
  "agency.vitrine-notice": {},
  "folie-event.tickets": {
    subject: ["event"],
    acceptedTerms: ["link"],
    qrAlt: ["code"],
    qrCaption: ["tariff", "code"],
  },
  "folie-event.already-registered": { subject: ["event"] },
  "folie-event.ticket-links": { line: ["event", "starts", "link"] },
  "folie-event.reminder": { subject: ["event"] },
  "folie-event.ticket-cancelled": { subject: ["event"] },
  "folie-event.event-cancelled": { subject: ["event"] },
  "folie-event.session-rescheduled": {
    subject: ["event"],
    intro: ["formerly"],
    introGiven: ["formerly"],
    refund: ["until"],
    qrAlt: ["code"],
    qrCaption: ["tariff", "code"],
  },
  "folie-event.offered": { subject: ["event"], qrAlt: ["code"], qrCaption: ["tariff", "code"] },
  "folie-event.transfer-offered": {
    subject: ["giver", "event"],
    intro: ["giver"],
    refund: ["giver"],
  },
  "folie-event.transfer-accepted": { subject: ["recipient"], intro: ["code", "recipient"] },
  "folie-event.ticket-resold": { subject: ["event"], intro: ["code"], refund: ["amount"] },
  "folie-event.team-message": {
    subject: ["title", "event"],
    title: ["title"],
    message: ["message"],
  },
} as const satisfies MailCopyVariables;

export const MAIL_COPY_VARIABLES: MailCopyVariables = DECLARED_VARIABLES;

/** Les variables déclarées d'un e-mail, en noms littéraux. */
export type MailVariableNameOf<K extends keyof MailCopy> = {
  readonly [
    P in keyof (typeof DECLARED_VARIABLES)[K]
  ]: (typeof DECLARED_VARIABLES)[K][P] extends readonly (infer N)[] ? N : never;
}[keyof (typeof DECLARED_VARIABLES)[K]];

/**
 * **Toutes les variables qu'un e-mail emploie** (les 54 noms relevés le
 * 2026-11-07) : le catalogue des fiches (`resources/mail-value-cards.ts`) est
 * typé par elle — une variable ajoutée ici sans sa fiche ne compile pas.
 */
export type MailVariableName = {
  readonly [K in keyof MailCopy]: MailVariableNameOf<K>;
}[keyof MailCopy];

/** Les e-mails qui emploient la variable `N`. */
export type MailsUsingVariable<N extends MailVariableName> = {
  readonly [K in keyof MailCopy]: N extends MailVariableNameOf<K> ? K : never;
}[keyof MailCopy];
