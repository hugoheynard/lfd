import { z } from "zod";

import { KNOWN_BANK_ACCOUNT_REASON_VALUES } from "../account-bank-export.js";
import { cents, count, day, fact, instant, named, payload, subjectLabel } from "./fact.js";

/**
 * **Le lot de prélèvement figé** (plan
 * `documentation/comptabilite/prelevement/lot-de-prelevement-fige.md`) — rangé
 * dans la famille `accounting`, où l'étale `accounting.ts`.
 *
 * Sujet d'un geste sur un lot : `collection_batch`, nommé « Lot <schéma>
 * <cycle> ». Sujet de « réglée autrement » : la commande, nommée par son
 * numéro. Jamais un IBAN ni une RUM en clair ici : un lot se reconnaît à son
 * entité, son schéma et son cycle.
 */

const sepaScheme = () => z.enum(["CORE", "B2B"]);
const batchAttestationKind = () => z.enum(["audit_reviewed", "remittance_signed", "psr_read"]);

const batch = {
  subjectLabel: subjectLabel(),
  legalEntity: named("legal_entity"),
  scheme: sepaScheme(),
  /** La clôture du cycle — exclusive. */
  cycleClosesAt: instant(),
  lineCount: count(),
  totalCents: cents(),
};

const statement = {
  subjectLabel: subjectLabel(),
  legalEntity: named("legal_entity"),
  /** La société payeuse — celle que la ligne débite. */
  payer: named("company"),
  /** Le lot de la ligne, nommé « Lot <schéma> <cycle> ». */
  batch: named("collection_batch"),
  lineRank: count(),
  totalCents: cents(),
};

/** Une pièce émise : son numéro, ses parties du jour, son jour, ses bons, son TTC. */
const issuedInvoice = {
  subjectLabel: subjectLabel(),
  legalEntity: named("legal_entity"),
  payer: named("company"),
  issuedOn: day(),
  orderCount: count(),
  totalCents: cents(),
};

/**
 * L'e-mail « votre facture » (plan `facture-emise.md`).
 * Sujet : `invoice`, nommé par son numéro. Jamais les adresses : leur nombre.
 */
const invoiceNotice = {
  subjectLabel: subjectLabel(),
  payer: named("company"),
  recipientCount: count(),
};

/** Un geste noté du dépôt d'une facture sur Chorus Pro. Sujet : `invoice`. */
const chorusDeposit = {
  subjectLabel: subjectLabel(),
  payer: named("company"),
  occurredOn: day(),
};

/**
 * Le PDF/A-3 Factur-X d'une pièce (plan `facture-emise.md`). Sujet : `invoice`. Jamais la clé de stockage : sa taille, son
 * empreinte, et s'il s'agit d'une facture ou d'un avoir.
 */
const invoiceDocument = {
  subjectLabel: subjectLabel(),
  payer: named("company"),
  kind: z.enum(["invoice", "credit_note"]),
};

/**
 * Le mois facturé, `AAAA-MM` — tel que `StatementMonth` l'a validé. Pas de
 * motif ici : le journal n'a pas d'unité « mois », et le moteur de phrases
 * ne sait éprouver une chaîne que libre ou dans une unité connue.
 */
const invoicedMonth = () => z.string().min(1);

/**
 * La période d'un fait de la facture (lot M4a, plan
 * `plan-rythme-de-facturation.md` §16.9) : sa clôture et son libellé —
 * « du 5 au 11 octobre 2026 » pour un payeur hebdomadaire, ce que `month` ne
 * sait pas dire. `month` reste, pour les lecteurs d'avant. Les faits écrits
 * avant M4a n'ont que `month` : leur forme est dans l'historique du type.
 */
const invoicedPeriod = {
  month: invoicedMonth(),
  /** ISO — la clôture de la période, exclusive. */
  periodClosesAt: instant(),
  /** « du 1er au 30 septembre 2026 » — jours locaux, dernier jour inclus. */
  periodLabel: z.string().min(1),
};

