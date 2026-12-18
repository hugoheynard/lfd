import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { Injectable } from "@nestjs/common";

import { DoorSecrets } from "../domain/ports/door-secrets.js";

/** 128 bits : un code qui ne vit qu'un quart d'heure et ne sert qu'une fois. */
const OPENING_CODE_BYTES = 16;
/** 256 bits : le secret qui tient l'appareil toute la séance, et sept jours après. */
const DEVICE_SECRET_BYTES = 32;

/** Le hasard de `node:crypto`, et SHA-256 : un code ne se devine pas à partir du précédent. */
@Injectable()
export class CryptoDoorSecrets extends DoorSecrets {
  openingCode(): string {
    return randomBytes(OPENING_CODE_BYTES).toString("base64url");
  }

  deviceSecret(): string {
    return randomBytes(DEVICE_SECRET_BYTES).toString("base64url");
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
