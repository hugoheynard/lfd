import { Injectable, Logger } from "@nestjs/common";

import type { B2bMails } from "../../templates/mail-templates.js";
import { mailSpaceOf } from "../../templates/sections/mail-block-declarations.js";
import {
  type DeferrableMailTemplate,
  type DeferredMailDemand,
  type MailAcceptance,
  type MailDemand,
  type MailRequested,
  Mail,
  type MailSubject,
} from "../../channels/requests/mail.js";
import { ImmediateMailSender } from "./immediate-mail-sender.service.js";
import { type CheckedMailDemand, MailRequester } from "./mail-requester.service.js";

/** Ce que les deux formes de demande ont en commun, une fois le type vérifié. */
interface TypedDemand {
  readonly template: keyof B2bMails;
  readonly to: string;
  readonly data: unknown;
  readonly idempotencyKey: string;
  readonly replyTo?: string | undefined;
  readonly subjects?: readonly MailSubject[];
}

/**
 * La marque est l'espace du modèle (plan `plan-editeur-par-blocs.md`, § 25,
 * C3) : lue ici, une fois, et jamais fournie par l'appelant.
 */
function checked(demand: TypedDemand): CheckedMailDemand {
  return {
    template: demand.template,
    to: demand.to,
    data: demand.data,
    brand: mailSpaceOf(demand.template),
    idempotencyKey: demand.idempotencyKey,
    ...(demand.replyTo === undefined ? {} : { replyTo: demand.replyTo }),
    ...(demand.subjects === undefined ? {} : { subjects: demand.subjects }),
  };
}

/**
 * Vrai si la demande n'a personne à qui partir : une fiche particulier ouverte
 * au comptoir peut n'avoir pas d'adresse, et `users.email` dit l'absence par la
 * chaîne vide (`users_email_absent_shape`).
 */
function hasNoRecipient(demand: TypedDemand): boolean {
  return demand.to.trim() === "";
}

/**
 * Le bloc implémente sa propre porte : le type du modèle s'arrête ici, une
 * fois le compilateur passé chez l'appelant ; chaque geste a son service.
 */
@Injectable()
export class BlockMail extends Mail {
  private readonly logger = new Logger(BlockMail.name);

  constructor(
    private readonly requester: MailRequester,
    private readonly immediate: ImmediateMailSender,
  ) {
    super();
  }

  /**
   * Sans destinataire, rien n'est demandé : ni ligne de suivi, ni fait, ni
   * appel au fournisseur — un seul point pour tous les envoyeurs, qui n'ont
   * pas à le savoir. La trace dit le modèle et la clé, jamais une donnée.
   */
  async send<K extends DeferrableMailTemplate>(
    demand: DeferredMailDemand<K>,
  ): Promise<MailRequested> {
    if (hasNoRecipient(demand)) {
      this.traceSkipped(demand);
      return { requestId: null };
    }
    return { requestId: await this.requester.request(checked(demand)) };
  }

  /** Sans destinataire, rien n'est accepté : le reçu est celui d'un envoi à blanc. */
  sendAndAwaitReceipt<K extends keyof B2bMails>(demand: MailDemand<K>): Promise<MailAcceptance> {
    if (hasNoRecipient(demand)) {
      this.traceSkipped(demand);
      return Promise.resolve({ providerId: null });
    }
    return this.immediate.sendAndAwaitReceipt(checked(demand));
  }

  private traceSkipped(demand: TypedDemand): void {
    this.logger.log(
      JSON.stringify({
        event: "mail.skipped_no_recipient",
        message: "pas d'adresse, rien envoyé",
        template: demand.template,
        idempotencyKey: demand.idempotencyKey,
      }),
    );
  }
}