/**
 * Le passage automatique de la facture du mois (plan `facture-emise.md`,
 * E4). Sujet : `legal_entity`. Copie de `autopilotRun`, au mois plutôt
 * qu'au cycle — la forme d'avant M4a, gardée dans l'historique du type.
 */
const invoiceAutopilotRunBefore = {
  subjectLabel: subjectLabel(),
  month: invoicedMonth(),
  outcome: z.enum(["issued", "nothing_to_invoice", "not_yet_open", "failed"]),
  /** Les factures émises par ce passage — zéro hors `issued`. */
  issuedCount: count(),
  /** Les payeurs signalés par ce passage. */
  signalledCount: count(),
  /** Le refus tel quel en `failed`, l'explication sinon. */
  message: z.string().nullable(),
};

/** Depuis M4a : la période affichée de la clôture — la plus longue qui s'y clôt. */
const invoiceAutopilotRun = { ...invoiceAutopilotRunBefore, ...invoicedPeriod };

/**
 * L'avis de prélèvement d'un payeur (plan
 * `documentation/comptabilite/prelevement/prelevement-automatique.md`, PA2). Sujet :
 * `collection_notice`, nommé « Avis <payeur> ». Jamais l'adresse du
 * destinataire : on dit d'où elle vient (`recipientSource`), pas laquelle.
 */
const notice = {
  subjectLabel: subjectLabel(),
  legalEntity: named("legal_entity"),
  payer: named("company"),
  kind: z.enum(["notice", "correction", "cancellation", "unchanged"]),
  /** Le montant annoncé — pour une annulation, celui qui ne sera pas prélevé. */
  amountCents: cents(),
  collectionDay: day(),
  /** Ce que le dernier avis parti annonçait, pour un rectificatif. */
  previousAmountCents: cents().nullable(),
  previousCollectionDay: day().nullable(),
  recipientSource: z.enum(["billing_contact", "owner"]).nullable(),
};

/**
 * Une tentative de la constitution automatique (plan
 * `prelevement-automatique.md`, PA3). Sujet : l'entité émettrice,
 * nommée par sa raison sociale. Une par entité et par cycle, jamais deux.
 */
const autopilotRun = {
  subjectLabel: subjectLabel(),
  /** La clôture du cycle tenté — exclusive. */
  cycleClosesAt: instant(),
  /** `missed` (R4b) : une clôture antérieure jamais tentée — rien préparé. */
  outcome: z.enum(["constituted", "nothing_to_collect", "not_yet_open", "failed", "missed"]),
  /** Les lots préparés — zéro hors `constituted`. */
  batchCount: count(),
  /** Le refus tel quel en `failed`, l'explication sinon. */
  message: z.string().nullable(),
};

/**
 * L'export des mandats pour le portail de la banque (plan
 * `export-des-mandats-pour-la-banque.md`). Sujet :
 * `legal_entity`, nommé par sa raison sociale. Jamais un IBAN ni une RUM :
 * le nombre de mandats, et l'auteur de la ligne.
 */
const mandateBankExport = {
  subjectLabel: subjectLabel(),
  mandateCount: count(),
  /** `EXC-<n>` / `EXM-<n>` — absent des faits d'avant le 2026-10-23. */
  reference: z.string().min(1).optional(),
};

/**
 * L'export des comptes destinataires pour le portail de la banque (doc
 * `prerequis-export-ribs.md` § 2.3). Sujet : `legal_entity`, nommé par sa
 * raison sociale. Jamais un IBAN : le nombre de comptes, et l'auteur de la
 * ligne.
 */
const accountBankExport = {
  subjectLabel: subjectLabel(),
  accountCount: count(),
  /** `EXC-<n>` / `EXM-<n>` — absent des faits d'avant le 2026-10-23. */
  reference: z.string().min(1).optional(),
};

