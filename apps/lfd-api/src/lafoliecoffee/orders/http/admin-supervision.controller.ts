import {
  type CustomerNudgesQuery,
  customerNudgesQuerySchema,
  type CustomerNudgesView,
  type DaySupervisionQuery,
  daySupervisionQuerySchema,
  type DaySupervisionView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetCustomerNudgesQuery } from "../application/queries/get-customer-nudges.query.js";
import { GetDaySupervisionQuery } from "../application/queries/get-day-supervision.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * La **Supervision du jour** — une vue en lecture seule, à part des postes de
 * terrain (`documentation/supervision/architecture-supervision-du-jour.md`).
 *
 * Sa propre ressource, `b2b_supervision`, et non `b2b_orders` : elle ouvre le
 * nom des clients du jour, sans lignes ni montants, à qui n'a pas forcément
 * le droit de lire les commandes.
 */
@Controller("admin/supervision")
@AdminSurface("b2b_supervision")
export class AdminSupervisionController {
  constructor(private readonly queries: QueryBus) {}

  /**
   * Une date de SERVICE (retrait ou livraison), pas de commande. Absente, le
   * jour courant du serveur à Paris : l'écran n'a pas à choisir sa journée.
   */
  @Get("day")
  @AgentRead("La Supervision d'un jour : toutes les commandes à servir et leur avancement")
  day(
    @Query(new ZodQuery(daySupervisionQuerySchema)) query: DaySupervisionQuery,
  ): Promise<DaySupervisionView> {
    return this.queries.execute<GetDaySupervisionQuery, DaySupervisionView>(
      new GetDaySupervisionQuery(query.date),
    );
  }

  /**
   * **Les relances d'un retrait en retard** d'une date de service (Hugo,
   * 2026-10-25) : leurs délais, et qui a déjà fait quoi. La date est
   * OBLIGATOIRE — l'écran la tient de `day`. Aucun contact : un nom de
   * l'équipe et un instant.
   */
  @Get("customer-nudges")
  @AgentRead("Les relances de retrait en retard d'un jour, faites et à faire")
  customerNudges(
    @Query(new ZodQuery(customerNudgesQuerySchema)) query: CustomerNudgesQuery,
  ): Promise<CustomerNudgesView> {
    return this.queries.execute<GetCustomerNudgesQuery, CustomerNudgesView>(
      new GetCustomerNudgesQuery(query.date),
    );
  }
}
