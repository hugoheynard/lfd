import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import {
  Controller,
  Get,
  Header,
  Headers,
  Res,
  StreamableFile,
  UseInterceptors,
} from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";

import type { InvoiceDocument } from "../../../../invoicing/channels/documents/index.js";
import { Public } from "../../../../platform/auth/public.decorator.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { DownloadPurchaseInvoiceQuery } from "../application/download-purchase-invoice.js";

/** L'en-tête du jeton d'accès, le même que « mes billets » : jamais dans l'adresse. */
const ACCESS_HEADER = "x-folie-event-access";
/** Par IP : de quoi télécharger sa facture, pas de quoi essayer des jetons. */
const REQUESTS_PER_IP = 10;
const MINUTE_MS = 60_000;

/**
 * **La facture d'un achat, par « mes billets »** (`plan-e5.md`, § 12.5) —
 * `GET /folie-event/public/tickets/invoice`, le jeton du lien d'accès dans
 * l'en-tête `X-Folie-Event-Access`. Un jeton absent ou faux, ou qui n'ouvre
 * pas une commande facturée : le même 404.
 */
@Controller("public/tickets")
@Public()
@UseInterceptors(TicketingKeysMissingInterceptor)
@Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
export class PublicPurchaseInvoicesController {
  constructor(private readonly queries: QueryBus) {}

  /** `no-store` : une facture personnelle ne se garde dans aucun cache. */
  @Get("invoice")
  @Header("Cache-Control", "no-store")
  async download(
    @Headers(ACCESS_HEADER) access: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const token = access?.trim() ?? "";
    const document = await this.queries.execute<DownloadPurchaseInvoiceQuery, InvoiceDocument>(
      new DownloadPurchaseInvoiceQuery(token === "" ? null : token),
    );
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(document.fileName, "facture.pdf")),
    );
    return new StreamableFile(document.bytes);
  }
}
