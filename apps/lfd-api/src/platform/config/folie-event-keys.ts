import { createPrivateKey, createPublicKey, type KeyObject } from "node:crypto";

/**
 * **Les clés de la billetterie de Folie Event**
 * (`documentation/folie-event/plan-e2.md`, § 5.2, § 5.4 et § 10).
 *
 * Facultatives toutes les deux : absentes, l'API démarre, le bulletin de
 * démarrage le dit, et l'inscription répond 503 sans rien écrire — une API qui
 * ne démarrerait pas sans elles rendrait le retour arrière impossible.
 * Présentes et mal formées, elles refusent le démarrage : une clé qu'on croit
 * posée et qui ne signe rien est pire qu'une clé absente.
 */

/** Au moins 256 bits pour la clé du HMAC des liens d'accès. */
const ACCESS_KEY_MIN_BYTES = 32;
const KID = /^[A-Za-z0-9_-]{1,32}$/u;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/u;

/** Les clés Ed25519 du QR : une seule signe, toutes vérifient. */
export interface FolieEventTicketKeys {
  readonly signingKid: string;
  readonly privateKey: KeyObject;
  /** Par `kid`, la clé qui signe comprise. */
  readonly publicKeys: ReadonlyMap<string, KeyObject>;
}

/**
 * `FOLIE_EVENT_ACCESS_KEY` : la clé du HMAC des liens d'accès, en base64.
 *
 * @returns `null` si absente.
 */
export function parseFolieEventAccessKey(value: string | null): Buffer | null {
  if (value === null) {
    return null;
  }
  const key = BASE64.test(value) ? Buffer.from(value, "base64") : Buffer.alloc(0);
  if (key.length < ACCESS_KEY_MIN_BYTES) {
    throw new Error(
      `FOLIE_EVENT_ACCESS_KEY doit être au moins ${String(ACCESS_KEY_MIN_BYTES)} octets aléatoires en base64 (openssl rand -base64 32) : corrigez la valeur, ou retirez-la pour démarrer sans inscriptions.`,
    );
  }
  return key;
}

interface RawTicketKey {
  readonly kid: string;
  readonly privateKey?: string;
  readonly publicKey: string;
}

/**
 * `FOLIE_EVENT_TICKET_KEYS` : `[{ kid, privateKey?, publicKey }]` en JSON, les
 * clés en DER base64 (PKCS#8 pour la privée, SPKI pour la publique), Ed25519.
 * Une seule porte sa partie privée, et elle doit correspondre à sa publique.
 *
 * @returns `null` si absente.
 */
export function parseFolieEventTicketKeys(value: string | null): FolieEventTicketKeys | null {
  if (value === null) {
    return null;
  }
  const entries = rawEntries(value);
  const publicKeys = new Map<string, KeyObject>();
  for (const entry of entries) {
    if (publicKeys.has(entry.kid)) {
      refuse(`le kid « ${entry.kid} » apparaît deux fois`);
    }
    publicKeys.set(entry.kid, ed25519(entry.publicKey, "publique", entry.kid));
  }
  const signing = entries.filter((entry) => entry.privateKey !== undefined);
  const [signer] = signing;
  if (signing.length !== 1 || signer?.privateKey === undefined) {
    return refuse("une clé, et une seule, porte sa partie privée : celle qui signe");
  }
  const privateKey = ed25519(signer.privateKey, "privée", signer.kid);
  const derived = createPublicKey(privateKey).export({ format: "der", type: "spki" });
  const declared = publicKeys.get(signer.kid)?.export({ format: "der", type: "spki" });
  if (declared === undefined || !derived.equals(declared)) {
    refuse(`la clé privée de « ${signer.kid} » ne correspond pas à sa clé publique`);
  }
  return { signingKid: signer.kid, privateKey, publicKeys };
}

function rawEntries(value: string): readonly RawTicketKey[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return refuse("la valeur n'est pas du JSON");
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return refuse("une liste d'au moins une clé est attendue");
  }
  return parsed.map((entry: unknown) => rawEntry(entry));
}

function rawEntry(entry: unknown): RawTicketKey {
  if (typeof entry !== "object" || entry === null) {
    return refuse("chaque clé est un objet { kid, privateKey?, publicKey }");
  }
  const kid: unknown = "kid" in entry ? entry.kid : undefined;
  const publicKey: unknown = "publicKey" in entry ? entry.publicKey : undefined;
  const privateKey: unknown = "privateKey" in entry ? entry.privateKey : undefined;
  if (typeof kid !== "string" || !KID.test(kid)) {
    return refuse("chaque kid fait 1 à 32 caractères parmi A-Z, a-z, 0-9, « - » et « _ »");
  }
  if (typeof publicKey !== "string") {
    return refuse(`la clé « ${kid} » n'a pas de publicKey`);
  }
  if (privateKey !== undefined && typeof privateKey !== "string") {
    return refuse(`la privateKey de « ${kid} » n'est pas une chaîne`);
  }
  return privateKey === undefined ? { kid, publicKey } : { kid, publicKey, privateKey };
}

function ed25519(der: string, side: "publique" | "privée", kid: string): KeyObject {
  let key: KeyObject;
  try {
    const bytes = Buffer.from(der, "base64");
    key =
      side === "privée"
        ? createPrivateKey({ key: bytes, format: "der", type: "pkcs8" })
        : createPublicKey({ key: bytes, format: "der", type: "spki" });
  } catch {
    return refuse(`la clé ${side} de « ${kid} » n'est pas une clé DER en base64`);
  }
  if (key.asymmetricKeyType !== "ed25519") {
    refuse(`la clé ${side} de « ${kid} » n'est pas une clé Ed25519`);
  }
  return key;
}

function refuse(reason: string): never {
  throw new Error(
    `FOLIE_EVENT_TICKET_KEYS est mal formée : ${reason}. Corrigez la valeur, ou retirez-la pour démarrer sans inscriptions.`,
  );
}
