import type { Buffer } from "node:buffer";

/** Le logo d'origine d'une pièce, ressorti de son PDF archivé. */
export class ArchivedV1LogoQuery {
  constructor(readonly invoiceId: string) {}
}

/** Le fichier du logo : son extension et ses octets. */
export interface ArchivedV1LogoFile {
  readonly extension: "png" | "jpg";
  readonly bytes: Buffer;
}
