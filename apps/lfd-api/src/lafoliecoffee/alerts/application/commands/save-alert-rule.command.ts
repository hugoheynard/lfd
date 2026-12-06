import type { AlertRule } from "@lfd/backoffice-contracts";

/**
 * Commande **staff** : régler un type d'alerte pour toute la plateforme. Le type
 * n'est pas un argument séparé — il est le discriminant des paramètres, donc
 * déjà dans `rule`, et deux copies finiraient par diverger.
 */
export class SaveAlertRuleCommand {
  constructor(
    readonly rule: AlertRule,
    /** L'id de la fiche du staff qui écrit — figé pour que la trace reste répondable. */
    readonly staffUserId: string,
    /** La version que l'appelant avait sous les yeux (`null` = jamais réglé). */
    readonly expectedUpdatedAt: Date | null,
  ) {}
}
