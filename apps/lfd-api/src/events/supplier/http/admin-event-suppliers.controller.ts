import {
  type CreateEventSupplierPayload,
  createEventSupplierPayloadSchema,
  type EventSupplierCreated,
  type EventSupplierView,
  type ReviseEventSupplierPayload,
  reviseEventSupplierPayloadSchema,
} from "@lfd/backoffice-contracts";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { ArchiveEventSupplierCommand } from "../application/commands/archive-event-supplier.command.js";
import { CreateEventSupplierCommand } from "../application/commands/create-event-supplier.command.js";
import { RestoreEventSupplierCommand } from "../application/commands/restore-event-supplier.command.js";
import { ReviseEventSupplierCommand } from "../application/commands/revise-event-supplier.command.js";
import { ListEventSuppliersQuery } from "../application/queries/list-event-suppliers.query.js";

/**
 * **Les fournisseurs des événements** — notre atelier et les autres entités, que
 * les lignes d'une commande citent. Sous la ressource `events`.
 */
@Controller("admin/event-suppliers")
@AdminSurface("events")
export class AdminEventSuppliersController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Par nom, archivés compris. */
  @Get()
  @AgentRead("Les fournisseurs des événements : notre atelier et les autres entités")
  list(): Promise<readonly EventSupplierView[]> {
    return this.queries.execute<ListEventSuppliersQuery, readonly EventSupplierView[]>(
      new ListEventSuppliersQuery(),
    );
  }

  /** `409` : nom pris, atelier déjà en vigueur, ou compte refusé. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body(new ZodBody(createEventSupplierPayloadSchema)) payload: CreateEventSupplierPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<EventSupplierCreated> {
    const id = await this.commands.execute<CreateEventSupplierCommand, string>(
      new CreateEventSupplierCommand(
        payload.name,
        payload.kind,
        payload.account,
        staffUserId,
        intentKey,
      ),
    );
    return { id };
  }

  @Put(":supplierId")
  @Idempotent("par nature : la requête pose l'ensemble ; rejouée, elle réécrit les mêmes valeurs")
  @HttpCode(HttpStatus.NO_CONTENT)
  async revise(
    @Param("supplierId") supplierId: string,
    @Body(new ZodBody(reviseEventSupplierPayloadSchema)) payload: ReviseEventSupplierPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ReviseEventSupplierCommand, void>(
      new ReviseEventSupplierCommand(supplierId, payload.name, payload.account, staffUserId),
    );
  }

  /** Archive : il ne se choisit plus, les lignes qui le citent le gardent. */
  @Delete(":supplierId")
  @Idempotent("par nature : un fournisseur déjà archivé garde son premier instant d'archivage")
  @HttpCode(HttpStatus.NO_CONTENT)
  async archive(
    @Param("supplierId") supplierId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ArchiveEventSupplierCommand, void>(
      new ArchiveEventSupplierCommand(supplierId, staffUserId),
    );
  }

  /** `409` : un autre atelier est en vigueur. */
  @Post(":supplierId/restore")
  @Idempotent("par nature : un fournisseur déjà en vigueur le reste, le rejeu n'écrit rien")
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(
    @Param("supplierId") supplierId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RestoreEventSupplierCommand, void>(
      new RestoreEventSupplierCommand(supplierId, staffUserId),
    );
  }
}
