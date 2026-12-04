import type { Buffer } from "node:buffer";

import { Inject, Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CustomerDocumentStore } from "../../../../platform/storage/customer-document-store.js";
import { DocumentStore } from "../../../../platform/storage/document-store.js";
import { EntityLogo } from "../../../../legal-entities/channels/readings/entity-logo.js";
import { readEntityLogo } from "../../application/legal-entity-support.js";
import { Invoice } from "../../domain/entities/invoice.js";
import type { InvoiceStateV1, InvoiceStateV2 } from "../../domain/entities/invoice.types.js";
import { InvoiceXmlInconsistentError } from "../../domain/errors/invoice-document-errors.js";
import { InvoiceFontSource } from "../../domain/ports/invoice-font-source.js";
import { facturXArithmeticViolations } from "../../domain/services/facturx-arithmetic.js";
import { renderFacturXml } from "../../domain/services/facturx-xml.js";
import { renderInvoicePdf } from "../../domain/services/invoice-pdf.js";
import { INVOICE_ROW_INCLUDE, toInvoiceState } from "../../infrastructure/invoice.mapper.js";
import { v1StateOf } from "../v1-state.js";
import { proveV1Piece, type V1PieceOutcome } from "./v1-piece-proof.js";

/** Le `body_version` des pièces à convertir. */
const V1 = 1;

/**
 * La variable de session qui ouvrira l'exception de conversion dans
 * `invoice_immutable` (`plan-bloc-invoicing.md`, § 5.3). Elle n'apparaît
 * qu'ici et dans la migration du second déploiement ; un test le vérifie.
 */
export const CONVERSION_SESSION_SETTING = "lfd.invoice_body_conversion";

/**
 * **`invoicing:convert-v1`** — relit chaque pièce au corps v1, dans l'ordre
 * d'émission, la traduit en v2, la rend en mémoire avec les polices et le
 * logo courant, et la compare à son document archivé (`v1-piece-proof.ts`).
 *
 * À ce stade, seule la relecture existe (`--dry-run`) : elle n'écrit RIEN,
 * ni en base ni au stockage. L'écriture (`--apply`) attend la migration du
 * second déploiement — l'exception d'`invoice_immutable` et le journal
 * `invoice_body_conversion`.
 */
@Injectable()
export class ConvertV1Invoices {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CustomerDocumentStore) private readonly kept: CustomerDocumentStore,
    @Inject(InvoiceFontSource) private readonly fonts: InvoiceFontSource,
    @Inject(EntityLogo) private readonly logos: EntityLogo,
    @Inject(DocumentStore) private readonly logoStore: DocumentStore,
  ) {}

  /** Toutes les pièces v1, prouvées une à une ; rien n'est écrit. */
  async dryRun(): Promise<readonly V1PieceOutcome[]> {
    const rows = await this.prisma.invoice.findMany({
      where: { bodyVersion: V1 },
      include: INVOICE_ROW_INCLUDE,
      orderBy: [{ issuedOn: "asc" }, { number: "asc" }],
    });
    const outcomes: V1PieceOutcome[] = [];
    for (const row of rows) {
      const state = v1StateOf(toInvoiceState(row));
      if (state === null) {
        continue;
      }
      outcomes.push(await this.prove(state));
    }
    return outcomes;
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

  /** `--apply` : refusé tant que la migration du second déploiement n'existe pas. */
  async applyRefusal(): Promise<string> {
    const [journal] = await this.prisma.$queryRaw<{ readonly present: boolean }[]>`
      SELECT to_regclass('public.invoice_body_conversion') IS NOT NULL AS present`;
    return journal?.present === true
      ? `La conversion écrite (${CONVERSION_SESSION_SETTING}) n'est pas encore bâtie dans cet outil : seul --dry-run sert.`
      : "Le journal invoice_body_conversion n'existe pas : la migration du second déploiement n'est pas passée. Seul --dry-run sert.";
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
