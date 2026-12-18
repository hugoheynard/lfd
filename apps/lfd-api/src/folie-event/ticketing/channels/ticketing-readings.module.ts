import { Module } from "@nestjs/common";

import { PrismaTakenSeats } from "../seats/infrastructure/prisma-taken-seats.js";
import { TakenSeats } from "./taken-seats.js";

/**
 * Les lectures de la billetterie, branchées pour qui les importe. Un module à
 * part du module de la billetterie : le programme les lit, et la billetterie
 * lira le programme ; deux modules qui s'importeraient l'un l'autre ne se
 * construiraient pas.
 */
@Module({
  providers: [{ provide: TakenSeats, useClass: PrismaTakenSeats }],
  exports: [TakenSeats],
})
export class TicketingReadingsModule {}
