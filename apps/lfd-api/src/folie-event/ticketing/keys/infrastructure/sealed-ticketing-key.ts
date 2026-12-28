import { createPrivateKey, createPublicKey, type KeyObject } from "node:crypto";

import { SealedValueUnreadableError } from "../../../../platform/crypto/crypto-errors.js";
import type { FieldCipher } from "../../../../platform/crypto/field-cipher.js";
import { TicketingKeyRing } from "../domain/ticketing-key-ring.js";
import type {
  TicketingKey,
  TicketingKeyCondition,
  TicketingKeyPurpose,
} from "../domain/ticketing-key.js";

/** 256 bits pour le HMAC des liens. */
export const LINK_SECRET_BYTES = 32;

/** Une ligne de `folie_event.ticketing_key`, telle qu'elle est rangée. */
export interface TicketingKeyRow {
  readonly id: string;
  readonly purpose: TicketingKeyPurpose;
  readonly secretSealed: string;
  readonly publicSpki: string | null;
  readonly signsFrom: Date;
  readonly createdAt: Date;
  readonly createdBy: string | null;
  readonly withdrawnAt: Date | null;
  readonly withdrawnBy: string | null;
}

/** Les clés ouvertes : ce que l'anneau en juge, et leur matériel par `kid`. */
export interface OpenedTicketingKeys {
  readonly ticketQr: {
    readonly ring: TicketingKeyRing;
    readonly privateKeys: ReadonlyMap<string, KeyObject>;
    readonly publicKeys: ReadonlyMap<string, KeyObject>;
  };
  readonly accessLink: {
    readonly ring: TicketingKeyRing;
    readonly secrets: ReadonlyMap<string, Buffer>;
  };
}

interface OpenedKey {
  readonly condition: TicketingKeyCondition;
  readonly publicKey?: KeyObject;
  readonly privateKey?: KeyObject;
  readonly linkSecret?: Buffer;
}

const INCOHERENT: OpenedKey = { condition: "incoherent" };

/**
 * Scelle `{ purpose, kid, secret }`, pas le secret nu : le coffre n'attache pas
 * un scellé à sa ligne, et une valeur recopiée d'une ligne à l'autre s'ouvrirait.
 */
export function sealKey(
  cipher: FieldCipher,
  purpose: TicketingKeyPurpose,
  kid: string,
  secret: Buffer,
): string {
  return cipher.seal(JSON.stringify({ purpose, kid, secret: secret.toString("base64") }));
}

/** Ouvre toutes les lignes ; une ligne abîmée se classe, elle n'empêche pas les autres de servir. */
export function openKeys(
  cipher: FieldCipher,
  rows: readonly TicketingKeyRow[],
): OpenedTicketingKeys {
  const privateKeys = new Map<string, KeyObject>();
  const publicKeys = new Map<string, KeyObject>();
  const secrets = new Map<string, Buffer>();
  const keys: Record<TicketingKeyPurpose, TicketingKey[]> = { ticket_qr: [], access_link: [] };
  for (const row of rows) {
    const opened = openKey(cipher, row);
    keys[row.purpose].push(keyOf(row, opened.condition));
    if (opened.privateKey !== undefined) privateKeys.set(row.id, opened.privateKey);
    if (opened.publicKey !== undefined) publicKeys.set(row.id, opened.publicKey);
    if (opened.linkSecret !== undefined) secrets.set(row.id, opened.linkSecret);
  }
  return {
    ticketQr: {
      ring: TicketingKeyRing.rehydrate("ticket_qr", keys.ticket_qr),
      privateKeys,
      publicKeys,
    },
    accessLink: { ring: TicketingKeyRing.rehydrate("access_link", keys.access_link), secrets },
  };
}

function keyOf(row: TicketingKeyRow, condition: TicketingKeyCondition): TicketingKey {
  const { id, signsFrom, createdAt, createdBy, withdrawnAt, withdrawnBy } = row;
  const withdrawal =
    withdrawnAt === null || withdrawnBy === null ? null : { at: withdrawnAt, by: withdrawnBy };
  return { id, condition, signsFrom, createdAt, createdBy, withdrawal };
}

function openKey(cipher: FieldCipher, row: TicketingKeyRow): OpenedKey {
  const publicKey = row.publicSpki === null ? null : publicKeyOf(row.publicSpki);
  if ((row.purpose === "ticket_qr") !== (publicKey !== null)) {
    return INCOHERENT;
  }
  const content = unsealed(cipher, row.secretSealed);
  if (content === null) {
    return publicKey === null
      ? { condition: "unreadable" }
      : { condition: "unreadable", publicKey };
  }
  const secret = secretOf(content, row);
  if (secret === null) {
    return INCOHERENT;
  }
  if (publicKey === null) {
    return secret.length === LINK_SECRET_BYTES
      ? { condition: "readable", linkSecret: secret }
      : INCOHERENT;
  }
  const privateKey = privateKeyOf(secret);
  return privateKey !== null && spkiOf(createPublicKey(privateKey)) === spkiOf(publicKey)
    ? { condition: "readable", privateKey, publicKey }
    : INCOHERENT;
}

/** `null` : le coffre n'ouvre pas ce scellé, d'une autre clé ou altéré. */
function unsealed(cipher: FieldCipher, sealed: string): string | null {
  try {
    return cipher.open(sealed);
  } catch (error: unknown) {
    if (error instanceof SealedValueUnreadableError) {
      return null;
    }
    throw error;
  }
}

/** Le secret, si le contenu nomme bien l'usage et le `kid` de sa ligne. */
function secretOf(content: string, { purpose, id }: TicketingKeyRow): Buffer | null {
  const parsed = parsedJson(content);
  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }
  const named =
    "purpose" in parsed && parsed.purpose === purpose && "kid" in parsed && parsed.kid === id;
  return named && "secret" in parsed && typeof parsed.secret === "string"
    ? Buffer.from(parsed.secret, "base64")
    : null;
}

function parsedJson(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    return null;
  }
}

export function spkiOf(key: KeyObject): string {
  return key.export({ format: "der", type: "spki" }).toString("base64");
}

function publicKeyOf(spki: string): KeyObject | null {
  return ed25519(() =>
    createPublicKey({ key: Buffer.from(spki, "base64"), format: "der", type: "spki" }),
  );
}

function privateKeyOf(pkcs8: Buffer): KeyObject | null {
  return ed25519(() => createPrivateKey({ key: pkcs8, format: "der", type: "pkcs8" }));
}

/** `null` : pas une clé Ed25519. L'erreur de `crypto` n'est pas gardée : elle pourrait citer la valeur. */
function ed25519(read: () => KeyObject): KeyObject | null {
  try {
    const key = read();
    return key.asymmetricKeyType === "ed25519" ? key : null;
  } catch {
    return null;
  }
}
