import { normalizedAppNameKey } from "../../value-objects/third-party-app-name.js";
import { ThirdPartyAppChoices, type ProposedThirdPartyApp } from "../third-party-app-choices.js";

/**
 * Les applications proposées à la saisie, en mémoire : le nom se compare
 * comme la base le compare (`lower(btrim(name))`). Vide par défaut — toute
 * application tierce est alors « Autre ».
 */
export class ProposedThirdPartyApps extends ThirdPartyAppChoices {
  constructor(private readonly apps: readonly ProposedThirdPartyApp[] = []) {
    super();
  }

  proposed(id: string): Promise<ProposedThirdPartyApp | null> {
    return Promise.resolve(this.apps.find((app) => app.id === id) ?? null);
  }

  proposedNamed(name: string): Promise<ProposedThirdPartyApp | null> {
    const key = normalizedAppNameKey(name);
    return Promise.resolve(this.apps.find((app) => normalizedAppNameKey(app.name) === key) ?? null);
  }
}
