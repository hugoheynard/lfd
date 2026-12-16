import {
  type DeliveryZoneWindowsPayload,
  deliveryZoneWindowsPayloadSchema,
  type DeliveryZoneWindowsView,
  type PostalCodeWindowSourceView,
} from "@lfd/contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import {
  AdminSurface,
  RequireAnyPermission,
} from "../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { ListPostalCodeWindowSourcesQuery } from "../application/list-postal-code-window-sources.query.js";
import { GetDeliveryZoneWindowsQuery } from "../application/get-delivery-zone-windows.query.js";
import { SaveDeliveryZoneWindowsCommand } from "../application/save-delivery-zone-windows.command.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/** Une fiche client a une poignée d'adresses ; au-delà, l'appel est une faute. */
const MAX_POSTAL_CODES = 50;

/**
 * `?postalCodes=73150,73000` — la forme seulement : un code qu'aucune zone ne
 * couvre rend `commercial`, comme à la passation.
 */
const windowSourcesSchema = z.object({
  postalCodes: z
    .string()
    .transform((raw) =>
      raw
        .split(",")
        .map((code) => code.trim())
        .filter((code) => code !== ""),
    )
    .pipe(
      z
        .array(z.string().max(10))
        .min(1, "au moins un code postal")
        .max(MAX_POSTAL_CODES, `au plus ${MAX_POSTAL_CODES} codes postaux`),
    ),
});

/**
 * La grille de **fenêtres de livraison** d'une zone (plan
 * `documentation/livraisons/plan-fenetres-par-zone.md`, § 3.5) : la source
 * — du commercial ou générées — et les règles. Périmètre `delivery_fee`,
 * celui que le plan nomme.
 */
@Controller("admin/delivery-zones")
@AdminSurface("delivery_fee")
export class AdminDeliveryZoneWindowsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * La source des fenêtres de la zone de chaque code postal — la fiche client
   * grise les fenêtres du commercial qu'une zone générée remplace. Ouverte
   * aussi au droit de la fiche client (`b2b_companies:read`) : qui lit les
   * adresses d'un client doit savoir lesquelles ne valent plus, sans recevoir
   * le droit de régler les zones.
   */
  @Get("window-sources")
  @AgentRead("D'où viennent les fenêtres de livraison de chaque code postal donné")
  @RequireAnyPermission("delivery_fee:read", "b2b_companies:read")
  windowSources(
    @Query(new ZodQuery(windowSourcesSchema)) query: z.infer<typeof windowSourcesSchema>,
  ): Promise<readonly PostalCodeWindowSourceView[]> {
    return this.queries.execute<
      ListPostalCodeWindowSourcesQuery,
      readonly PostalCodeWindowSourceView[]
    >(new ListPostalCodeWindowSourcesQuery(query.postalCodes));
  }

  @Get(":id/windows")
  @AgentRead("Les fenêtres horaires d'une zone de livraison, et leurs règles")
  windows(@Param("id") id: string): Promise<DeliveryZoneWindowsView> {
    return this.queries.execute<GetDeliveryZoneWindowsQuery, DeliveryZoneWindowsView>(
      new GetDeliveryZoneWindowsQuery(id),
    );
  }

  /** Enregistre la grille en bloc : le chevauchement se juge sur l'ensemble. */
  @Put(":id/windows")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "remplace la grille en bloc : rejouée, la même requête trouve la grille identique (DeliveryZoneSchedule.replace rend false) et rien n'est écrit",
  )
  async save(
    @Param("id") id: string,
    @Body(new ZodBody(deliveryZoneWindowsPayloadSchema)) payload: DeliveryZoneWindowsPayload,
  ): Promise<void> {
    await this.commands.execute<SaveDeliveryZoneWindowsCommand, void>(
      new SaveDeliveryZoneWindowsCommand(id, payload),
    );
  }
}
