import type { Provider } from "@nestjs/common";

import { ReceivedValuesReader } from "./channels/received-values.reader.js";
import { ReceivedPiecesReader, SoldPiecesReader } from "./channels/weekly-pieces.readers.js";
import { WeeklySalesReader } from "./channels/weekly-sales.reader.js";
import { PrismaReceivedValuesReader } from "./receipt/infrastructure/prisma-received-values.reader.js";
import {
  PrismaReceivedPiecesReader,
  PrismaSoldPiecesReader,
} from "./sales-history/infrastructure/prisma-weekly-pieces.readers.js";
import { PrismaWeeklySalesReader } from "./sales-history/infrastructure/prisma-weekly-sales.reader.js";

/**
 * **L'histoire des ventes et des entrées, câblée**
 * (`documentation/folie-shop/plan-stock.md`, § 10.3, § 10.3 bis) : des lectures
 * que le stock publie aux achats, qui en tirent leurs prévisions.
 */
export const SALES_HISTORY_PROVIDERS: readonly Provider[] = [
  { provide: WeeklySalesReader, useClass: PrismaWeeklySalesReader },
  { provide: SoldPiecesReader, useClass: PrismaSoldPiecesReader },
  { provide: ReceivedPiecesReader, useClass: PrismaReceivedPiecesReader },
  { provide: ReceivedValuesReader, useClass: PrismaReceivedValuesReader },
];

export const SALES_HISTORY_READINGS = [
  WeeklySalesReader,
  SoldPiecesReader,
  ReceivedPiecesReader,
  ReceivedValuesReader,
] as const;
