import { createHash, timingSafeEqual } from "node:crypto";

import { Injectable } from "@nestjs/common";

import { SelectionSecrets } from "../domain/ports/selection-secrets.js";

/** SHA-256. */
@Injectable()
export class CryptoSelectionSecrets extends SelectionSecrets {
  fingerprint(value: string): string {
    return createHash("sha256").update(value, "utf8").digest("hex");
  }

  matches(value: string, fingerprint: string): boolean {
    const given = Buffer.from(this.fingerprint(value), "hex");
    const expected = Buffer.from(fingerprint, "hex");
    // Temps constant : la comparaison ne dit pas jusqu'où un faux secret est juste.
    return given.length === expected.length && timingSafeEqual(given, expected);
  }
}