/**
 * Le retour bancaire d'une ligne de lot (plan
 * `documentation/comptabilite/prelevement/retours-bancaires.md`).
 * Sujet : la société PAYEUSE (`company`), nommée par sa raison sociale — le
 * retour se lit sur sa fiche. Jamais l'IBAN : la ligne se reconnaît à son
 * `EndToEndId` et à son lot.
 */
const bankReturn = {
  subjectLabel: subjectLabel(),
  batch: named("collection_batch"),
  endToEndId: z.string(),
  kind: z.enum(["reject", "return", "refund_request"]),
  reasonCode: z.string(),
  /** Les mots du motif — ceux de la liste, ou le libellé de la banque. */
  reason: z.string(),
  returnedOn: day(),
  amountCents: cents(),
};

export const COLLECTION_FACTS = {
  /**
   * Un lot est constitué. `unmandatedCompanies` le rend indéposable (Q2) ;
   * `excludedCount` compte les commandes écartées par cette constitution.
   */
  "collection.batch_constituted": fact(
    payload({
      ...batch,
      depositable: z.boolean(),
      unmandatedCompanies: z.array(z.string()),
      excludedCount: count(),
    }),
  ),
  /** Annulé avant dépôt : ses commandes repassent à prélever. */
  "collection.batch_cancelled": fact(payload(batch)),
  /** Déposé à la banque : ses commandes sont prélevées. */
  "collection.batch_deposited": fact(payload(batch)),
  /**
   * Déposé, puis son fichier ENTIER refusé par la banque (accusé PSR1) : ses
   * commandes redeviennent à prélever, ses arrêtés sont annulés. `reason`
   * est le motif recopié par l'équipe (`procedure-de-prelevement.md` § 4.1 bis).
   */
  "collection.batch_rejected_by_bank": fact(
    payload({ ...batch, reason: z.string(), releasedOrderCount: count() }),
  ),
  /**
   * Dit envoyé, puis déclaré jamais parti (l'équipe a vérifié sur CENET) : ses
   * commandes redeviennent à prélever, ses arrêtés sont annulés.
   */
  "collection.batch_never_sent": fact(payload({ ...batch, releasedOrderCount: count() })),
  /** Son fichier de remise — fait d'IBAN en clair — a été téléchargé. */
  "collection.batch_downloaded": fact(payload(batch)),
  /** Une commande sort du prélèvement : réglée autrement, avec une note. */
  "collection.order_settled_otherwise": fact(
    payload({
      subjectLabel: subjectLabel(),
      amountCents: cents(),
      previousState: z.enum(["due", "excluded"]),
      note: z.string(),
    }),
  ),
  /** Une facture libre sort du prélèvement : réglée autrement. Sujet : `invoice`. */
  "collection.invoice_settled_otherwise": fact(
    payload({
      subjectLabel: subjectLabel(),
      amountCents: cents(),
      previousState: z.enum(["due", "excluded"]),
      note: z.string(),
    }),
  ),
  /**
   * L'arrêté de facturation d'une ligne de débit est figé avec la
   * constitution du lot (plan `le-prelevement-suit-la-facture.md`).
   * Sujet : `billing_statement`. `totalCents` est son total TTC — ce que la
   * ligne prélève ; `ordersTotalCents` la somme de ses bons.
   */
  "billing_statement.issued": fact(
    payload({
      ...statement,
      orderCount: count(),
      ordersTotalCents: cents(),
    }),
  ),
  /** Annulé avec son lot, avant dépôt : un nouvel arrêté naîtra à la reconstitution. */
  "billing_statement.cancelled": fact(payload(statement)),
  /**
   * Une facture (380) est émise et numérotée (plan
   * `facture-emise.md`). Sujet : `invoice` ; `subjectLabel`
   * est son numéro, `payer` le payeur légal, `totalCents` le TTC.
   */
  "invoice.issued": fact(payload(issuedInvoice)),
  /** Un avoir (381) est émis sur une facture, citée par son numéro. */
  "invoice.credit_note_issued": fact(
    payload({ ...issuedInvoice, correctedInvoice: named("invoice") }),
  ),
  /** L'e-mail « votre facture » est accepté par le fournisseur pour chaque destinataire. */
  "invoice.notice_sent": fact(payload(invoiceNotice)),
  /**
   * Personne n'a été prévenu, ou pas tout le monde : aucune adresse
   * (`recipientCount` 0), ou un refus du fournisseur. `failure` dit lequel.
   */
  "invoice.notice_failed": fact(payload({ ...invoiceNotice, failure: z.string() })),
  /**
   * Le staff a renvoyé l'e-mail « votre facture » (E6, suite (b)), sous une
   * clé d'idempotence neuve. `failure` : le refus du fournisseur, `null` si
   * tout est accepté.
   */
  "invoice.notice_resent": fact(payload({ ...invoiceNotice, failure: z.string().nullable() })),
  /**
   * Le staff a renvoyé un devis de période (plan
   * `plan-clients-publics-chorus.md`, § 6 sexies, QD4). Sujet :
   * `period_quote`, la version envoyée, nommée « <numéro> v<version> ».
   * `renewed` : les commandes avaient changé, une nouvelle version a été
   * rangée et part par l'envoi automatique ; sinon la même version est
   * renvoyée à `recipientCount` destinataires (`null` pour une nouvelle
   * version : l'envoi automatique les compte).
   */
  /**
   * L'envoi automatique d'un devis de période n'a pas eu lieu : personne à
   * prévenir chez le payeur. Sujet : `period_quote`, la version.
   */
  "period_quote.notice_failed": fact(
    payload({
      subjectLabel: subjectLabel(),
      payer: named("company"),
      version: count(),
      failure: z.string(),
    }),
  ),
  "period_quote.resent": fact(
    payload({
      subjectLabel: subjectLabel(),
      payer: named("company"),
      version: count(),
      renewed: z.boolean(),
      recipientCount: count().nullable(),
    }),
  ),
  /**
   * « Engagement reçu » sur un devis de période (QD6) : le numéro
   * d'engagement que l'organisme a renvoyé est écrit sur les commandes du
   * devis, et sa facture est émise. Sujet : `period_quote`, la version
   * facturée. Le numéro d'engagement figure sur la facture (BT-13) : ce
   * n'est pas une donnée personnelle.
   */
  "period_quote.commitment_received": fact(
    payload({
      subjectLabel: subjectLabel(),
      payer: named("company"),
      version: count(),
      commitmentNumber: z.string(),
      invoice: named("invoice"),
      orderCount: count(),
    }),
  ),
  /** Le PDF/A-3 est rendu, rangé et attaché à la pièce — une seule fois. */
  "invoice.document_rendered": fact(
    payload({ ...invoiceDocument, byteCount: count(), sha256: z.string() }),
  ),
  /** Le rendu a échoué : la pièce reste sans PDF, `failure` dit pourquoi. */
  "invoice.document_render_failed": fact(payload({ ...invoiceDocument, failure: z.string() })),
  /**
   * La conversion des factures v1 a été ouverte, jusqu'à `expiresAt`
   * (`le-bloc-invoicing.md`, § 5.1). Sujet : `invoice_v1_conversion`, la
   * ligne d'état unique. Plus rien ne l'émet depuis le nettoyage (B8) : le
   * type reste pour relire les faits écrits.
   */
  "invoice.v1_conversion_opened": fact(
    payload({ subjectLabel: subjectLabel(), expiresAt: instant() }),
  ),
  /**
   * Le corps d'une pièce v1 a été réécrit en v2, une fois, sur la preuve que
   * son PDF ne change pas (`le-bloc-invoicing.md`, § 5.1). Sujet : `invoice`,
   * nommé par son numéro ; `differingImages` : les images différentes
   * tolérées au niveau `contenu`. Plus rien ne l'émet depuis le nettoyage
   * (B8) : le type reste pour relire les faits écrits.
   */
  "invoice.body_converted": fact(
    payload({
      subjectLabel: subjectLabel(),
      proofLevel: z.enum(["sha", "contenu", "sans_document"]),
      differingImages: count(),
    }),
  ),
  /**
   * La comptabilité a déposé la facture d'un organisme public sur Chorus Pro
   * (plan `plan-clients-publics-chorus.md`, P3) : `occurredOn` est le jour du
   * dépôt, d'où part le délai de paiement. Sujet : `invoice`.
   */
  "invoice.chorus_deposited": fact(payload(chorusDeposit)),
  /** Chorus Pro a rejeté la facture : `reason` est le motif du portail. */
  "invoice.chorus_rejected": fact(payload({ ...chorusDeposit, reason: z.string().min(1) })),
  /** Chorus Pro a mis la facture en paiement — informatif. */
  "invoice.chorus_accepted": fact(payload(chorusDeposit)),
  /** Le passage automatique a tenté la facture du mois : son issue, jamais avalée. */
  "invoice.autopilot_ran": fact(payload(invoiceAutopilotRun), [payload(invoiceAutopilotRunBefore)]),
  /**
   * Un payeur n'est pas facturé ce mois-ci (sujet : `company`) : la raison
   * rangée dans `invoice_monthly_outcome`. JAMAIS un montant non facturé.
   */
  "invoice.signalled": fact(
    // La période DU PAYEUR — celle que sa facture aurait portée (M4a).
    payload({ subjectLabel: subjectLabel(), ...invoicedPeriod, reason: z.string() }),
    [payload({ subjectLabel: subjectLabel(), month: invoicedMonth(), reason: z.string() })],
  ),
  /** L'avis est mis en file, dans la transaction du lot — pas encore envoyé. */
  "collection.notice_queued": fact(payload(notice)),
  /** Aucune adresse : ni contact de facturation, ni détenteur. Le lot ne se dépose pas. */
  "collection.notice_unsendable": fact(payload(notice)),
  /** Le fournisseur a accepté l'envoi. */
  "collection.notice_sent": fact(payload(notice)),
  /** Le fournisseur a refusé : `failure` dit pourquoi, le lot ne se dépose pas. */
  "collection.notice_failed": fact(payload({ ...notice, failure: z.string() })),
  /** L'automatisme a tenté le cycle : son issue, rangée et visible, jamais avalée. */
  "collection.autopilot_ran": fact(payload(autopilotRun)),
  /**
   * La banque a rejeté ou retourné une ligne : ses commandes ne sont plus
   * prélevées. `proposesRevocation` : le motif dit que le mandat ne tient plus.
   */
  "collection.returned": fact(
    payload({
      ...bankReturn,
      feeCents: cents().nullable(),
      source: z.enum(["manual", "pain002", "camt054"]),
      proposesRevocation: z.boolean(),
    }),
  ),
  /** Le staff a traité le retour : re-présenté, réglé autrement, ou perdu. */
  "collection.return_resolved": fact(
    payload({
      ...bankReturn,
      resolution: z.enum(["represented", "settled_otherwise", "written_off"]),
      note: z.string().nullable(),
    }),
  ),
  /** Un export des mandats est préparé : son fichier se télécharge, rien n'est importé. */
  "mandate_bank_export.created": fact(payload(mandateBankExport)),
  /** Le staff a dit que la banque a importé l'export : ses mandats ne ressortiront plus. */
  "mandate_bank_export.imported": fact(payload(mandateBankExport)),
  /** Son fichier — fait d'IBAN en clair — a été téléchargé. */
  "mandate_bank_export.downloaded": fact(payload(mandateBankExport)),
  /** La banque l'a rejeté : il est clos, ses mandats restent « à exporter ». */
  "mandate_bank_export.abandoned": fact(payload(mandateBankExport)),
  /**
   * Après le dépôt, le compte rendu d'import CENET dit que la banque avait
   * déjà ce mandat : il reste tenu pour importé (Hugo, 2026-10-23).
   */
  "mandate_bank_export.mandate_reported_known": fact(
    payload({ subjectLabel: subjectLabel(), rum: z.string().min(1) }),
  ),
  /** Le compte rendu d'import met ce mandat en erreur : il redevient « à exporter ». */
  "mandate_bank_export.mandate_rejected": fact(
    payload({
      subjectLabel: subjectLabel(),
      rum: z.string().min(1),
      rejectionReason: z.string().min(1),
    }),
  ),
  /** Un export des comptes destinataires est préparé : il est « en vol ». */
  "account_bank_export.created": fact(payload(accountBankExport)),
  /** Son fichier — fait d'IBAN en clair — a été téléchargé. */
  "account_bank_export.downloaded": fact(payload(accountBankExport)),
  /** Le staff a dit que la banque l'a importé : ses comptes ne ressortiront plus. */
  "account_bank_export.imported": fact(payload(accountBankExport)),
  /** La banque l'a rejeté : ses comptes redeviennent « à exporter ». */
  "account_bank_export.abandoned": fact(payload(accountBankExport)),
  /**
   * Le staff a noté que les retours de la banque de ce jour ont été
   * contrôlés, qu'il y en ait eu ou non (plan
   * `plan-page-procedure-de-prelevement.md` § 1.2, P3). Sujet : l'entité.
   */
  "bank_return_check.attested": fact(payload({ subjectLabel: subjectLabel(), day: day() })),
  /** Une attestation fausse retirée — par une ligne de plus, avec sa raison. */
  "bank_return_check.withdrawn": fact(
    payload({ subjectLabel: subjectLabel(), day: day(), note: z.string().min(1) }),
  ),
  /**
   * Un geste fait hors de l'outil sur un lot est attesté : le contrôle CSV
   * relu, la remise signée sur CENET, les accusés PSR lus (plan
   * `plan-page-procedure-de-prelevement.md` § 1.2, P3). Sujet : l'entité.
   */
  "collection_batch_attestation.attested": fact(
    payload({
      subjectLabel: subjectLabel(),
      batch: named("collection_batch"),
      kind: batchAttestationKind(),
    }),
  ),
  /** Une attestation fausse retirée — par une ligne de plus, avec sa raison. */
  "collection_batch_attestation.withdrawn": fact(
    payload({
      subjectLabel: subjectLabel(),
      batch: named("collection_batch"),
      kind: batchAttestationKind(),
      note: z.string().min(1),
    }),
  ),
  /**
   * Un compte est déclaré connu de la banque sans fichier, et pourquoi : saisi
   * dans CENET, ou signalé par la banque. Sans `reason` avant le 2026-10-23 —
   * le geste était alors unique, et le fait ne le disait pas.
   */
  "account_bank_export.account_known_declared": fact(
    payload({
      subjectLabel: subjectLabel(),
      company: named("company"),
      reason: z.enum(KNOWN_BANK_ACCOUNT_REASON_VALUES).optional(),
    }),
  ),
  /**
   * Après le dépôt, le compte rendu d'import CENET dit que la banque avait
   * déjà ce compte : il reste tenu pour connu (Hugo, 2026-10-23).
   */
  "account_bank_export.account_reported_known": fact(
    payload({ subjectLabel: subjectLabel(), company: named("company") }),
  ),
  /** Le compte rendu d'import met ce compte en erreur : il redevient « à exporter ». */
  "account_bank_export.account_rejected": fact(
    payload({
      subjectLabel: subjectLabel(),
      company: named("company"),
      rejectionReason: z.string().min(1),
    }),
  ),
} as const;
