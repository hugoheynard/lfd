import type { Provider, Type } from "@nestjs/common";

import { SoldTickets, TakenSeats } from "../channels/index.js";
import { PrismaSoldTickets } from "../tickets/infrastructure/prisma-sold-tickets.js";
import { PrismaTakenSeats } from "../seats/infrastructure/prisma-taken-seats.js";
import { GetFolieEventDashboardHandler } from "./application/get-dashboard.js";
import { GetTicketingTotalsHandler } from "./application/get-ticketing-totals.js";
import { WarnOfSpacesHandler } from "./application/warn-of-spaces.js";
import { SalesReader } from "./domain/ports/sales.reader.js";
import { AdminDashboardController } from "./http/admin-dashboard.controller.js";
import { PrismaSalesReader } from "./infrastructure/prisma-sales.reader.js";

/** **La première page de Folie Event** (`tableau-de-bord.md`) : une lecture, rangée à part. */
export const DASHBOARD_CONTROLLERS: readonly Type[] = [AdminDashboardController];

export const DASHBOARD_PROVIDERS: readonly Provider[] = [
  { provide: SalesReader, useClass: PrismaSalesReader },
  // Sans état : la lecture publiée au programme (`TicketingReadingsModule`), branchée ici aussi.
  { provide: TakenSeats, useClass: PrismaTakenSeats },
  { provide: SoldTickets, useClass: PrismaSoldTickets },
  GetFolieEventDashboardHandler,
  WarnOfSpacesHandler,
  GetTicketingTotalsHandler,
];
