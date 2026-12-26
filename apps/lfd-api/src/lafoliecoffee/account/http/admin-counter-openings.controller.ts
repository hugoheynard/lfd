import type { CounterOpeningsView } from "@lfd/backoffice-contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { GetCounterOpeningsQuery } from "../application/queries/get-counter-openings.query.js";

/**
 * Ce que le comptoir peut ouvrir, lu par l'agent sous son seul droit
 * (`b2b_counter:read`) : il n'a pas celui de lire les réglages
 * (`plan-comptes-du-comptoir.md`, § 3.8).
 */
@Controller("admin/counter/openings")
@AdminSurface("b2b_counter")
export class AdminCounterOpeningsController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Ce que le comptoir peut ouvrir : compte au comptoir, nouveau prospect")
  read(): Promise<CounterOpeningsView> {
    return this.queries.execute<GetCounterOpeningsQuery, CounterOpeningsView>(
      new GetCounterOpeningsQuery(),
    );
  }
}
