import { Inject, Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { invoiceDocumentLinesJson } from "../../../documents/infrastructure/invoice-document-json.js";
import { type ProvenV1Piece, V1BodyConverter } from "./domain/ports/v1-body-converter.js";
import { V1ConversionRacedError } from "./domain/v1-conversion-errors.js";

/**
 * La variable de session qui ouvre l'exception de conversion dans
 * `invoice_immutable` (`le-bloc-invoicing.md`, § 5.1). Elle n'apparaît
 * qu'ici, et dans la migration `20261203160000_la_conversion_des_pieces_v1` ;
 * un test le vérifie (`v1-conversion-single-path.spec.ts`).
 */
export const CONVERSION_SESSION_SETTING = "lfd.invoice_body_conversion";
const CONVERSION_GESTURE = "v1-to-v2";
const V1 = 1;
const V2 = 2;

/**
 * **Écrit la conversion de TOUTES les pièces prouvées**, dans la transaction
 * de l'appelant (`$transaction` rejoint l'unité de travail ouverte) : le
 * réglage de session posé pour elle seule (`set_config(…, true)`, l'équivalent
 * de `SET LOCAL`), chaque corps réécrit en v2 sous `body_version = 1`, et sa
 * ligne au journal `invoice_body_conversion`. Rien d'autre ne change :
 * `invoice_immutable` refuserait le moindre écart, document compris.
 *
 * Une pièce qui n'est plus v1 au moment d'écrire (convertie par une autre
 * conversion) lève : la transaction entière est annulée, rien n'est écrit.
 */
@Injectable()
export class V1ConversionWriter extends V1BodyConverter {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {
    super();
  }

  async convertAll(pieces: readonly ProvenV1Piece[], at: Date): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config(${CONVERSION_SESSION_SETTING}, ${CONVERSION_GESTURE}, true)`;
      for (const piece of pieces) {
        const { count } = await tx.invoice.updateMany({
          where: { id: piece.converted.id, bodyVersion: V1 },
          data: { bodyVersion: V2, lines: invoiceDocumentLinesJson(piece.converted.lines) },
        });
        if (count === 0) {
          throw new V1ConversionRacedError(piece.number);
        }
      }
      await tx.invoiceBodyConversion.createMany({ data: pieces.map((piece) => rowOf(piece, at)) });
    });
  }
}

/** La ligne du journal d'une pièce : sans document, ni empreinte ni image. */
function rowOf(piece: ProvenV1Piece, convertedAt: Date) {
  const withoutDocument = piece.level === "sans_document";
  return {
    invoiceId: piece.converted.id,
    proofLevel: piece.level,
    archivedSha256: withoutDocument ? null : piece.archivedSha256,
    renderedSha256: withoutDocument ? null : piece.renderedSha256,
    differingImages: withoutDocument ? 0 : piece.differingImages,
    convertedAt,
  };
}
