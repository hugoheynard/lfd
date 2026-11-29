import { BUSINESS_TIME_ZONE, type StaffPermission } from "@lfd/contracts";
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

const LONG_MOMENT = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: BUSINESS_TIME_ZONE,
});

/** Un retrait rattrapé, tel que la cloche le dit. */
export interface RecordedHandoverNotice {
  readonly adjustment: AccountingAdjustment;
  /** Le numéro de la commande, gravé par le retrait. */
  readonly reference: string;
  /** L'instant retenu pour le retrait. */
  readonly handedOverAt: Date;
  /** Faux : l'heure n'était pas connue, le retrait est daté de l'enregistrement. */
  readonly timeKnown: boolean;
}

/**
 * **La cloche des rattrapages**
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 19, « Le droit et la cloche ») : le superviseur est prévenu de chaque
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

  ringAfterCommit(notice: RecordedHandoverNotice): void {
    this.afterCommit.defer(() => this.work.track(this.ring(notice), RUNG), RUNG);
  }

  private async ring(notice: RecordedHandoverNotice): Promise<void> {
    const { adjustment } = notice;
    const author =
      (await this.authors.identify([adjustment.staffUserId])).nameOf(adjustment.staffUserId) ??
      adjustment.staffUserId;
    await this.notifier.notify([
      {
        kind: KIND,
        subject: `Rattrapage : retrait de ${notice.reference} enregistré après coup`,
        body: `${author} a enregistré le retrait de ${notice.reference} (${timeOf(notice)}). Motif : ${adjustment.reason.describe()}.`,
        link: `/commandes/${adjustment.orderId}`,
        idempotencyKey: `${KIND}:${adjustment.staffUserId}:${adjustment.intentKey}`,
        occurredAt: adjustment.recordedAt,
        audience: AUDIENCE,
      },
    ]);
  }
}

function timeOf(notice: RecordedHandoverNotice): string {
  return notice.timeKnown
    ? `retiré le ${LONG_MOMENT.format(notice.handedOverAt)}`
    : `heure non connue, enregistré le ${LONG_MOMENT.format(notice.handedOverAt)}`;
}
