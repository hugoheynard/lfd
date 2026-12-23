import type { Provider } from "@nestjs/common";

import { FolieEventSeatingApplication } from "./application/folie-event-seating-application.js";
import { SeatableTickets } from "./domain/ports/seatable-tickets.js";
import { PrismaSeatableTickets } from "./infrastructure/prisma-seatable-tickets.js";

/** Ce que la billetterie répond au plan de table (`plan-de-table.md`, § 9). */
export const SEATING_PROVIDERS: readonly Provider[] = [
  { provide: SeatableTickets, useClass: PrismaSeatableTickets },
  FolieEventSeatingApplication,
];
