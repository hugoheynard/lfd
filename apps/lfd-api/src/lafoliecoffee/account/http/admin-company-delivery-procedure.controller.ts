import {
  type CreatedDeliveryStepResponse,
  type DeliveryProcedureOrderPayload,
  deliveryProcedureOrderPayloadSchema,
  type DeliveryProcedureView,
  type DeliveryStepFields,
  deliveryStepFieldsSchema,
  type DeliveryStepRevisionFields,
  deliveryStepRevisionFieldsSchema,
} from "@lfd/contracts";
import {
  type AddressCrateDeliveryPayload,
  addressCrateDeliveryPayloadSchema,
  type AddressCrateDeliveryView,
  type AddressDoorstepRulePayload,
  addressDoorstepRulePayloadSchema,
  type AddressDoorstepRuleView,
} from "@lfd/backoffice-contracts";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { AddDeliveryStepByStaffCommand } from "../application/commands/add-delivery-step-by-staff.command.js";
import { RemoveDeliveryStepByStaffCommand } from "../application/commands/remove-delivery-step-by-staff.command.js";
import { ReorderDeliveryStepsByStaffCommand } from "../application/commands/reorder-delivery-steps-by-staff.command.js";
import { ReviseDeliveryStepByStaffCommand } from "../application/commands/revise-delivery-step-by-staff.command.js";
import type { DeliveryStepPhotoDownload } from "../application/queries/delivery-procedure-reading.js";
import { SetDeliveryCrateByStaffCommand } from "../application/commands/set-delivery-crate-by-staff.command.js";
import { GetDeliveryCrateForStaffQuery } from "../application/queries/get-delivery-crate-for-staff.query.js";
import { SetDeliveryDoorstepRuleByStaffCommand } from "../application/commands/set-delivery-doorstep-rule-by-staff.command.js";
import { GetDeliveryDoorstepRuleForStaffQuery } from "../application/queries/get-delivery-doorstep-rule-for-staff.query.js";
import { GetDeliveryProcedureForStaffQuery } from "../application/queries/get-delivery-procedure-for-staff.query.js";
import { GetDeliveryStepPhotoForStaffQuery } from "../application/queries/get-delivery-step-photo-for-staff.query.js";
import {
  photoBytesOf,
  servePhoto,
  type UploadedPhotoPart,
} from "../../shared/photo-cards/http/photo-card-http.js";
import { deliveryStepPhotoUpload } from "./delivery-procedure-http.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

const PROCEDURE = ":companyId/delivery-addresses/:addressId/procedure";
const DOORSTEP_RULE = ":companyId/delivery-addresses/:addressId/doorstep-rule";
const CRATE_DELIVERY = ":companyId/delivery-addresses/:addressId/crate-delivery";

/**
 * **La procédure de livraison** d'une adresse, côté staff.
 *
 * Mêmes chemins que la surface client sous `admin/companies`, même préfixe
 * que {@link AdminCompanyPiecesController} — mais plus sa ressource :
 * `delivery_procedures` depuis le 2026-10-01 (`documentation/livraisons/droits/plan-droits-par-geste.md`, DG-D1).
 * La bascule l'a donnée au même niveau à chaque rôle qui tenait
 * `b2b_companies`. Aucun mur membership ; chaque écriture inscrit son fait au
 * journal, dans sa transaction.
 *
 * Il a réglé aussi **« dépôt autorisé »** sur l'adresse (`a-la-porte.md`,
 * AP-D5) du 2026-10-01 au 2026-10-26 : la règle du dépôt ne le lit plus
 * (« dépôt A »), et Hugo a retiré la route et l'écran ce jour-là.
 * Depuis le 2026-10-01, la **décision réglée d'avance à la porte** de l'adresse
 * (B3 bis, LB-Q6) : le commercial seul, le client ne la règle ni ne la lit.
 */
