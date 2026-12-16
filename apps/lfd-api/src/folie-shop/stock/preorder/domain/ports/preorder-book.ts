import type { PreorderQuota } from "../entities/preorder-quota.js";
import type { Preorder } from "../entities/preorder.js";

/**
 * Le port d'écriture des contingents et de leurs précommandes (`plan-stock.md`,
 * § 7.2).
 *
 * 🔴 **L'ordre des verrous** : un contingent se prend APRÈS la valeur des
 * articles et leurs soldes, et dans l'ordre des SKU ; ses précommandes ne se
 * touchent que sous lui. Poser, relâcher, servir et faire expirer passent donc
 * tous par {@link hold}, jamais par la précommande d'abord.
 */
export abstract class PreorderBook {
  /** Le contingent, verrouillé jusqu'à la fin de l'unité de travail ; `null` : jamais ouvert. */
  abstract hold(locationId: string, sku: string): Promise<PreorderQuota | null>;

  abstract save(quota: PreorderQuota): Promise<void>;

  /** Les précommandes en attente d'un contingent, par ordre d'arrivée, échues comprises. À lire sous {@link hold}. */
  abstract waitingAt(locationId: string, sku: string): Promise<readonly Preorder[]>;

  /** La précommande en attente de cette ligne ; au plus une (une unicité partielle le tient). */
  abstract waitingFor(orderLineRef: string): Promise<Preorder | null>;

  abstract add(preorder: Preorder): Promise<void>;

  abstract update(preorder: Preorder): Promise<void>;
}
