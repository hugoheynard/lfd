import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import type { SupplierLiability } from "../../channels/supplier-liability.reader.js";
import { AcceptSupplierInvoiceGapCommand } from "../application/accept-supplier-invoice-gap.js";
import { CancelSupplierInvoiceCommand } from "../application/cancel-supplier-invoice.js";
import { ChangeSupplierInvoiceDetailsCommand } from "../application/change-supplier-invoice-details.js";
import { DraftSupplierInvoiceCommand } from "../application/draft-supplier-invoice.js";
import {
  GetSupplierInvoiceQuery,
  type SupplierInvoiceView,
} from "../application/get-supplier-invoice.js";
import { ListSupplierInvoicesQuery } from "../application/list-supplier-invoices.js";
import { ListSupplierLiabilitiesQuery } from "../application/list-supplier-liabilities.js";
import { RemoveSupplierInvoiceLineCommand } from "../application/remove-supplier-invoice-line.js";
import { ReverseSupplierInvoiceCommand } from "../application/reverse-supplier-invoice.js";
import { SetSupplierInvoiceLineCommand } from "../application/set-supplier-invoice-line.js";
import { ValidateSupplierInvoiceCommand } from "../application/validate-supplier-invoice.js";
import type { SupplierInvoiceSummary } from "../domain/ports/supplier-invoice.reader.js";
import {
  acceptGapSchema,
  draftInvoiceSchema,
  invoiceDetailsSchema,
  invoiceLineSchema,
  invoiceStatusQuerySchema,
  reverseInvoiceSchema,
  type AcceptGapBody,
  type DraftInvoiceBody,
  type InvoiceDetailsBody,
  type InvoiceLineBody,
  type InvoiceStatusQuery,
  type ReverseInvoiceBody,
} from "./supplier-invoice-payloads.js";

/** Ce qui est dû, tel que la route le rend : la somme en texte, exacte. */
export type SupplierLiabilityBody = Omit<SupplierLiability, "invoicedMinor"> & {
  readonly invoicedMinor: string;
};

/**
 * **Les factures fournisseur** — les saisir, les rapprocher de la commande et
 * du reçu, les valider (`plan-stock.md`, § 4.7). Les prix sont dans la devise
 * de la facture, en unité mineure de son exposant ISO 4217.
 *
 * Tout est sous `folie_shop_stock_value` : une facture ne montre que des
 * montants (§ 2). Monté sous `/folie-shop` :
 * `/folie-shop/admin/purchasing/supplier-invoices`.
 */
