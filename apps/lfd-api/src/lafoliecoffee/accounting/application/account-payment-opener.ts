import { Injectable } from "@nestjs/common";

import {
  AccountPaymentOpening,
  type OpenedAccountPayer,
} from "../../account/domain/ports/account-payment-opening.js";
import { DomainEventPublisher } from "../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import { BillingPayerNotFoundError } from "../domain/errors/billing-mode-errors.js";
import {
  CollectionMeansRequiredError,
  NoIssuerForAccountPaymentError,
} from "../domain/errors/collection-means-errors.js";
import type { FirstMeansStanding } from "../domain/entities/payer-collection-means-history.js";
import { PayerCollectionMeansChangedEvent } from "../domain/events/collection-means.events.js";
import type { LegalEntitySubject } from "../domain/events/legal-entity.events.js";
import { BillingModeDatesReader } from "../domain/ports/billing-mode-dates.reader.js";
import { CollectionMandatesReader } from "../domain/ports/collection-mandates.reader.js";
import { InvoiceIssuersReader } from "../domain/ports/invoice-issuers.reader.js";
import { PayerBillingModesReader } from "../domain/ports/payer-billing-modes.reader.js";
import { PayerChangeLock } from "../domain/ports/payer-change-lock.js";
import { PayerCollectionMeansRepository } from "../domain/ports/payer-collection-means.repository.js";
import { PayerOrderHistoryReader } from "../domain/ports/payer-order-history.reader.js";
import { PayerStandingReader } from "../domain/ports/payer-standing.reader.js";
import { PendingBankReturnsReader } from "../domain/ports/pending-bank-returns.reader.js";
import {
  collectionMeansPayerOf,
  ensureMeansAllowedFor,
} from "../domain/services/collection-means-payer.js";
import { PayerTimeline } from "../domain/services/payer-timeline.js";
import type { CollectionMeans } from "../domain/value-objects/collection-means.js";

/** Le motif écrit à l'historique du moyen, que la fiche et le journal relisent. */
export const ACCOUNT_PAYMENT_MEANS_REASON = "Choisi avec le paiement au compte.";

/** Le geste, une fois le payeur et ses droits connus. */
interface Opening {
  readonly payer: OpenedAccountPayer;
  readonly means: CollectionMeans | null;
  readonly at: Date;
  readonly staffId: string;
  readonly facts: Pick<FirstMeansStanding, "opening" | "mandated">;
}

/**
 * Le côté comptable de l'accord du paiement au compte, qu'`account` déclare
 * (`AccountPaymentOpening`) : le premier choix du moyen chez chaque entité en
 * service, dans la transaction de l'appelant et sous le verrou du payeur.
 *
 * La situation du payeur se lit APRÈS le verrou et l'écriture de l'accord :
 * lue avant, elle refuserait la carte par lien à un client qu'on met au compte.
 */
@Injectable()
export class AccountPaymentOpener extends AccountPaymentOpening {
  constructor(
    private readonly issuers: InvoiceIssuersReader,
    private readonly standings: PayerStandingReader,
    private readonly mandates: CollectionMandatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerMeans: PayerCollectionMeansRepository,
    private readonly orderHistory: PayerOrderHistoryReader,
    private readonly bankReturns: PendingBankReturnsReader,
    private readonly lock: PayerChangeLock,
    private readonly ids: IdGenerator,
    private readonly events: DomainEventPublisher,
  ) {
    super();
  }

  async open(
    payer: OpenedAccountPayer,
    means: CollectionMeans | null,
    at: Date,
    staffId: string,
  ): Promise<void> {
    await this.lock.lock(payer.id);
    const standing = await this.standings.standingOf(payer.id, at);
    if (standing === null) {
      throw new BillingPayerNotFoundError(payer.id);
    }
    if (collectionMeansPayerOf(standing, at).followed) {
      return;
    }
    if (means !== null) {
      ensureMeansAllowedFor(standing, means);
    }
    const issuers = await this.issuers.activeIssuers();
    if (issuers.length === 0) {
      throw new NoIssuerForAccountPaymentError();
    }
    const facts = {
      opening: !(await this.orderHistory.hasEverOrdered(payer.id)),
      mandated: (await this.mandates.activeFor([payer.id])).length > 0,
    };
    for (const issuer of issuers) {
      await this.openAt(
        { id: issuer.legalEntityId, name: issuer.name },
        { payer, means, at, staffId, facts },
      );
    }
  }

  private async openAt(entity: LegalEntitySubject, opening: Opening): Promise<void> {
    const { payer, means, at, staffId, facts } = opening;
    const history = await this.payerMeans.load(entity.id, payer);
    if (means === null) {
      if (!history.chosen) {
        throw new CollectionMeansRequiredError(payer.name);
      }
      return;
    }
    const closures = PayerTimeline.of(
      await this.payerModes.segmentsOfPayer(entity.id, payer.id),
      await this.modeDates.timelinesOf(entity.id),
    );
    const change = history.chooseFirst(
      means,
      { segmentId: this.ids.next(), at, staffId, reason: ACCOUNT_PAYMENT_MEANS_REASON },
      closures,
      {
        ...facts,
        returnPending: await this.bankReturns.hasPendingReturn(entity.id, payer.id),
        pendingMode: closures.pendingChange(at),
        byAccounting: false,
      },
    );
    if (change === null) {
      return;
    }
    await this.payerMeans.save(history);
    await this.events.publishTraced(
      new PayerCollectionMeansChangedEvent(payer, entity, at, change),
    );
  }
}
