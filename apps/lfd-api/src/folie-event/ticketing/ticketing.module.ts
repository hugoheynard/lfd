import { Module } from "@nestjs/common";

import { SeatStock } from "./seats/domain/ports/seat-stock.js";
import { PrismaSeatStock } from "./seats/infrastructure/prisma-seat-stock.js";

/**
 * **La billetterie** — ce qui a été donné : la jauge des places prises
 * (`documentation/folie-event/plan-e2.md`, § 5). Le programme dit ce qui se
 * vend ; la billetterie ne lit aucune de ses tables, et le programme aucune
 * des siennes. Ses lectures pour le programme sont dans `channels/`.
 */
@Module({
  providers: [{ provide: SeatStock, useClass: PrismaSeatStock }],
})
export class FolieEventTicketingModule {}
