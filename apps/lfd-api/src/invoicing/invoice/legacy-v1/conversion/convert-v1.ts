import type { Buffer } from "node:buffer";

import { Inject, Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CustomerDocumentStore } from "../../../../platform/storage/customer-document-store.js";
import { DocumentStore } from "../../../../platform/storage/document-store.js";
import { EntityLogo } from "../../../../legal-entities/channels/readings/entity-logo.js";
import { readEntityLogo } from "../../../issuer/application/issuer-support.js";
import { Invoice } from "../../domain/entities/invoice.js";
import type { InvoiceStateV1, InvoiceStateV2 } from "../../domain/entities/invoice.types.js";
import { InvoiceXmlInconsistentError } from "../../../documents/domain/errors/invoice-document-errors.js";
import { InvoiceFontSource } from "../../../documents/domain/ports/invoice-font-source.js";
import { facturXArithmeticViolations } from "../../../documents/domain/services/facturx-arithmetic.js";
import { renderFacturXml } from "../../../documents/domain/services/facturx-xml.js";
import { renderInvoicePdf } from "../../../documents/domain/services/invoice-pdf.js";
import { INVOICE_ROW_INCLUDE, toInvoiceState } from "../../infrastructure/invoice.mapper.js";
import { v1StateOf } from "../v1-state.js";
import { type ProvedV1Piece, V1PieceProver } from "./domain/ports/v1-piece-prover.js";
import { proveV1Piece, type V1PieceOutcome } from "./v1-piece-proof.js";

/** Le `body_version` des pièces à convertir. */
const V1 = 1;

/**
 * **Prouve les pièces v1** — relit chaque pièce au corps v1, dans l'ordre
 * d'émission, la traduit en v2, la rend en mémoire avec les polices et le
 * logo courant, et la compare à son document archivé (`v1-piece-proof.ts`).
 *
 * N'écrit RIEN, ni en base ni au stockage : l'essai à sec de la page
 * Conversion des factures et `pnpm tool invoicing:convert-v1 --dry-run` le
 * lisent ; la conversion n'écrit que par son écrivain, derrière ses gardes.
 */
@Injectable()
export class ConvertV1Invoices extends V1PieceProver {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CustomerDocumentStore) private readonly kept: CustomerDocumentStore,
    @Inject(InvoiceFontSource) private readonly fonts: InvoiceFontSource,
    @Inject(EntityLogo) private readonly logos: EntityLogo,
    @Inject(DocumentStore) private readonly logoStore: DocumentStore,
  ) {
    super();
  }

  /** Toutes les pièces v1, prouvées une à une ; rien n'est écrit. */
  async dryRun(): Promise<readonly V1PieceOutcome[]> {
    return (await this.proveAll()).map((piece) => piece.outcome);
  }

  countPieces(): Promise<number> {
    return this.prisma.invoice.count({ where: { bodyVersion: V1 } });
  }

  async proveAll(): Promise<readonly ProvedV1Piece[]> {
    const rows = await this.prisma.invoice.findMany({
      where: { bodyVersion: V1 },
      include: INVOICE_ROW_INCLUDE,
      orderBy: [{ issuedOn: "asc" }, { number: "asc" }],
    });
    const pieces: ProvedV1Piece[] = [];
    for (const row of rows) {
      const state = v1StateOf(toInvoiceState(row));
      if (state !== null) {
        pieces.push({ invoiceId: state.id, outcome: await this.prove(state) });
      }
    }
    return pieces;
  }

  /** Une pièce ; une panne de rendu ou de lecture la rend non prouvée, sans arrêter les autres. */
  private async prove(state: InvoiceStateV1): Promise<V1PieceOutcome> {
    try {
      return await proveV1Piece(state, {
        render: (converted) => this.render(converted),
        archived: (key) => this.kept.readIfPresent(key),
      });
    } catch (cause: unknown) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      return {
        number: state.number,
        level: "non_prouvee",
        logoChanged: false,
        firstDifference: `rendu ou lecture en échec — ${reason}`,
      };
    }
  }

  /** Le rendu du document : les mêmes étapes que `InvoiceDocumentRenderer`, en mémoire. */
  private async render(converted: InvoiceStateV2): Promise<Buffer> {
    const invoice = Invoice.restore(converted);
    const xml = renderFacturXml(invoice);
    const violations = facturXArithmeticViolations(xml);
    if (violations.length > 0) {
      throw new InvoiceXmlInconsistentError(converted.number, violations);
    }
    return renderInvoicePdf({
      invoice,
      xml,
      fonts: await this.fonts.load(),
      logo: await readEntityLogo(this.logos, this.logoStore, converted.legalEntityId),
    });
  }
}
