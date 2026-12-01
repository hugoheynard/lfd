import type { Order } from "../../domain/entities/order.js";
import type { ExternalOrderNumberPolicy } from "../../domain/ports/external-order-number-policy.js";

/**
 * **La référence de commande du client, jugée à la passation** (§ 2) —
 * partagée par la passation du client et la saisie de l'équipe ; ni
 * l'estimation ni la boutique invitée ne l'appellent. Le réglage se lit sur
 * la société QUI COMMANDE ; sans société, aucun réglage n'est coché. Le port
 * n'est interrogé que si une référence est saisie : une commande sans
 * référence passe comme avant, sans lecture de plus.
 */
export async function takeExternalOrderNumber(
  order: Order,
  companyId: string | null,
  entered: string | undefined,
  policy: ExternalOrderNumberPolicy,
): Promise<void> {
  const typed = (entered ?? "").trim() !== "";
  const accepted = typed && companyId !== null ? await policy.acceptsFor(companyId) : false;
  order.takeExternalOrderNumber(entered, accepted);
}