@Controller("admin/companies")
@AdminSurface("delivery_procedures")
export class AdminCompanyDeliveryProcedureController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get(PROCEDURE)
  @AgentRead("La procédure de livraison d'une adresse de client, étape par étape")
  async read(
    @Param("companyId") companyId: string,
    @Param("addressId") addressId: string,
  ): Promise<DeliveryProcedureView> {
    return this.queries.execute<GetDeliveryProcedureForStaffQuery, DeliveryProcedureView>(
      new GetDeliveryProcedureForStaffQuery(companyId, addressId),
    );
  }

  @Get(DOORSTEP_RULE)
  @AgentRead("La règle en cas d'absence à une adresse de client")
  async readDoorstepRule(
    @Param("companyId") companyId: string,
    @Param("addressId") addressId: string,
  ): Promise<AddressDoorstepRuleView> {
    return this.queries.execute<GetDeliveryDoorstepRuleForStaffQuery, AddressDoorstepRuleView>(
      new GetDeliveryDoorstepRuleForStaffQuery(companyId, addressId),
    );
  }

  @Put(DOORSTEP_RULE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose la règle de porte : rejouée, `setDoorstepRule` ne change rien et le handler sort sans écrire ni journaliser",
  )
  async setDoorstepRule(
    @Param("companyId") companyId: string,
    @Param("addressId") addressId: string,
    @Body(new ZodBody(addressDoorstepRulePayloadSchema)) payload: AddressDoorstepRulePayload,
  ): Promise<void> {
    await this.commands.execute<SetDeliveryDoorstepRuleByStaffCommand, void>(
      new SetDeliveryDoorstepRuleByStaffCommand(companyId, addressId, payload.rule),
    );
  }

  @Get(CRATE_DELIVERY)
  @AgentRead("Si une adresse de client est livrée en caisses à récupérer")
  async readCrateDelivery(
    @Param("companyId") companyId: string,
    @Param("addressId") addressId: string,
  ): Promise<AddressCrateDeliveryView> {
    return this.queries.execute<GetDeliveryCrateForStaffQuery, AddressCrateDeliveryView>(
      new GetDeliveryCrateForStaffQuery(companyId, addressId),
    );
  }

  @Put(CRATE_DELIVERY)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose la livraison en caisse : rejouée, `setCrateDelivery` ne change rien et le handler sort sans écrire ni journaliser",
  )
  async setCrateDelivery(
    @Param("companyId") companyId: string,
    @Param("addressId") addressId: string,
    @Body(new ZodBody(addressCrateDeliveryPayloadSchema)) payload: AddressCrateDeliveryPayload,
  ): Promise<void> {
    await this.commands.execute<SetDeliveryCrateByStaffCommand, void>(
      new SetDeliveryCrateByStaffCommand(companyId, addressId, payload.crate),
    );
  }

  @Post(`${PROCEDURE}/steps`)
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(deliveryStepPhotoUpload())
  async addStep(
    @Param("companyId") companyId: string,
    @Param("addressId") addressId: string,
    @Body(new ZodBody(deliveryStepFieldsSchema)) fields: DeliveryStepFields,
    @UploadedFile() photo: UploadedPhotoPart | undefined,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<CreatedDeliveryStepResponse> {
    const id = await this.commands.execute<AddDeliveryStepByStaffCommand, string>(
      new AddDeliveryStepByStaffCommand(
        companyId,
        addressId,
        fields,
        photoBytesOf(photo),
        staffUserId,
        intentKey,
      ),
    );
    return { id };
  }

  @Patch(`${PROCEDURE}/steps/:stepId`)
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseInterceptors(deliveryStepPhotoUpload())
  async reviseStep(
    @Param("companyId") companyId: string,
    @Param("addressId") addressId: string,
    @Param("stepId") stepId: string,
    @Body(new ZodBody(deliveryStepRevisionFieldsSchema)) fields: DeliveryStepRevisionFields,
    @UploadedFile() photo: UploadedPhotoPart | undefined,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<ReviseDeliveryStepByStaffCommand, void>(
      new ReviseDeliveryStepByStaffCommand(
        companyId,
        addressId,
        stepId,
        { title: fields.title, body: fields.body },
        fields.removePhoto === "true",
        photoBytesOf(photo),
        staffUserId,
        intentKey,
      ),
    );
  }

  @Delete(`${PROCEDURE}/steps/:stepId`)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "retire l'étape : rejouée, elle n'existe plus et le geste est refusé (404) sans rien écrire ni journaliser",
  )
  async removeStep(
    @Param("companyId") companyId: string,
    @Param("addressId") addressId: string,
    @Param("stepId") stepId: string,
  ): Promise<void> {
    await this.commands.execute<RemoveDeliveryStepByStaffCommand, void>(
      new RemoveDeliveryStepByStaffCommand(companyId, addressId, stepId),
    );
  }

  @Put(`${PROCEDURE}/order`)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "range les étapes dans l'ordre donné : rejoué, l'ordre est déjà celui-là et rien n'est écrit ni journalisé",
  )
  async reorder(
    @Param("companyId") companyId: string,
    @Param("addressId") addressId: string,
    @Body(new ZodBody(deliveryProcedureOrderPayloadSchema)) payload: DeliveryProcedureOrderPayload,
  ): Promise<void> {
    await this.commands.execute<ReorderDeliveryStepsByStaffCommand, void>(
      new ReorderDeliveryStepsByStaffCommand(companyId, addressId, payload.stepIds),
    );
  }

  @Get(`${PROCEDURE}/steps/:stepId/photo`)
  async photo(
    @Param("companyId") companyId: string,
    @Param("addressId") addressId: string,
    @Param("stepId") stepId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const photo = await this.queries.execute<
      GetDeliveryStepPhotoForStaffQuery,
      DeliveryStepPhotoDownload
    >(new GetDeliveryStepPhotoForStaffQuery(companyId, addressId, stepId));
    return servePhoto(res, photo);
  }
}
