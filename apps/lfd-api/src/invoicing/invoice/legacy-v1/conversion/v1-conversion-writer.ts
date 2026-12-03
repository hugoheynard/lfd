import { Inject, Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { Clock } from "../../../../platform/time/clock.js";
import { invoiceDocumentLinesJson } from "../../../documents/infrastructure/invoice-document-json.js";
import type { V1PieceOutcome } from "./v1-piece-proof.js";

/** Une pièce prouvée, prête à convertir. */
export type ProvenPiece = Exclude<V1PieceOutcome, { readonly level: "non_prouvee" }>;

/**
 * La variable de session qui ouvre l'exception de conversion dans
 * `invoice_immutable` (`plan-bloc-invoicing.md`, § 5.3). Elle n'apparaît
 * qu'ici, dans l'outil, et dans la migration
 * `20261203160000_la_conversion_des_pieces_v1` ; un test le vérifie.
 */
export const CONVERSION_SESSION_SETTING = "lfd.invoice_body_conversion";
const CONVERSION_GESTURE = "v1-to-v2";
const V1 = 1;
const V2 = 2;

/**
 * **Écrit la conversion d'UNE pièce**, dans sa propre transaction : le
 * réglage de session posé pour elle seule (`set_config(…, true)`, l'équivalent
 * de `SET LOCAL`), le corps réécrit en v2, et sa ligne au journal
 * `invoice_body_conversion`. Rien d'autre ne change : `invoice_immutable`
 * refuserait le moindre écart, document compris.
 *
 * Une pièce qui n'est plus v1 au moment d'écrire (convertie entre-temps) ne
 * se réécrit pas : `false`, et rien n'est écrit pour elle.
 */
@Injectable()
export class V1ConversionWriter {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async convert(piece: ProvenPiece): Promise<boolean> {
    const invoiceId = piece.converted.id;
    const convertedAt = this.clock.now();
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config(${CONVERSION_SESSION_SETTING}, ${CONVERSION_GESTURE}, true)`;
      const { count } = await tx.invoice.updateMany({
        where: { id: invoiceId, bodyVersion: V1 },
        data: { bodyVersion: V2, lines: invoiceDocumentLinesJson(piece.converted.lines) },
      });
      if (count === 0) {
        return false;
      }
      await tx.invoiceBodyConversion.create({
        data: {
          invoiceId,
          proofLevel: piece.level,
          archivedSha256: piece.level === "sans_document" ? null : piece.archivedSha256,
          renderedSha256: piece.level === "sans_document" ? null : piece.renderedSha256,
          differingImages: piece.level === "sans_document" ? 0 : piece.differingImages,
          convertedAt,
        },
      });
      return true;
    });
  }
}
