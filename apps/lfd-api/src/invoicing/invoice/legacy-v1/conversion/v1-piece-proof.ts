import type { Buffer } from "node:buffer";

import type { InvoiceStateV1, InvoiceStateV2 } from "../../domain/entities/invoice.types.js";
import { translateV1State } from "../translate-v1-body.js";
import { provePdf, sha256Of } from "./pdf-proof.js";

/**
 * **Ce que l'outil conclut d'une pièce v1** (`plan-bloc-invoicing.md`,
 * § 5.3) : prouvée par l'empreinte, prouvée par le contenu, convertie sans
 * preuve d'archive faute de document, ou non prouvée — avec sa première
 * différence.
 */
export type V1PieceOutcome =
  | {
      readonly number: string;
      readonly level: "sha" | "contenu";
      readonly archivedSha256: string;
      readonly renderedSha256: string;
      readonly differingImages: number;
      readonly converted: InvoiceStateV2;
    }
  | { readonly number: string; readonly level: "sans_document"; readonly converted: InvoiceStateV2 }
  | {
      readonly number: string;
      readonly level: "non_prouvee";
      readonly logoChanged: boolean;
      readonly firstDifference: string;
    };

/** Ce que la preuve demande au monde : rendre un corps v2, relire un document archivé. */
export interface V1ProofPorts {
  render(converted: InvoiceStateV2): Promise<Buffer>;
  archived(key: string): Promise<Buffer | null>;
}

/** Traduit, rend en mémoire, compare au document archivé. N'écrit rien. */
export async function proveV1Piece(
  state: InvoiceStateV1,
  ports: V1ProofPorts,
): Promise<V1PieceOutcome> {
  const converted = translateV1State(state);
  const { number, documentKey, documentSha256 } = state;
  if (documentKey === null || documentSha256 === null) {
    return { number, level: "sans_document", converted };
  }
  const archived = await ports.archived(documentKey);
  if (archived === null) {
    return unproven(number, `document archivé introuvable sous ${documentKey}`);
  }
  if (sha256Of(archived) !== documentSha256) {
    return unproven(number, "le document archivé n'a plus l'empreinte que la pièce a figée");
  }
  const rendered = await ports.render(converted);
  const proof = provePdf(archived, documentSha256, rendered);
  if (!proof.proven) {
    return {
      number,
      level: "non_prouvee",
      logoChanged: proof.logoChanged,
      firstDifference: proof.firstDifference,
    };
  }
  return {
    number,
    level: proof.level,
    archivedSha256: documentSha256,
    renderedSha256: sha256Of(rendered),
    differingImages: proof.differingImages,
    converted,
  };
}

function unproven(number: string, firstDifference: string): V1PieceOutcome {
  return { number, level: "non_prouvee", logoChanged: false, firstDifference };
}
