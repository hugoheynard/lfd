import type { Provider, Type } from "@nestjs/common";

import { GetEventFunnelHandler } from "./application/get-event-funnel.js";
import { RecordScreenStepsHandler } from "./application/record-screen-steps.js";
import { FunnelReader } from "./domain/ports/funnel.reader.js";
import { FunnelTally } from "./domain/ports/funnel-tally.js";
import { AdminFunnelController } from "./http/admin-funnel.controller.js";
import { PublicFunnelController } from "./http/public-funnel.controller.js";
import { PrismaFunnelReader, PrismaFunnelTally } from "./infrastructure/prisma-funnel.js";

/**
 * **Le parcours d'achat** (`plan-e4.md`, § 5.7) : un compteur sans personne,
 * que les gestes de la vente font monter dans leur transaction et que l'écran
 * nourrit de ce qu'il voit. Rangé à part pour que le module de la billetterie
 * reste lisible.
 */
export const FUNNEL_CONTROLLERS: readonly Type[] = [PublicFunnelController, AdminFunnelController];

export const FUNNEL_PROVIDERS: readonly Provider[] = [
  { provide: FunnelTally, useClass: PrismaFunnelTally },
  { provide: FunnelReader, useClass: PrismaFunnelReader },
  RecordScreenStepsHandler,
  GetEventFunnelHandler,
];
