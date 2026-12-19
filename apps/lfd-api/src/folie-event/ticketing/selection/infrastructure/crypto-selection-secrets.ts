import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { Injectable } from "@nestjs/common";

import { SelectionSecrets } from "../domain/ports/selection-secrets.js";

/** 256 bits : le secret tient la sélection jusqu'à son paiement. */
const SECRET_BYTES = 32;

/** Le hasard de `node:crypto`, et SHA-256. */
@Injectable()
export class CryptoSelectionSecrets extends SelectionSecrets {
  secret(): string {
    return randomBytes(SECRET_BYTES).toString("base64url");
  }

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
