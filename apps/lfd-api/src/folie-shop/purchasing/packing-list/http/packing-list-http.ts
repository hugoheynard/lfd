import type { NestInterceptor, PipeTransform, Type } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { z } from "zod";

import { InvalidPayloadError, ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import type { PackingListSubmission } from "../application/packing-list-analysis.js";
import { UnreadablePackingListError } from "../domain/errors/packing-list-errors.js";
import { PACKING_LIST_MAX_BYTES } from "../domain/value-objects/packing-list-format.js";

/** Le champ du fichier, et celui de la demande en JSON, dans le corps multipart. */
export const PACKING_LIST_FILE_FIELD = "file";
export const PACKING_LIST_REQUEST_FIELD = "request";

const FILE_NAME_MAX_LENGTH = 200;

/** Le peu qu'on lit du fichier Multer : l'application valide le reste. */
export interface UploadedPackingList {
  readonly buffer: Buffer;
  readonly originalname: string;
}

/** Backstop DoS : le double de la plus haute borne, que la lecture refuse dans ses mots. */
export function packingListUpload(): Type<NestInterceptor> {
  return FileInterceptor(PACKING_LIST_FILE_FIELD, {
    limits: { fileSize: 2 * Math.max(...Object.values(PACKING_LIST_MAX_BYTES)) },
  });
}

const optionalColumn = z.string().nullable().default(null);

export const packingListRequestSchema = z.strictObject({
  supplierId: z.string().min(1),
  sheet: z.string().min(1).nullable().default(null),
  headerLine: z.number().int().min(1).nullable().default(null),
  columns: z
    .strictObject({
      carton: z.string(),
      pieces: z.string(),
      code: optionalColumn,
      supplierReference: optionalColumn,
      size: optionalColumn,
      colour: optionalColumn,
    })
    .nullable()
    .default(null),
  corrections: z
    .array(
      z.strictObject({
        line: z.number().int().min(1),
        discarded: z.boolean().default(false),
        sku: z.string().min(1).nullable().default(null),
        pieces: z.number().nullable().default(null),
        carton: z.string().nullable().default(null),
      }),
    )
    .default([]),
  /**
   * Les articles de commande dont l'aperçu montrait le départ (`reductions`,
   * `after` à zéro). Sans lui, retirer une ligne d'une commande soldée se refuse.
   */
  seenRemovals: z.array(z.string().min(1)).nullable().default(null),
});
export type PackingListRequest = z.infer<typeof packingListRequestSchema>;

/** Un champ multipart n'est que du texte : la demande y arrive en JSON. */
export class PackingListRequestPipe implements PipeTransform<unknown, PackingListRequest> {
  private readonly shape = new ZodBody(packingListRequestSchema);

  transform(value: unknown): PackingListRequest {
    return this.shape.transform(parsedJson(value));
  }
}

function parsedJson(value: unknown): unknown {
  try {
    return typeof value === "string" ? JSON.parse(value) : undefined;
  } catch {
    throw new InvalidPayloadError([`${PACKING_LIST_REQUEST_FIELD} : n'est pas du JSON`]);
  }
}

/** @throws {UnreadablePackingListError} aucun fichier n'est arrivé. */
export function submissionOf(
  shipmentId: string,
  file: UploadedPackingList | undefined,
  request: PackingListRequest,
): PackingListSubmission {
  if (file === undefined) {
    throw new UnreadablePackingListError("aucun fichier reçu. Choisissez-le, puis réessayez.");
  }
  const fileName = file.originalname.trim().slice(0, FILE_NAME_MAX_LENGTH);
  return { shipmentId, fileName: fileName || "liste-de-colisage", bytes: file.buffer, ...request };
}
