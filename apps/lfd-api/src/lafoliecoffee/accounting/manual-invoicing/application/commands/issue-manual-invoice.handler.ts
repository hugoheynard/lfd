import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  CREATED_ID_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { ManualInvoiceSettingsReader } from "../../domain/ports/manual-invoice-settings.repository.js";
import { assertCalendarDay } from "../../domain/value-objects/calendar-day.js";
import { ManualInvoiceEmission } from "../manual-invoice-emission.js";
import { ManualInvoicePreparation } from "../manual-invoice-preparation.js";
import { IssueManualInvoiceCommand } from "./issue-manual-invoice.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const ISSUE_GESTURE = "accounting.manual-invoice.issue";

/**
 * **Émet une facture libre** (`plan-facture-libre.md`, § 2.4 à § 2.10) :
 * l'entité et l'activité choisies, l'acheteur — un client, ou un acheteur
 * ponctuel créé ici avec son compte —, les lignes calculées (ou offertes),
 * le moyen choisi. Dans UNE transaction : l'acheteur ponctuel et son code,
 * la facture (numéro compris), son activité (`manual_invoice`), le fait au
 * journal et le sceau de l'intention. Tout ce qui peut refuser se juge avant
 * le numéro : un refus de l'émission défait l'acheteur avec elle.
 *
 * **L'e-mail « Votre facture »** suit le réglage de l'entité (§ 2.12 nonies) :
 * en envoi manuel (le défaut), la retenue s'écrit dans la même transaction,
 * et l'abonné de `invoice.issued` ne fait que rendre le PDF ; « Envoyer la
 * facture » la fait partir. En envoi automatique, l'abonné envoie.
 *
 * La date (ou la période) de livraison est exigée et figée au corps v3 :
 * BT-72 pour un jour, BG-14 pour une période, et sur le PDF.
 *
 * @throws {ManualInvoiceActivityNotFoundError} @throws {LegalEntityNotFoundError}
 * @throws {ManualInvoiceArticleUnavailableError} @throws {ManualInvoiceMixedActivitiesError}
 * @throws {InvoiceIssuanceBlockedError} les refus des parties, en phrases.
 * @throws les refus du calcul, de l'acheteur et du moyen, nommés.
 */
@CommandHandler(IssueManualInvoiceCommand)
export class IssueManualInvoiceHandler implements ICommandHandler<
  IssueManualInvoiceCommand,
  string
> {
  constructor(
    private readonly preparation: ManualInvoicePreparation,
    private readonly emission: ManualInvoiceEmission,
    private readonly settings: ManualInvoiceSettingsReader,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  execute(command: IssueManualInvoiceCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: ISSUE_GESTURE,
        subject: intentSubject("manual-invoice", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.issue(command, seal),
    );
  }

  private async issue(
    command: IssueManualInvoiceCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const { payload } = command;
    const at = this.clock.now();
    assertCalendarDay("date de livraison", payload.deliveredOn);
    if (payload.deliveredUntil !== undefined) {
      assertCalendarDay("fin de livraison", payload.deliveredUntil);
    }
    const prepared = await this.preparation.prepare(payload, payload.payment.choice === "offered");
    const settings = await this.settings.of(payload.legalEntityId);
    const id = this.ids.next();
    await this.uow.run(async () => {
      await this.emission.emit({
        invoiceId: id,
        legalEntityId: payload.legalEntityId,
        context: prepared,
        buyer: payload.buyer,
        payment: payload.payment,
        deliveryPeriod: {
          start: payload.deliveredOn,
          end: payload.deliveredUntil ?? payload.deliveredOn,
        },
        deliveryAddressLines: payload.deliveryAddressLines ?? null,
        body: prepared.body,
        settings,
        staffId: command.staffId,
        at,
        issuedOn: instantToLocal(at).day,
      });
      await seal(id);
    });
    return id;
  }
}
