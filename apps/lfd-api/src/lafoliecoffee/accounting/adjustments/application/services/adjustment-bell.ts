import type { StaffPermission } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { AfterCommit } from "../../../../../platform/database/after-commit.js";
import { BackgroundWork } from "../../../../../platform/events/background-work.js";
import { StaffAuthorDirectory } from "../../../../../staff/directory/domain/staff-author-directory.js";
import { StaffNotifier } from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import type { AccountingAdjustment } from "../../domain/entities/accounting-adjustment.js";

/** Qui reçoit : qui voit la page des rattrapages. Résolu à l'envoi par la cloche. */
const AUDIENCE: StaffPermission = "b2b_accounting_adjustments:read";

const KIND = "accounting.adjustment";
const RUNG = "accounting-adjustment-bell";

/** Où mène la notice d'un lot : la liste « À constater » des commandes. */
const TO_CONFIRM_LINK = "/commandes/a-constater";

/**
 * Ce que la cloche dit d'un rattrapage : son objet, et sa phrase, l'auteur
 * nommé à l'envoi. Chaque geste écrit la sienne (`adjustment-notices.ts`) :
 * un geste neuf ajoute ses mots, la cloche ne change pas.
 */
export interface AdjustmentNotice {
  readonly adjustment: AccountingAdjustment;
  readonly subject: string;
  /** La phrase, `author` étant le nom de qui a fait le geste (son id faute de nom). */
  readonly bodyBy: (author: string) => string;
}

/**
 * Ce que la cloche dit d'un **lot** de rattrapages : une notice pour l'appel
 * entier, plutôt qu'une par commande. Sa clé est celle de l'appel — un appel
 * rejoué ne sonne qu'une fois.
 */
export interface AdjustmentBatchNotice {
  readonly staffUserId: string;
  /** La clé d'intention de l'appel groupé. */
  readonly batchKey: string;
  readonly occurredAt: Date;
  readonly subject: string;
  /** La phrase, `author` étant le nom de qui a fait le geste (son id faute de nom). */
  readonly bodyBy: (author: string) => string;
}

/**
 * **La cloche des rattrapages**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`, « Le droit et la cloche ») : le superviseur est prévenu de chaque
 * rattrapage, avec le motif et un lien vers la commande. Aucune validation
 * n'est attendue — le geste est fait, la cloche le rend visible.
 *
 * Elle sonne APRÈS la validation (`AfterCommit`) : `notify` pousse dès
 * l'appel, et un geste refusé ou annulé ne doit prévenir personne. Un envoi
 * qui échoue est journalisé par `BackgroundWork` et ne défait pas le geste.
 *
 * Clé `accounting.adjustment:<auteur>:<clé d'intention>` : un geste rejoué ne
 * sonne qu'une fois — la clé d'intention n'est unique que par auteur.
 */
@Injectable()
export class AdjustmentBell {
  constructor(
    private readonly notifier: StaffNotifier,
    private readonly authors: StaffAuthorDirectory,
    private readonly afterCommit: AfterCommit,
    private readonly work: BackgroundWork,
  ) {}

  ringAfterCommit(notice: AdjustmentNotice): void {
    const { adjustment } = notice;
    this.defer({
      staffUserId: adjustment.staffUserId,
      intentKey: adjustment.intentKey,
      occurredAt: adjustment.recordedAt,
      subject: notice.subject,
      bodyBy: notice.bodyBy,
      link: `/commandes/${adjustment.orderId}`,
    });
  }

  /**
   * Sonne la notice d'un lot, une fois les commandes validées chacune dans sa
   * transaction : l'appelant n'est plus dans aucune, et la notice part tout
   * de suite (en arrière-plan).
   */
  ringBatchAfterCommit(notice: AdjustmentBatchNotice): void {
    this.defer({
      staffUserId: notice.staffUserId,
      intentKey: notice.batchKey,
      occurredAt: notice.occurredAt,
      subject: notice.subject,
      bodyBy: notice.bodyBy,
      link: TO_CONFIRM_LINK,
    });
  }

  private defer(ringing: Ringing): void {
    this.afterCommit.defer(() => this.work.track(this.ring(ringing), RUNG), RUNG);
  }

  private async ring(ringing: Ringing): Promise<void> {
    const author =
      (await this.authors.identify([ringing.staffUserId])).nameOf(ringing.staffUserId) ??
      ringing.staffUserId;
    await this.notifier.notify([
      {
        kind: KIND,
        subject: ringing.subject,
        body: ringing.bodyBy(author),
        link: ringing.link,
        idempotencyKey: `${KIND}:${ringing.staffUserId}:${ringing.intentKey}`,
        occurredAt: ringing.occurredAt,
        audience: AUDIENCE,
      },
    ]);
  }
}

/** Ce qu'une sonnerie envoie, d'un rattrapage ou d'un lot. */
interface Ringing {
  readonly staffUserId: string;
  readonly intentKey: string;
  readonly occurredAt: Date;
  readonly subject: string;
  readonly bodyBy: (author: string) => string;
  readonly link: string;
}
