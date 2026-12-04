import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import {
  declareLegalEntityPayloadSchema,
  type CreatedIdResponse,
  type DeclareLegalEntityPayload,
  type LegalEntityView,
  setInvoicePaymentTermsPayloadSchema,
  type SetInvoicePaymentTermsPayload,
  setInvoicePrefixPayloadSchema,
  type SetInvoicePrefixPayload,
  setTransferDueDaysPayloadSchema,
  type SetTransferDueDaysPayload,
} from "@lfd/contracts";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import {
  DeclareLegalEntityCommand,
  SetInvoicePaymentTermsCommand,
  SetInvoicePrefixCommand,
  SetTransferDueDaysCommand,
} from "../application/commands/legal-entity-commands.js";
import {
  GetLegalEntityQuery,
  ListLegalEntitiesQuery,
} from "../application/queries/legal-entity-queries.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";

/**
 * **Le registre** des entités juridiques émettrices, côté application : la
 * fiche composée, la déclaration, et ce qui s'imprime sur la facture —
 * mentions de paiement, échéance au virement, préfixe de numéro.
 *
 * Staff-only sans jumeau client : un client n'a aucune raison d'interroger
 * notre identité d'émetteur autrement qu'en lisant le document qu'on lui
 * envoie, où elle est **figée**.
 *
 * ⚠️ Plusieurs contrôleurs, une seule adresse de base et une seule ressource
 * de permission (`b2b_accounting`), répartis entre le bloc qui possède le
 * geste (`plan-legal-entities.md`, § 3) :
 *
 * - **ici**, la fiche (`GET /`, `GET /:id`) — l'application la compose de la
 *   fiche de la société et de ses propres réglages —, la déclaration (`POST /`)
 *   — elle crée la société et ses réglages dans une transaction — et les
 *   réglages de la facture ;
 * - {@link AdminLegalEntityBankingController} — les réglages du prélèvement ;
 * - {@link AdminLegalEntityDocumentsController} — la fiche de mandat en PDF ;
 * - au bloc `legal-entities` : l'identité et la mise en service, le logo,
 *   l'ICS et le compte créancier aux quatre yeux.
 *
 * Les chemins ne se recouvrent pas, donc l'ordre d'enregistrement des modules
 * ne décide de rien.
 */
@Controller("admin/accounting/legal-entities")
@AdminSurface("b2b_accounting")
export class AdminLegalEntitiesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  async list(): Promise<readonly LegalEntityView[]> {
    return this.queries.execute<ListLegalEntitiesQuery, readonly LegalEntityView[]>(
      new ListLegalEntitiesQuery(),
    );
  }

  @Get(":id")
  async one(@Param("id") id: string): Promise<LegalEntityView> {
    return this.queries.execute<GetLegalEntityQuery, LegalEntityView>(new GetLegalEntityQuery(id));
  }

  /**
   * Déclare une entité — sans ICS ni compte, qui arrivent après.
   *
   * Rend l'identifiant seul, jamais la vue : une écriture ne rend pas un modèle
   * de lecture, l'appelant relit. Ce n'est pas une cérémonie — c'est ce qui
   * garantit que l'écran affiche ce que la base porte, et pas ce que le handler
   * croyait écrire.
   *
   * Une fois par intention (`Idempotency-Key`) : la même clé rend la même
   * entité, jamais une seconde.
   */
  @Post()
  async declare(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(declareLegalEntityPayloadSchema)) payload: DeclareLegalEntityPayload,
    @IntentKey() intentKey: string,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<DeclareLegalEntityCommand, string>(
      new DeclareLegalEntityCommand(payload, staffUserId, intentKey),
    );
    return { id };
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
