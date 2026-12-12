import { Injectable } from "@nestjs/common";

import { Mail } from "../../../../mail/channels/requests/mail.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { DEFAULT_MAIL_LOCALE } from "../../../../mail/channels/templates/mail-locale.js";
import type { ByReference } from "../../../../mail/channels/requests/mail.js";
import type { InvoiceIssuedMailData } from "../../../../mail/channels/templates/b2b-mails.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { MailSubject } from "../../../../mail/channels/requests/mail-subject.js";
import type { Invoice } from "../../../../invoicing/channels/body/index.js";
import { InvoiceNoticeEvent } from "../../domain/events/invoice-notice.events.js";
import { InvoiceMailOrigins } from "../../domain/ports/invoice-mail-origins.js";
import { InvoicePeriodsReader } from "../../domain/ports/invoice-periods.reader.js";
import { InvoiceOrderIdsReader } from "../../domain/ports/invoice-order-links.js";
import { InvoiceById, invoiceOfRecord } from "../../../../invoicing/channels/readings/index.js";
import { COMPANY_BUYER_KIND } from "../../../../invoicing/channels/body/index.js";
import type { InvoiceRecipient } from "../../domain/services/invoice-notice-recipients.js";
import { InvoiceNoticeAddressees } from "./invoice-notice-addressees.js";
import { invoiceNoticeContent } from "../../domain/services/invoice-notice-wording.js";
import type { InvoiceDocument } from "../../../../invoicing/channels/documents/index.js";

/** Longueur gardée d'un refus du fournisseur : un témoin, pas une pile. */
const MAX_FAILURE_LENGTH = 500;

/** Le modèle de l'e-mail « Votre facture ». */
export const INVOICE_NOTICE_TEMPLATE = "customer.invoice-issued";

/** L'ancre de « Mes factures » dans `/mon-compte`. */
export const INVOICES_PATH = "/mon-compte#compte-invoices";

const NO_RECIPIENT =
  "personne à prévenir : le payeur n'a ni contact de facturation ni détenteur joignable, " +
  "et aucun sous-compte de la facture n'a de rôle facturation. Renseigner un contact de " +
  "facturation sur la fiche du payeur ; la facture reste consultable dans « Mes factures ».";

/** L'issue d'un envoi : à qui, et le refus du fournisseur (`null` : tout accepté). */
export interface InvoiceNoticeOutcome {
  readonly recipients: readonly InvoiceRecipient[];
  readonly failure: string | null;
}

/** Ce qu'un envoi a à dire : la facture, les mots sans la pièce, et à qui. */
interface NoticeSubject {
  readonly invoice: Invoice;
  readonly content: Omit<InvoiceIssuedMailData, "document">;
  readonly recipients: readonly InvoiceRecipient[];
  /** Ses commandes, par rang (`invoice_order`). */
  readonly orderIds: readonly string[];
}

/**
 * **Prévient de l'émission d'une facture** (plan
 * `facture-emise.md`, Q3) : un e-mail par adresse, puis
 * l'issue au journal. Les adresses suivent la sorte d'acheteur
 * (`InvoiceNoticeAddressees`) : un acheteur ponctuel sans adresse ne reçoit
 * rien et rien n'est journalisé ; sans espace client, son e-mail ne porte
 * pas le lien « Mes factures ».
 *
 * **L'envoi d'origine DEMANDE** (`send`, plan service d'e-mails, S2d) : les
 * demandes et le fait `invoice.notice_sent` s'écrivent dans une même
 * transaction, et le bloc `mail` envoie après la validation. La pièce passe
 * PAR RÉFÉRENCE : le PDF/A-3 Factur-X est déjà rangé au stockage des pièces
 * client sous `Invoice.documentKey` (`InvoiceDocumentRenderer.ensure`, appelé
 * avant par l'abonné) — la demande porte cette clé, rien n'est rangé deux
 * fois. Pas de PDF rendu (`null`) ou pas de clé : l'e-mail part sans.
 *
 * **Le renvoi du staff ENVOIE** (`sendAndAwaitReceipt`) : il attend la réponse, et un
 * refus du fournisseur s'affiche (409 nommé) autant qu'il se journalise.
 *
 * La clé d'idempotence est la facture (ou le renvoi) ET l'IDENTIFIANT STABLE
 * du destinataire (`contact:<id>`, `user:<id>`), jamais son adresse : le bloc
 * garde la clé un an. Le rang, qui la portait jusqu'au 2026-11-06, taisait un
 * destinataire décalé quand la liste changeait entre deux passages (revue du
 * service d'e-mails, cas 4).
 */
