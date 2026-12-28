import { Injectable } from "@nestjs/common";

import { AccessTokens, type TicketHolder, type TicketHolderKind } from "../domain/access-tokens.js";
import { AccessLinkKeys } from "./key-material.js";
import { macOf, sameMac } from "./link-mac.js";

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

/** Le lien d'accès en HMAC-SHA256, sous la clé des liens. */
@Injectable()
export class HmacAccessTokens extends AccessTokens {
  constructor(private readonly keys: AccessLinkKeys) {
    super();
  }

  assertReady(): void {
    this.keys.signingLinkKey();
  }

  issue(holder: TicketHolder): string {
    return `${bodyOf(holder)}${SEPARATOR}${signatureOf(this.keys.signingLinkKey(), holder)}`;
  }

  open(token: string): TicketHolder | null {
    const keys = this.keys.openingLinkKeys();
    const cut = token.lastIndexOf(SEPARATOR);
    const holder = cut <= 0 ? null : holderOf(token.slice(0, cut));
    if (holder === null) {
      return null;
    }
    const mac = token.slice(cut + 1);
    return keys.some((key) => sameMac(mac, signatureOf(key, holder))) ? holder : null;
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
function signatureOf(key: Buffer, holder: TicketHolder): string {
  return macOf(key, holder.kind === "registration" ? holder.id : `${holder.kind}:${holder.id}`);
}
