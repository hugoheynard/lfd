import { Injectable } from "@nestjs/common";

import { AccessTokens, type TicketHolder } from "../../keys/domain/access-tokens.js";
import { FolieEventSite } from "../domain/folie-event-site.js";

/** Le chemin de « mes billets » sur le site ; le jeton suit le `#`. */
const TICKETS_PATH = "/billets";
/** Le chemin d'un texte légal, dans une version précise. */
const TERMS_PATH = "/textes";
/** Le chemin où l'on accepte un billet donné ; le même jeton ouvrira ensuite « mes billets ». */
const ACCEPT_PATH = "/billets/recevoir";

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
    return this.linkTo(TICKETS_PATH, holder);
  }

  /** @throws {TicketingKeysMissingError} la clé du lien n'est pas posée. */
  acceptUrlOf(transferId: string): string {
    return this.linkTo(ACCEPT_PATH, { kind: "transfer", id: transferId });
  }

  /** Le texte tel qu'il a été accepté, même remplacé depuis ; vide sans texte ou sans site. */
  termsUrlOf(versionId: string | null): string {
    const origin = this.site.origin();
    return origin === null || versionId === null
      ? ""
      : `${origin}${TERMS_PATH}/${encodeURIComponent(versionId)}`;
  }

  private linkTo(path: string, holder: TicketHolder): string {
    const origin = this.site.origin();
    return origin === null ? "" : `${origin}${path}#${this.tokens.issue(holder)}`;
  }
}
