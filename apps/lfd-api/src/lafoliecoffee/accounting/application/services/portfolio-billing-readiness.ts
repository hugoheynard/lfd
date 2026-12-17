import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { InHousePayersReader } from "../../../account/domain/ports/in-house-payers.reader.js";
import {
  CustomerBillingReadinessReader,
  type CustomerBillingReadiness,
} from "../../domain/ports/customer-billing-readiness.reader.js";
import { InvoiceIssuersReader } from "../../domain/ports/invoice-issuers.reader.js";
import {
  MandateStandingsReader,
  type CompanyDebitPapers,
} from "../../domain/ports/mandate-standings.reader.js";
import { PayerStandingsReader } from "../../domain/ports/payer-standings.reader.js";
import { PayersCollectionMeansReader } from "../../domain/ports/payers-collection-means.reader.js";
import { StatementBuyerReader } from "../../domain/ports/statement-buyer.reader.js";
import { collectionMeansAt } from "../../domain/services/collection-means-timeline.js";
import { payerIssuanceBlockers } from "../../domain/services/invoice-issuance-blockers.js";

const TRANSFER = "bank_transfer";
const NO_PAPERS: CompanyDebitPapers = { hasBankAccount: false, mandate: null };

/** Réunit, une lecture par question et jamais une par société, ce que l'émission jugerait. */
@Injectable()
export class PortfolioBillingReadiness extends CustomerBillingReadinessReader {
  constructor(
    private readonly standings: PayerStandingsReader,
    private readonly issuers: InvoiceIssuersReader,
    private readonly buyers: StatementBuyerReader,
    private readonly means: PayersCollectionMeansReader,
    private readonly mandates: MandateStandingsReader,
    private readonly inHouse: InHousePayersReader,
    private readonly clock: Clock,
  ) {
    super();
  }

  async all(): Promise<readonly CustomerBillingReadiness[]> {
    const now = this.clock.now();
    const [standings, issuers, papers] = await Promise.all([
      this.standings.allAt(now),
      this.issuers.activeIssuers(),
      this.mandates.all(),
    ]);
    const payerOf = new Map(
      standings.map(({ companyId, follows }) => [companyId, follows[0]?.payerId ?? companyId]),
    );
    const payerIds = [...new Set(payerOf.values())];
    const [buyers, inHouse, ...meansByIssuer] = await Promise.all([
      this.buyers.buyersOf(payerIds),
      this.inHouse.inHouseAmong(payerIds),
      ...issuers.map((issuer) => this.means.entriesOfPayers(issuer.legalEntityId, payerIds)),
    ]);

    return [...payerOf].map(([companyId, payerCompanyId]) => {
      const own = papers.get(companyId) ?? NO_PAPERS;
      const payers = papers.get(payerCompanyId) ?? NO_PAPERS;
      return {
        companyId,
        payerCompanyId,
        inHouse: inHouse.has(payerCompanyId),
        blockers: payerIssuanceBlockers(issuers, buyers.get(payerCompanyId) ?? null),
        paysByTransfer:
          meansByIssuer.length > 0 &&
          meansByIssuer.every(
            (entries) =>
              collectionMeansAt(entries.get(payerCompanyId) ?? [], now).means === TRANSFER,
          ),
        papers: {
          hasBankAccount: own.hasBankAccount || payers.hasBankAccount,
          mandate: own.mandate ?? payers.mandate,
        },
      };
    });
  }
}
