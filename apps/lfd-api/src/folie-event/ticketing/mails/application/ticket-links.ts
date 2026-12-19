import { Injectable } from "@nestjs/common";

import { AccessTokens, type TicketHolder } from "../../keys/domain/access-tokens.js";
import { FolieEventSite } from "../domain/folie-event-site.js";

/** Le chemin de « mes billets » sur le site ; le jeton suit le `#`. */
const TICKETS_PATH = "/billets";

/**
 * **Le lien « mes billets » d'un détenteur** (`plan-e2.md`, § 5.2) : le jeton
 * recalculé, jamais gardé. Vide quand le site n'est pas configuré : l'e-mail
 * part alors sans bouton, le QR de chaque billet y est quand même.
 */
@Injectable()
export class TicketLinks {
  constructor(
    private readonly site: FolieEventSite,
    private readonly tokens: AccessTokens,
  ) {}

  /** @throws {TicketingKeysMissingError} la clé du lien n'est pas posée. */
  urlOf(holder: TicketHolder): string {
    const origin = this.site.origin();
    return origin === null ? "" : `${origin}${TICKETS_PATH}#${this.tokens.issue(holder)}`;
  }
}
