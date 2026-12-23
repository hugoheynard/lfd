import { createHmac, timingSafeEqual } from "node:crypto";

import { AccessTokens, type TicketHolder, type TicketHolderKind } from "../domain/access-tokens.js";
import { TicketingKeysMissingError } from "../domain/key-errors.js";

const SEPARATOR = ".";

/**
 * Le préfixe du genre dans le jeton. Une inscription n'en porte pas : ses
 * jetons gardent la forme `<id>.<mac>` qu'ils ont toujours eue. Un
 * identifiant est un ULID, sans tiret : `p-`, `o-` et `t-` ne le commencent jamais.
 */
const PREFIXES: Readonly<Record<Exclude<TicketHolderKind, "registration">, string>> = {
  purchase: "p-",
  offer: "o-",
  transfer: "t-",
};

/**
 * Le lien d'accès en HMAC-SHA256, sous `FOLIE_EVENT_ACCESS_KEY`. Construit par
 * une fabrique du module à partir d'`AppConfig` : `null`, chaque usage lève
 * {@link TicketingKeysMissingError}.
 */
export class HmacAccessTokens extends AccessTokens {
  constructor(private readonly key: Buffer | null) {
    super();
  }

  assertReady(): void {
    this.requireKey();
  }

  issue(holder: TicketHolder): string {
    return `${bodyOf(holder)}${SEPARATOR}${macOf(this.requireKey(), holder)}`;
  }

  open(token: string): TicketHolder | null {
    const key = this.requireKey();
    const cut = token.lastIndexOf(SEPARATOR);
    if (cut <= 0) {
      return null;
    }
    const holder = holderOf(token.slice(0, cut));
    if (holder === null) {
      return null;
    }
    const given = Buffer.from(token.slice(cut + 1), "utf8");
    const expected = Buffer.from(macOf(key, holder), "utf8");
    // Temps constant : la comparaison ne dit pas jusqu'où un faux jeton est juste.
    return given.length === expected.length && timingSafeEqual(given, expected) ? holder : null;
  }

  private requireKey(): Buffer {
    if (this.key === null) {
      throw new TicketingKeysMissingError();
    }
    return this.key;
  }
}

function bodyOf({ kind, id }: TicketHolder): string {
  return kind === "registration" ? id : `${PREFIXES[kind]}${id}`;
}

function holderOf(body: string): TicketHolder | null {
  for (const kind of ["purchase", "offer", "transfer"] as const) {
    if (body.startsWith(PREFIXES[kind])) {
      const id = body.slice(PREFIXES[kind].length);
      return id === "" ? null : { kind, id };
    }
  }
  return { kind: "registration", id: body };
}

/** Une inscription signe son identifiant seul ; les autres, leur genre avec. */
function macOf(key: Buffer, holder: TicketHolder): string {
  const signed = holder.kind === "registration" ? holder.id : `${holder.kind}:${holder.id}`;
  return createHmac("sha256", key).update(signed, "utf8").digest("base64url");
}
