import type { Provider } from "@nestjs/common";

import { ReceivedQuantitiesReader } from "./channels/received-quantities.reader.js";
import { StockRevaluationDesk } from "./channels/stock-revaluation.desk.js";
import { CostVariances } from "./ledger/domain/ports/cost-variances.js";
import { SourceVariancesReader } from "./ledger/domain/ports/source-variances.reader.js";
import { PrismaCostVariances } from "./ledger/infrastructure/prisma-cost-variances.js";
import { PrismaSourceVariancesReader } from "./ledger/infrastructure/prisma-source-variances.reader.js";
import { PrismaReceivedQuantitiesReader } from "./receipt/infrastructure/prisma-received-quantities.reader.js";
import { PostingStockRevaluationDesk } from "./revaluation/application/stock-revaluation-desk.js";
import { EnteredReceiptsReader } from "./revaluation/domain/ports/entered-receipts.reader.js";
import { PrismaEnteredReceiptsReader } from "./revaluation/infrastructure/prisma-entered-receipts.reader.js";

/**
 * **Les coûts connus après la réception, câblés**
 * (`documentation/folie-shop/plan-stock.md`, § 4.5, § 4.7, § 9.2) : ce que les
 * achats lisent du reçu, et le comptoir par lequel un frais tardif ou un écart
 * de facture revalorise le stock.
 */
export const REVALUATION_PROVIDERS: readonly Provider[] = [
  { provide: CostVariances, useClass: PrismaCostVariances },
  { provide: SourceVariancesReader, useClass: PrismaSourceVariancesReader },
  { provide: EnteredReceiptsReader, useClass: PrismaEnteredReceiptsReader },
  { provide: ReceivedQuantitiesReader, useClass: PrismaReceivedQuantitiesReader },
  { provide: StockRevaluationDesk, useClass: PostingStockRevaluationDesk },
];
