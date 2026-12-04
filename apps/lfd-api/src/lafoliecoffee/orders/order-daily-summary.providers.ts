import type { Provider } from "@nestjs/common";

import { GetDayOrderMixHandler } from "./application/queries/get-day-order-mix.handler.js";
import { GetRegularAbsenteesHandler } from "./application/queries/get-regular-absentees.handler.js";
import { OrderRhythmReader } from "./domain/ports/order-rhythm.reader.js";
import { PrismaOrderRhythmReader } from "./infrastructure/prisma-order-rhythm.reader.js";
import { DayOrderMixReader } from "./domain/ports/day-order-mix.reader.js";
import { PrismaDayOrderMixReader } from "./infrastructure/prisma-day-order-mix.reader.js";

/**
 * Les providers de la **Synthèse du jour** (route `AdminDailySummaryController`).
 * À part du module, qui dépasse déjà la taille d'un fichier.
 */
export const ORDER_DAILY_SUMMARY_PROVIDERS: readonly Provider[] = [
  GetDayOrderMixHandler,
  GetRegularAbsenteesHandler,
  { provide: OrderRhythmReader, useClass: PrismaOrderRhythmReader },
  { provide: DayOrderMixReader, useClass: PrismaDayOrderMixReader },
];
