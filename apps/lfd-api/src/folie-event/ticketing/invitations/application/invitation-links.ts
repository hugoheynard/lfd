import { Injectable } from "@nestjs/common";

import { FolieEventSite } from "../../mails/domain/folie-event-site.js";
import { OfferLinkTokens } from "../domain/offer-link-tokens.js";

/** Le chemin de l'invitation sur le site ; le jeton suit le `#`, que le navigateur n'envoie pas. */
const INVITATION_PATH = "/billets/invitation";

/** **L'adresse à donner** d'un lien d'invitation, recalculée, jamais gardée. */
@Injectable()
export class InvitationLinks {
  constructor(
    private readonly site: FolieEventSite,
    private readonly tokens: OfferLinkTokens,
  ) {}

  /** `null` : le site n'est pas configuré, il n'y a pas d'adresse à donner. */
  urlOf(linkId: string): string | null {
    const origin = this.site.origin();
    return origin === null ? null : `${origin}${INVITATION_PATH}#${this.tokens.issue(linkId)}`;
  }
}
