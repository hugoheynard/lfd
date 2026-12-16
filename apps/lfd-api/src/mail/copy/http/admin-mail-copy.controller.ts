import {
  mailCopyDraftPayloadSchema,
  mailCopyPreviewQuerySchema,
  mailCopyResetPayloadSchema,
  mailCopyTrialPayloadSchema,
  mailSectionOrderDraftPayloadSchema,
  mailSectionOrderResetPayloadSchema,
  type MailCopyAdminView,
  type MailCopyDraftPayload,
  type MailCopyPreviewQuery,
  type MailCopyPreviewView,
  type MailCopyPublishedView,
  type MailCopyResetPayload,
  type MailCopyTrialPayload,
  type MailSectionOrderDraftPayload,
  type MailSectionOrderResetPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { PublishMailCopyCommand } from "../application/commands/publish-mail-copy.command.js";
import { ResetMailCopyDraftCommand } from "../application/commands/reset-mail-copy-draft.command.js";
import { ResetMailSectionOrderDraftCommand } from "../application/commands/reset-mail-section-order-draft.command.js";
import { SaveMailCopyDraftCommand } from "../application/commands/save-mail-copy-draft.command.js";
import { SaveMailSectionOrderDraftCommand } from "../application/commands/save-mail-section-order-draft.command.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { SendMailCopyTrialCommand } from "../application/commands/send-mail-copy-trial.command.js";
import { GetMailCopyAdminQuery } from "../application/queries/get-mail-copy-admin.query.js";
import { GetMailCopyPreviewQuery } from "../application/queries/get-mail-copy-preview.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Édition **staff** des textes des e-mails (plan
 * `documentation/contenu-ecommerce/plan-textes-des-e-mails.md`, E2) — sous le
 * droit des textes de la boutique, `b2b_storefront` (C7) : `read` pour voir et
 * prévisualiser, `write` pour modifier, publier et s'envoyer un essai.
 *
 * Les écritures rendent `204` : l'écran relit. « Publier » seul rend la
 * version posée — un identifiant, pas un modèle de lecture.
 */
@Controller("admin/mail-copy")
@AdminSurface("b2b_storefront")
export class AdminMailCopyController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Les textes des e-mails modifiables par l'équipe, avec leur valeur d'origine")
  list(): Promise<MailCopyAdminView> {
    return this.queries.execute<GetMailCopyAdminQuery, MailCopyAdminView>(
      new GetMailCopyAdminQuery(),
    );
  }

  /** Écrit un brouillon, sur la révision lue — `409` si quelqu'un a écrit entre-temps. */
  @Put("drafts")
  @Idempotent(
    "par sa propre clé : la révision lue ; rejouée, l'enregistrement l'a fait monter et la requête est refusée (409 MailCopyChangedError)",
  )
  @HttpCode(204)
  async saveDraft(
    @Body(new ZodBody(mailCopyDraftPayloadSchema)) payload: MailCopyDraftPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SaveMailCopyDraftCommand, void>(
      new SaveMailCopyDraftCommand(
        payload.mail,
        payload.path,
        payload.locale,
        payload.text,
        payload.expectedRevision,
        staffUserId,
      ),
    );
  }

  /** « Rétablir le texte d'origine » — appliqué au prochain « Publier », pas avant. */
  @Post("resets")
  @Idempotent(
    "par sa propre clé : la révision lue ; rejouée, la remise à zéro l'a fait monter et la requête est refusée (409 MailCopyChangedError)",
  )
  @HttpCode(204)
  async reset(
    @Body(new ZodBody(mailCopyResetPayloadSchema)) payload: MailCopyResetPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ResetMailCopyDraftCommand, void>(
      new ResetMailCopyDraftCommand(
        payload.mail,
        payload.path,
        payload.locale,
        payload.expectedRevision,
        staffUserId,
      ),
    );
  }

  /**
   * Pose en brouillon l'ordre des sections d'un e-mail (E4), sur la révision
   * lue — `409` si quelqu'un l'a déplacé entre-temps, `400` si l'ordre oublie,
   * double ou invente une section, ou nomme l'en-tête ou le recours.
   */
  @Put("section-orders")
  @Idempotent(
    "par sa propre clé : la révision lue ; rejouée, l'enregistrement l'a fait monter et la requête est refusée (409)",
  )
  @HttpCode(204)
  async saveSectionOrder(
    @Body(new ZodBody(mailSectionOrderDraftPayloadSchema)) payload: MailSectionOrderDraftPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SaveMailSectionOrderDraftCommand, void>(
      new SaveMailSectionOrderDraftCommand(
        payload.mail,
        payload.order,
        payload.expectedRevision,
        staffUserId,
      ),
    );
  }

  /** « Rétablir l'ordre d'origine » — appliqué au prochain « Publier », pas avant. */
  @Post("section-order-resets")
  @Idempotent(
    "par sa propre clé : la révision lue ; rejouée, la remise à zéro l'a fait monter et la requête est refusée (409)",
  )
  @HttpCode(204)
  async resetSectionOrder(
    @Body(new ZodBody(mailSectionOrderResetPayloadSchema)) payload: MailSectionOrderResetPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ResetMailSectionOrderDraftCommand, void>(
      new ResetMailSectionOrderDraftCommand(payload.mail, payload.expectedRevision, staffUserId),
    );
  }

  @Post("publications")
  @Idempotent(
    "rejouée, il n'y a plus rien en attente : refus 409 NothingToPublishError avant toute écriture",
  )
  async publish(@StaffUserId() staffUserId: string): Promise<MailCopyPublishedView> {
    const version = await this.commands.execute<PublishMailCopyCommand, number>(
      new PublishMailCopyCommand(staffUserId),
    );
    return { version };
  }

  /** L'aperçu d'un e-mail : son vrai gabarit, des données d'exemple — rien d'écrit, rien d'envoyé. */
  @Get("previews")
  @AgentRead("L'aperçu d'un e-mail dans son vrai gabarit, avec des données d'exemple")
  preview(
    @Query(new ZodQuery(mailCopyPreviewQuerySchema)) query: MailCopyPreviewQuery,
  ): Promise<MailCopyPreviewView> {
    return this.queries.execute<GetMailCopyPreviewQuery, MailCopyPreviewView>(
      new GetMailCopyPreviewQuery(query.mail, query.locale, query.source),
    );
  }

  /** « M'envoyer un essai » — à l'adresse de la fiche de l'appelant, et à elle seule. */
  @Post("trials")
  @HttpCode(204)
  async trial(
    @Body(new ZodBody(mailCopyTrialPayloadSchema)) payload: MailCopyTrialPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<SendMailCopyTrialCommand, void>(
      new SendMailCopyTrialCommand(
        payload.mail,
        payload.locale,
        payload.source,
        staffUserId,
        intentKey,
      ),
    );
  }
}