@Controller("admin/purchasing/supplier-invoices")
@AdminSurface("folie_shop_stock_value")
export class AdminSupplierInvoicesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les factures des fournisseurs de la Folie Shop, par état et par fournisseur")
  list(
    @Query(new ZodQuery(invoiceStatusQuerySchema)) query: InvoiceStatusQuery,
  ): Promise<readonly SupplierInvoiceSummary[]> {
    return this.queries.execute<ListSupplierInvoicesQuery, readonly SupplierInvoiceSummary[]>(
      new ListSupplierInvoicesQuery(query.status),
    );
  }

  /** Ce qui est facturé et validé, par fournisseur et par devise. */
  @Get("liabilities")
  @AgentRead("Ce que la Folie Shop doit à chaque fournisseur, d'après les factures validées")
  async liabilities(): Promise<readonly SupplierLiabilityBody[]> {
    const due = await this.queries.execute<
      ListSupplierLiabilitiesQuery,
      readonly SupplierLiability[]
    >(new ListSupplierLiabilitiesQuery());
    return due.map((row) => ({ ...row, invoicedMinor: String(row.invoicedMinor) }));
  }

  /** Une facture et son rapprochement ; 404 si elle n'existe pas. */
  @Get(":id")
  @AgentRead("Une facture fournisseur de la Folie Shop, comparée à ce qui est commandé et reçu")
  one(@Param("id") id: string): Promise<SupplierInvoiceView> {
    return this.queries.execute<GetSupplierInvoiceQuery, SupplierInvoiceView>(
      new GetSupplierInvoiceQuery(id),
    );
  }

  @Post()
  async draft(
    @Body(new ZodBody(draftInvoiceSchema)) body: DraftInvoiceBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DraftSupplierInvoiceCommand, string>(
      new DraftSupplierInvoiceCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Put(":id/details")
  @HttpCode(204)
  @Idempotent("pose une valeur : le même numéro et la même date ne changent rien")
  async changeDetails(
    @Param("id") id: string,
    @Body(new ZodBody(invoiceDetailsSchema)) body: InvoiceDetailsBody,
  ): Promise<void> {
    await this.commands.execute<ChangeSupplierInvoiceDetailsCommand, void>(
      new ChangeSupplierInvoiceDetailsCommand(id, body.number, body.issuedOn),
    );
  }

  /** Ce que la facture demande pour un article de commande ; une seule ligne par article. */
  @Put(":id/lines/:orderItemId")
  @HttpCode(204)
  @Idempotent("pose une valeur : la même ligne renvoyée ne change rien")
  async setLine(
    @Param("id") id: string,
    @Param("orderItemId") orderItemId: string,
    @Body(new ZodBody(invoiceLineSchema)) body: InvoiceLineBody,
  ): Promise<void> {
    await this.commands.execute<SetSupplierInvoiceLineCommand, void>(
      new SetSupplierInvoiceLineCommand(id, orderItemId, body.pieces, body.unitPriceMinor),
    );
  }

  @Post(":id/lines/:orderItemId/remove")
  @HttpCode(204)
  @Idempotent("pose un état : une ligne déjà retirée n'est plus là (404)")
  async removeLine(
    @Param("id") id: string,
    @Param("orderItemId") orderItemId: string,
  ): Promise<void> {
    await this.commands.execute<RemoveSupplierInvoiceLineCommand, void>(
      new RemoveSupplierInvoiceLineCommand(id, orderItemId),
    );
  }

  /** Accepte un écart avec son motif ; refusé s'il n'est plus celui qu'on a lu. */
  @Put(":id/lines/:orderItemId/accepted-gap")
  @HttpCode(204)
  @Idempotent("pose un état : le même écart accepté avec le même motif ne change rien")
  async acceptGap(
    @Param("id") id: string,
    @Param("orderItemId") orderItemId: string,
    @Body(new ZodBody(acceptGapSchema)) body: AcceptGapBody,
  ): Promise<void> {
    await this.commands.execute<AcceptSupplierInvoiceGapCommand, void>(
      new AcceptSupplierInvoiceGapCommand(id, orderItemId, body),
    );
  }

  /** Définitif : le rapprochement se fige et les écarts de prix revalorisent le stock. */
  @Post(":id/validate")
  @HttpCode(204)
  @Idempotent("une facture validée ne se valide pas deux fois : le rejeu est refusé (409)")
  async validate(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ValidateSupplierInvoiceCommand, void>(
      new ValidateSupplierInvoiceCommand(id),
    );
  }

  /** Validée par erreur : elle ne compte plus, et le stock reprend l'opposé de ce qu'il avait écrit. */
  @Post(":id/reverse")
  @HttpCode(204)
  @Idempotent("une facture ne se contre-passe pas deux fois : le rejeu est refusé (409)")
  async reverse(
    @Param("id") id: string,
    @Body(new ZodBody(reverseInvoiceSchema)) body: ReverseInvoiceBody,
  ): Promise<void> {
    await this.commands.execute<ReverseSupplierInvoiceCommand, void>(
      new ReverseSupplierInvoiceCommand(id, body.reason),
    );
  }

  @Post(":id/cancel")
  @HttpCode(204)
  @Idempotent("pose un état : annuler un brouillon annulé ne fait rien")
  async cancel(@Param("id") id: string): Promise<void> {
    await this.commands.execute<CancelSupplierInvoiceCommand, void>(
      new CancelSupplierInvoiceCommand(id),
    );
  }
}