@Injectable()
export class InvoiceNoticeSender {
  constructor(
    private readonly invoices: InvoiceById,
    private readonly periods: InvoicePeriodsReader,
    private readonly addressees: InvoiceNoticeAddressees,
    private readonly orderIds: InvoiceOrderIdsReader,
    private readonly origins: InvoiceMailOrigins,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly mail: Mail,
  ) {}

  /**
   * Demande un e-mail par destinataire, et journalise `invoice.notice_sent`
   * (« demandé ») ou `invoice.notice_failed` (personne à prévenir). Une
   * demande refusée annule le tout et lève : l'abonné le journalise.
   *
   * @param document le PDF rendu, ou `null` (rendu en échec) : sa clé est relue sur la facture.
   * @param onRequested appelé DANS la transaction des demandes, après elles et
   *   leur fait, quand au moins un e-mail est demandé : l'envoi d'une facture
   *   retenue y pose `sent_at` (§ 14.5, B1), jamais avant. Personne à
   *   prévenir : rien n'est demandé, il n'est pas appelé.
   * @returns les destinataires ; `null` si rien n'était à envoyer (avoir, facture absente).
   */
  async send(
    invoiceId: string,
    document: InvoiceDocument | null,
    onRequested: () => Promise<void> = () => Promise.resolve(),
  ): Promise<readonly InvoiceRecipient[] | null> {
    const subject = await this.subjectOf(invoiceId);
    if (subject === null) {
      return null;
    }
    const { invoice, content, recipients, orderIds } = subject;
    if (recipients.length === 0 && !isCompanyBuyer(invoice)) {
      // Un acheteur ponctuel sans adresse : rien ne part, et ce n'est pas un
      // échec — le détail de la facture dit « pas d'adresse : télécharger le PDF ».
      return recipients;
    }
    const key = document === null ? null : invoice.toState().documentKey;
    const data = {
      ...content,
      document:
        document === null || key === null
          ? null
          : {
              fileName: document.fileName,
              pdfStored: { store: "customer-documents" as const, key },
            },
    };
    await this.uow.run(async () => {
      for (const recipient of recipients) {
        await this.mail.send({
          template: INVOICE_NOTICE_TEMPLATE,
          to: recipient.email,
          data,
          subjects: invoiceMailSubjects(invoice, orderIds),
          idempotencyKey: `invoice.notice:${invoice.id}:${recipient.id}`,
        });
      }
      await this.journal(invoice, recipients, recipients.length === 0 ? NO_RECIPIENT : null, false);
      if (recipients.length > 0) {
        await onRequested();
      }
    });
    return recipients;
  }

  /**
   * **Le renvoi** demandé par le staff (E6, suite (b)) : les destinataires
   * d'aujourd'hui, sous une clé d'idempotence propre au renvoi
   * (`invoice.notice-resend:<renvoi>:<destinataire>`) — celle de l'envoi d'origine
   * ferait taire le bloc. Issue au journal `invoice.notice_resent`. Personne
   * à prévenir : rien ne part, rien n'est journalisé, l'appelant refuse.
   *
   * Hors de toute transaction (exigence de `sendAndAwaitReceipt`).
   *
   * @param seal appelé dans la transaction de la trace, quand tout est parti :
   *   l'intention du renvoi est résolue avec la trace, et un rejeu après le
   *   bail ne la réécrit pas. Un refus ne scelle pas : l'appelant lève, et le
   *   même clic réessaie.
   * @returns les destinataires et le refus du fournisseur ; `null` si rien n'était à envoyer.
   */
  async resend(
    invoiceId: string,
    document: InvoiceDocument | null,
    resendId: string,
    seal: () => Promise<void> = () => Promise.resolve(),
  ): Promise<InvoiceNoticeOutcome | null> {
    const subject = await this.subjectOf(invoiceId);
    if (subject === null) {
      return null;
    }
    const { invoice, content, recipients, orderIds } = subject;
    if (recipients.length === 0) {
      return { recipients, failure: NO_RECIPIENT };
    }
    // L'exemplaire rangé à l'émission, comme au premier envoi : le renvoi joint
    // le MÊME fichier, jamais un rendu refait (revue du service d'e-mails, cas 7).
    const key = document === null ? null : invoice.toState().documentKey;
    const data = {
      ...content,
      document:
        document === null || key === null
          ? null
          : {
              fileName: document.fileName,
              pdfStored: { store: "customer-documents" as const, key },
            },
    };
    const failure = await this.sendEach(
      data,
      recipients,
      resendId,
      invoiceMailSubjects(invoice, orderIds),
    );
    await this.uow.run(async () => {
      await this.journal(invoice, recipients, failure, true);
      if (failure === null) {
        await seal();
      }
    });
    return { recipients, failure };
  }

