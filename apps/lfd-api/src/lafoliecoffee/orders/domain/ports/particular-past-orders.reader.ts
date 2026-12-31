import type { CounterParticularPastOrderView } from "@lfd/backoffice-contracts";

/** Combien de commandes passées la saisie propose comme modèles. */
export const PARTICULAR_PAST_ORDERS_LIMIT = 30;

/**
 * Les commandes **sans société** d'une personne, à reprendre à la saisie. Un
 * port à part d'`OrderReader` : celui-ci sert l'adresse, la note et le
 * paiement, que la saisie n'a pas à lire.
 */
export abstract class ParticularPastOrdersReader {
  /** Les {@link PARTICULAR_PAST_ORDERS_LIMIT} dernières, la plus récente en tête. */
  abstract recentOf(buyerUserId: string): Promise<readonly CounterParticularPastOrderView[]>;
}
