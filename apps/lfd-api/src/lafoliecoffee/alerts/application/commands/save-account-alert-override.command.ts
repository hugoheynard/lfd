import type { AccountAlertOverride } from "@lfd/backoffice-contracts";

/** Commande **staff** : faire déroger un compte à une règle globale. */
export class SaveAccountAlertOverrideCommand {
  constructor(
    readonly companyId: string,
    readonly override: AccountAlertOverride,
    /** L'id de la fiche du staff qui déroge — « qui a coupé les alertes ici ? ». */
    readonly staffUserId: string,
  ) {}
}
