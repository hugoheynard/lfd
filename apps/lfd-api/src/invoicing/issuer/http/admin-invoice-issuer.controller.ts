import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import {
  type InvoiceIssuerView,
  setInvoicePaymentTermsPayloadSchema,
  type SetInvoicePaymentTermsPayload,
  setInvoicePrefixPayloadSchema,
  type SetInvoicePrefixPayload,
  setTransferDueDaysPayloadSchema,
  type SetTransferDueDaysPayload,
} from "@lfd/contracts";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import {
  SetInvoicePaymentTermsCommand,
  SetInvoicePrefixCommand,
  SetTransferDueDaysCommand,
} from "../application/commands/issuer-commands.js";
import { GetInvoiceIssuerQuery } from "../application/queries/get-invoice-issuer.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les réglages de l'émetteur** (`invoice_issuer`) : ce qui s'imprime sur la
 * facture — mentions de paiement, échéance au virement, préfixe de numéro —,
 * lus et posés ici.
 *
 * Même adresse de base et même ressource de permission que la fiche de la
 * société, que l'application sert : Nest route par chemin complet, et les
 * chemins ne se recouvrent pas.
 */
@Controller("admin/accounting/legal-entities")
@AdminSurface("b2b_accounting")
export class AdminInvoiceIssuerController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * L'émetteur de l'entité : mentions, préfixe et son gel, échéance au virement —
   * les valeurs mêmes de la fiche du commerce, sans passer par lui. 404 si
   * l'entité n'existe pas.
   */
  @Get(":id/invoice-issuer")
  @AgentRead("Ce qui s'imprime sur les factures d'une société : mentions, préfixe, échéance")
  async invoiceIssuer(@Param("id") id: string): Promise<InvoiceIssuerView> {
    return this.queries.execute<GetInvoiceIssuerQuery, InvoiceIssuerView>(
      new GetInvoiceIssuerQuery(id),
    );
  }

  /**
   * Les mentions de paiement de la facture : taux des pénalités de retard (points
   * de base), indemnité de recouvrement (centimes), escompte. Chacune `null` =
   * « à renseigner ». Répond 400 hors des bornes, en nommant le champ.
   */
  @Put(":id/invoice-payment-terms")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose des valeurs : rejouée, les mêmes mentions sont trouvées égales (equals) et rien n'est écrit ni journalisé",
  )
  async setInvoicePaymentTerms(
    @Param("id") id: string,
    @Body(new ZodBody(setInvoicePaymentTermsPayloadSchema)) payload: SetInvoicePaymentTermsPayload,
  ): Promise<void> {
    await this.commands.execute(new SetInvoicePaymentTermsCommand(id, payload));
  }

  /**
   * L'échéance des factures au virement, en jours après l'émission (V6).
   * Répond 400 hors de 1 à 45 jours. Les factures déjà émises gardent la leur.
   */
  @Put(":id/transfer-due-days")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose une valeur : rejouée, le même délai est trouvé égal et rien n'est écrit ni journalisé",
  )
  async setTransferDueDays(
    @Param("id") id: string,
    @Body(new ZodBody(setTransferDueDaysPayloadSchema)) payload: SetTransferDueDaysPayload,
  ): Promise<void> {
    await this.commands.execute(new SetTransferDueDaysCommand(id, payload.days));
  }

  /**
   * Le préfixe de numéro des factures (lot ZA) — `FA-<préfixe>-AAAA-NNNNNN`.
   * Répond 400 hors de 2 à 6 lettres, 409 s'il est pris par une autre entité
   * ou si l'entité a déjà émis (il est alors gelé).
   */
  @Put(":id/invoice-prefix")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose une valeur : rejoué, le même préfixe est trouvé égal et rien n'est écrit ni journalisé",
  )
  async setInvoicePrefix(
    @Param("id") id: string,
    @Body(new ZodBody(setInvoicePrefixPayloadSchema)) payload: SetInvoicePrefixPayload,
  ): Promise<void> {
    await this.commands.execute(new SetInvoicePrefixCommand(id, payload.prefix));
  }
}
