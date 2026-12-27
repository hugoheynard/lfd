import { sign, verify, type KeyObject } from "node:crypto";

const SEPARATOR = ".";

/** `<kid>.<billet>.<signature base64url de « kid.billet »>`. */
export function signQr(kid: string, privateKey: KeyObject, ticketId: string): string {
  const payload = `${kid}${SEPARATOR}${ticketId}`;
  const signature = sign(null, Buffer.from(payload, "utf8"), privateKey);
  return `${payload}${SEPARATOR}${signature.toString("base64url")}`;
}

/** Le `kid` qu'annonce un jeton, avant toute vérification ; `null` s'il est mal formé. */
export function kidOf(token: string): string | null {
  return partsOf(token)?.kid ?? null;
}

/** Le billet, si une de ces clés a signé ce jeton. */
export function verifiedTicket(token: string, keys: ReadonlyMap<string, KeyObject>): string | null {
  const parts = partsOf(token);
  const key = parts === null ? undefined : keys.get(parts.kid);
  if (parts === null || key === undefined) {
    return null;
  }
  const { kid, ticketId, signature } = parts;
  const payload = Buffer.from(`${kid}${SEPARATOR}${ticketId}`, "utf8");
  return verify(null, payload, key, Buffer.from(signature, "base64url")) ? ticketId : null;
}

function partsOf(token: string) {
  const [kid = "", ticketId = "", signature = "", ...rest] = token.split(SEPARATOR);
  return kid === "" || ticketId === "" || signature === "" || rest.length > 0
    ? null
    : { kid, ticketId, signature };
}
