import { Injectable, Logger } from "@nestjs/common";

import { Mail } from "../../../../mail/channels/requests/mail.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { UserMailboxReader } from "../../domain/ports/user-mailbox.reader.js";

/** Ce qu'il faut savoir pour prévenir l'ancien détenteur. */
export interface HolderTransferNotice {
  readonly companyId: string;
  readonly companyName: string;
  readonly formerHolderUserId: string;
  readonly newHolderEmail: string;
  /** La clé d'intention du geste : un rejeu ne prévient pas deux fois. */
  readonly intentKey: string;
}

/**
 * **L'avis à l'ancien détenteur** qu'une détention vient de quitter son
 * compte (`documentation/comptes-client/plan-changer-l-adresse-du-detenteur.md`,
 * § 3.2, étape 4). Il reste gestionnaire : l'avis lui dit à quelle adresse
 * la détention est passée, et de nous contacter si ce n'est pas voulu.
 *
 * Appelé APRÈS la transaction du transfert, dans sa propre unité de travail :
 * la demande d'e-mail est durable (boîte d'envoi, relancée seule), mais un
 * échec à l'écrire ne défait pas un transfert déjà validé — il est journalisé,
 * jamais levé.
 *
 * Il part dès que le compte a une adresse, qu'il soit déjà entré ou non.
 */
@Injectable()
export class FormerHolderNotice {
  private readonly logger = new Logger(FormerHolderNotice.name);

  constructor(
    private readonly mailboxes: UserMailboxReader,
    private readonly mail: Mail,
    private readonly uow: UnitOfWork,
  ) {}

  /** Ne lève jamais : le transfert est acquis, l'avis est une information. */
  async notify(notice: HolderTransferNotice): Promise<void> {
    try {
      await this.request(notice);
    } catch (error) {
      this.logger.error(
        `Avis de transfert de détention non demandé à l'ancien détenteur ` +
          `${notice.formerHolderUserId} (société ${notice.companyId}) : la détention est ` +
          `bien transférée, prévenez-le par un autre moyen.`,
        error,
      );
    }
  }

  private async request(notice: HolderTransferNotice): Promise<void> {
    const former = await this.mailboxes.findById(notice.formerHolderUserId);
    if (former === null || former.email.trim() === "") {
      this.logger.warn(
        `Ancien détenteur ${notice.formerHolderUserId} sans adresse : aucun avis de transfert envoyé.`,
      );
      return;
    }
    await this.uow.run(() =>
      this.mail.send({
        to: former.email,
        template: "customer.holder-transferred",
        data: {
          firstName: former.firstName,
          companyName: notice.companyName,
          newHolderEmail: notice.newHolderEmail,
        },
        subjects: [
          { type: "account", id: notice.formerHolderUserId },
          { type: "company", id: notice.companyId },
        ],
        idempotencyKey:
          `account.holder-transferred:${notice.formerHolderUserId}:` +
          `${notice.companyId}:${notice.intentKey}`,
      }),
    );
  }
}
