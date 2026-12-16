import {
  declareNeverSentPayloadSchema,
  redoClosureBatchesPayloadSchema,
  sendClosureBatchesPayloadSchema,
  type ConstitutedBatchesView,
  type DeclareNeverSentPayload,
  type RedoClosureBatchesPayload,
  type SendClosureBatchesPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { DeclareCollectionBatchNeverSentCommand } from "../application/commands/declare-collection-batch-never-sent.command.js";
import { RedoCollectionBatchesCommand } from "../application/commands/redo-collection-batches.command.js";
import { SendCollectionBatchesCommand } from "../application/commands/send-collection-batches.command.js";
import { parsePeriodClosure } from "../domain/services/invoicing-closures.js";

/**
 * **Les fichiers d'une clôture, d'un seul geste** (plan
 * `documentation/comptabilite/prelevement/plan-procedure-simplifiee.md`, § 2.4) :
 * les envoyer, les refaire, dire qu'un fichier n'est jamais parti. Tout écrit,
 * donc tout demande `b2b_accounting:write`. Aucun écran ne les appelle encore.
 */
@Controller("admin/accounting/collection")
@AdminSurface("b2b_accounting")
export class AdminCollectionClosuresController {
  constructor(private readonly commands: CommandBus) {}

  /** Tous les fichiers prêts de la clôture passent envoyés, ou aucun ; 409 nommé sinon. */
  @Post("closures/send")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition, sous le verrou des lots : rejouée, aucun lot n'est plus constitué et la commande refuse (409) avant toute écriture ni fait",
  )
  async send(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(sendClosureBatchesPayloadSchema)) payload: SendClosureBatchesPayload,
  ): Promise<void> {
    await this.commands.execute<SendCollectionBatchesCommand, void>(
      new SendCollectionBatchesCommand(
        payload.legalEntityId,
        parsePeriodClosure(payload.periodClosesAt),
        staffUserId,
      ),
    );
  }

  /** Une fois par intention : la même clé rend les mêmes lots. */
  @Post("closures/redo")
  async redo(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(redoClosureBatchesPayloadSchema)) payload: RedoClosureBatchesPayload,
    @IntentKey() intentKey: string,
  ): Promise<ConstitutedBatchesView> {
    const batchIds = await this.commands.execute<RedoCollectionBatchesCommand, readonly string[]>(
      new RedoCollectionBatchesCommand(
        payload.legalEntityId,
        parsePeriodClosure(payload.periodClosesAt),
        payload.notSentAttested,
        staffUserId,
        intentKey,
      ),
    );
    return { batchIds };
  }

  /** « Je ne l'ai pas envoyé » — l'attestation est exigée par la forme. */
  @Post("batches/:id/never-sent")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition, sous le verrou du lot : rejouée, le lot n'est plus déposé et l'agrégat refuse (409) avant toute libération ni fait",
  )
  async neverSent(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Body(new ZodBody(declareNeverSentPayloadSchema)) _payload: DeclareNeverSentPayload,
  ): Promise<void> {
    await this.commands.execute<DeclareCollectionBatchNeverSentCommand, void>(
      new DeclareCollectionBatchNeverSentCommand(id, staffUserId),
    );
  }
}
