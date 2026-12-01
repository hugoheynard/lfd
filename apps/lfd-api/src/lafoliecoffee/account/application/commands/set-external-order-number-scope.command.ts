import type { ExternalOrderNumberScopePayload } from "@lfd/contracts";

/**
 * **Règle « Ce client donne une référence de commande »** pour une société —
 * sa valeur propre, et sur un principal « concerne aussi ses sites » et les
 * dérogations de ceux de ses sites que l'écran cite (plan
 * `reference-de-commande-du-client.md`, § 1). Acte **staff**, sous le droit
 * d'écriture de la fiche client ; `staffUserId` est l'id de la FICHE, reçu
 * de la porte.
 */
export class SetExternalOrderNumberScopeCommand {
  constructor(
    /** La société réglée : un principal, un site ou une société seule. */
    readonly companyId: string,
    readonly staffUserId: string,
    readonly payload: ExternalOrderNumberScopePayload,
  ) {}
}
