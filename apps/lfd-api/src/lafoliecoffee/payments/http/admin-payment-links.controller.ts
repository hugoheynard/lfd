import {
  createPaymentLinkPayloadSchema,
  type CreatedPaymentLink,
  type CreatePaymentLinkPayload,
  type PaymentLinkView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { CancelPaymentLinkCommand } from "../application/commands/cancel-payment-link.command.js";
import { CreatePaymentLinkCommand } from "../application/commands/create-payment-link.command.js";
import { ListPaymentLinksQuery } from "../application/queries/list-payment-links.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface **comptabilité** des liens de paiement libres (plan
 * `les-liens-de-paiement.md`). L'action se déduit
 * du verbe (`GET` → lecture, le reste → écriture).
 *
 * Les commandes à régler (§2a) vivent sous `…/payment-links/orders`, dans le
 * contexte `orders` qui possède la commande.
 */
@Controller("admin/accounting/payment-links")
// Lu par l'espace Finance seul : le droit est `company_finance`.
@AdminSurface("company_finance")
export class AdminPaymentLinksController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Les liens de paiement libres créés par la comptabilité, et leur état")
  list(): Promise<readonly PaymentLinkView[]> {
    return this.queries.execute<ListPaymentLinksQuery, readonly PaymentLinkView[]>(
      new ListPaymentLinksQuery(),
    );
  }

  /**
   * Ouvre une demande de paiement libre et son lien ; rend l'URL à copier. Une fois par
   * intention (`Idempotency-Key`) : la même clé rend le même lien.
   */
  @Post()
  create(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(createPaymentLinkPayloadSchema)) payload: CreatePaymentLinkPayload,
    @IntentKey() intentKey: string,
  ): Promise<CreatedPaymentLink> {
    return this.commands.execute<CreatePaymentLinkCommand, CreatedPaymentLink>(
      new CreatePaymentLinkCommand(
        payload.companyId,
        payload.amountCents,
        payload.label,
        payload.nature,
        staffUserId,
        intentKey,
      ),
    );
  }

  @Post(":id/cancel")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée, le lien relu sous le verrou de sa ligne (FOR UPDATE) n'est plus ouvert et l'agrégat refuse (409 PaymentLinkNotOpenError) avant toute écriture et avant tout appel au prestataire ; un paiement qui croise l'annulation se joue avant ou après elle",
  )
  async cancel(@StaffUserId() staffUserId: string, @Param("id") id: string): Promise<void> {
    await this.commands.execute<CancelPaymentLinkCommand, void>(
      new CancelPaymentLinkCommand(id, staffUserId),
    );
  }
}
