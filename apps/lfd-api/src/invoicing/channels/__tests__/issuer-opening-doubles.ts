import { IssuerOpening } from "../requests/issuer-opening.js";

/**
 * Doublé de `IssuerOpening` : retient les sociétés ouvertes, dans l'ordre ;
 * `log`, s'il est fourni, reçoit `issuer:open` à chaque ouverture.
 */
export class RecordingIssuerOpening extends IssuerOpening {
  readonly opened: string[] = [];

  constructor(private readonly log?: string[]) {
    super();
  }

  openIssuer(legalEntityId: string): Promise<void> {
    this.log?.push("issuer:open");
    this.opened.push(legalEntityId);
    return Promise.resolve();
  }
}
