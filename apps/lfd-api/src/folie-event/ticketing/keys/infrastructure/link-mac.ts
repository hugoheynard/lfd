import { createHmac, timingSafeEqual } from "node:crypto";

/** HMAC-SHA256 en base64url : la signature des trois sortes de liens. */
export function macOf(key: Buffer, signed: string): string {
  return createHmac("sha256", key).update(signed, "utf8").digest("base64url");
}

/** La clé d'un seul usage, tirée de celle des liens : un lien d'une sorte ne s'ouvre pas comme une autre. */
export function derivedKey(key: Buffer, purpose: string): Buffer {
  return createHmac("sha256", key).update(purpose, "utf8").digest();
}

/** Temps constant : la comparaison ne dit pas jusqu'où un faux jeton est juste. */
export function sameMac(given: string, expected: string): boolean {
  const a = Buffer.from(given, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
