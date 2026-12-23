import { Injectable, type CanActivate } from "@nestjs/common";

import { attachActor } from "../../../../platform/context/request-context.store.js";

/**
 * Le journal dit « un client » de ces gestes, sans dire lequel : sans compte, il n'a
 * pas d'identifiant. N'ouvre ni ne refuse rien ; c'est le jeton qui décide, dans le
 * gestionnaire.
 */
@Injectable()
export class PublicClientGuard implements CanActivate {
  canActivate(): boolean {
    attachActor({ type: "customer", id: null });
    return true;
  }
}
