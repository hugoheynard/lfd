import { generateKeyPairSync, randomBytes } from "node:crypto";

import { Injectable } from "@nestjs/common";

import { FieldCipher } from "../../../../platform/crypto/field-cipher.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { TicketingKeyMaker } from "../domain/ports/ticketing-key-maker.js";
import type { MadeTicketingKey, TicketingKeyPurpose } from "../domain/ticketing-key.js";
import { LINK_SECRET_BYTES, sealKey, spkiOf } from "./sealed-ticketing-key.js";

/** Une paire Ed25519 pour le QR, 32 octets aléatoires pour les liens, scellés sous la clé du coffre. */
@Injectable()
export class CryptoTicketingKeyMaker extends TicketingKeyMaker {
  constructor(
    private readonly cipher: FieldCipher,
    private readonly ids: IdGenerator,
  ) {
    super();
  }

  make(purpose: TicketingKeyPurpose): MadeTicketingKey {
    const id = this.ids.next();
    if (purpose === "access_link") {
      const secret = randomBytes(LINK_SECRET_BYTES);
      return { id, secretSealed: sealKey(this.cipher, purpose, id, secret), publicSpki: null };
    }
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const secret = privateKey.export({ format: "der", type: "pkcs8" });
    return {
      id,
      secretSealed: sealKey(this.cipher, purpose, id, secret),
      publicSpki: spkiOf(publicKey),
    };
  }
}