  private journal(
    invoice: Invoice,
    recipients: readonly InvoiceRecipient[],
    failure: string | null,
    resent: boolean,
  ): Promise<void> {
    return this.events.publishTraced(
      new InvoiceNoticeEvent(invoice, recipients.length, failure, this.clock.now(), resent),
    );
  }

  /** La facture, ses mots et ses destinataires ; `null` pour une pièce absente ou un avoir. */
  private async subjectOf(invoiceId: string): Promise<NoticeSubject | null> {
    const invoice = await invoiceOfRecord(await this.invoices.byId(invoiceId));
    if (invoice === null) {
      return null;
    }
    const content = await this.contentOf(invoice);
    if (content === null) {
      return null;
    }
    const orderIds = (await this.orderIds.orderIdsOf([invoice.id])).get(invoice.id) ?? [];
    return { invoice, content, orderIds, recipients: await this.addressees.of(invoice, orderIds) };
  }

  /** Les mots de l'e-mail ; `null` pour un avoir (Q3 ne prévient qu'à la facture). */
  private async contentOf(
    invoice: Invoice,
  ): Promise<Omit<InvoiceIssuedMailData, "document"> | null> {
    const state = invoice.toState();
    const period = (await this.periods.periodsOf([state.id])).get(state.id) ?? null;
    // La période du payeur, rangée à l'émission (M4a) : « commandes du 5 au
    // 11 octobre 2026 ».
    // Un acheteur ponctuel n'a pas d'espace client : pas de lien « Mes factures ».
    const client = isCompanyBuyer(invoice) ? this.origins.clientBaseUrl() : null;
    const content = invoiceNoticeContent(
      state,
      period,
      client === null ? "" : `${client}${INVOICES_PATH}`,
    );
    if (content === null) {
      return null;
    }
    // Aucune langue de destinataire n'existe encore (cf. `mail-copy.ts`).
    return { ...content, locale: DEFAULT_MAIL_LOCALE };
  }

  /** @returns `null` si le fournisseur a tout accepté, sinon ses refus. */
  private async sendEach(
    data: ByReference<InvoiceIssuedMailData>,
    recipients: readonly InvoiceRecipient[],
    resendId: string,
    subjects: readonly MailSubject[],
  ): Promise<string | null> {
    const refusals: string[] = [];
    for (const recipient of recipients) {
      try {
        await this.mail.sendAndAwaitReceipt({
          template: INVOICE_NOTICE_TEMPLATE,
          to: recipient.email,
          data,
          subjects,
          idempotencyKey: `invoice.notice-resend:${resendId}:${recipient.id}`,
        });
      } catch (cause: unknown) {
        refusals.push(cause instanceof Error ? cause.message : String(cause));
      }
    }
    if (refusals.length === 0) {
      return null;
    }
    return `${String(refusals.length)} envoi(s) refusé(s) sur ${String(recipients.length)} : ${refusals.join(" ; ")}`.slice(
      0,
      MAX_FAILURE_LENGTH,
    );
  }
}

function isCompanyBuyer(invoice: Invoice): boolean {
  return invoice.toState().buyerKind === COMPANY_BUYER_KIND;
}

/**
 * Les sujets d'un avis de facture : la facture, sa société payeuse (pas un
 * acheteur ponctuel) et CHACUNE de ses commandes — la fiche d'une commande retrouve ainsi sa facture (plan
 * `le-sujet-des-e-mails.md`, règle 2).
 */
export function invoiceMailSubjects(
  invoice: Invoice,
  orderIds: readonly string[],
): readonly MailSubject[] {
  const state = invoice.toState();
  // Un acheteur ponctuel n'est pas une société : son identifiant n'est pas un sujet `company`.
  const payer: readonly MailSubject[] = isCompanyBuyer(invoice)
    ? [{ type: "company", id: state.buyer.companyId }]
    : [];
  return [
    { type: "invoice", id: state.id },
    ...payer,
    ...orderIds.map((id) => ({ type: "order" as const, id })),
  ];
}
