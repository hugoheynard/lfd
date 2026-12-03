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
import { archivedLogoOf, type ArchivedLogo } from "./archived-logo.js";
import { V1ConversionWriter } from "./v1-conversion-writer.js";
import { proveV1Piece, type V1PieceOutcome } from "./v1-piece-proof.js";

/** Le `body_version` des pièces à convertir. */
const V1 = 1;

/** Une pièce relue et ce que l'outil en conclut. */
interface ProvedPiece {
  readonly state: InvoiceStateV1;
  readonly outcome: V1PieceOutcome;
}

/** Ce que `--apply` a fait : les conclusions, les pièces écrites, les logos ressortis. */
export interface V1ConversionRun {
  readonly outcomes: readonly V1PieceOutcome[];
  /** Les numéros des pièces converties ; vide dès qu'une seule n'est pas prouvée. */
  readonly converted: readonly string[];
  /** Pour chaque pièce « logo changé », l'image archivée ressortie, ou pourquoi elle ne l'est pas. */
  readonly logos: readonly { readonly number: string; readonly logo: ArchivedLogo }[];
}

/**
 * **`invoicing:convert-v1`** — relit chaque pièce au corps v1, dans l'ordre
 * d'émission, la traduit en v2, la rend en mémoire avec les polices et le
 * logo courant, et la compare à son document archivé (`v1-piece-proof.ts`).
 *
 * `--dry-run` n'écrit RIEN, ni en base ni au stockage. `--apply` convertit,
 * une transaction par pièce (`V1ConversionWriter`) — et ne convertit AUCUNE
 * pièce tant qu'une seule n'est pas prouvée : il ressort alors le logo
 * archivé de chaque pièce « logo changé », pour le geste de sortie.
 */
@Injectable()
export class ConvertV1Invoices {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CustomerDocumentStore) private readonly kept: CustomerDocumentStore,
    @Inject(InvoiceFontSource) private readonly fonts: InvoiceFontSource,
    @Inject(EntityLogo) private readonly logos: EntityLogo,
    @Inject(DocumentStore) private readonly logoStore: DocumentStore,
    @Inject(V1ConversionWriter) private readonly writer: V1ConversionWriter,
  ) {}

  /** Toutes les pièces v1, prouvées une à une ; rien n'est écrit. */
  async dryRun(): Promise<readonly V1PieceOutcome[]> {
    return (await this.proveAll()).map((piece) => piece.outcome);
  }

  /** Prouve tout, puis convertit tout — ou rien, si une seule pièce n'est pas prouvée. */
  async apply(): Promise<V1ConversionRun> {
    const pieces = await this.proveAll();
    const outcomes = pieces.map((piece) => piece.outcome);
    const proven = outcomes.flatMap((outcome) =>
      outcome.level === "non_prouvee" ? [] : [outcome],
    );
    if (proven.length < outcomes.length) {
      return { outcomes, converted: [], logos: await this.archivedLogos(pieces) };
    }
    const converted: string[] = [];
    for (const piece of proven) {
      if (await this.writer.convert(piece)) {
        converted.push(piece.number);
      }
    }
    return { outcomes, converted, logos: [] };
  }

  private async proveAll(): Promise<readonly ProvedPiece[]> {
    const rows = await this.prisma.invoice.findMany({
      where: { bodyVersion: V1 },
      include: INVOICE_ROW_INCLUDE,
      orderBy: [{ issuedOn: "asc" }, { number: "asc" }],
    });
    const pieces: ProvedPiece[] = [];
    for (const row of rows) {
      const state = v1StateOf(toInvoiceState(row));
      if (state !== null) {
        pieces.push({ state, outcome: await this.prove(state) });
      }
    }
    return pieces;
  }

  /** Le logo de chaque document archivé dont la pièce tombe en « logo changé ». */
  private async archivedLogos(pieces: readonly ProvedPiece[]): Promise<V1ConversionRun["logos"]> {
    const logos: { number: string; logo: ArchivedLogo }[] = [];
    for (const { state, outcome } of pieces) {
      const key = state.documentKey;
      if (outcome.level !== "non_prouvee" || !outcome.logoChanged || key === null) {
        continue;
      }
      const archived = await this.kept.readIfPresent(key);
      if (archived !== null) {
        logos.push({ number: state.number, logo: archivedLogoOf(archived) });
      }
    }
    return logos;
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
