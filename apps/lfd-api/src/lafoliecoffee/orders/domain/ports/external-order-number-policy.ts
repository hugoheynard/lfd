/**
 * **« Cette société commandante accepte-t-elle une référence de commande ? »**
 * (`reference-de-commande-du-client.md`, § 1 et § 2) — le réglage
 * effectif de la société QUI COMMANDE, jamais celui de son payeur : sa valeur
 * propre, sinon « concerne aussi ses sites » de son principal, sinon non. Port étroit,
 * déclaré par la commande, implémenté par le compte client (qui possède le
 * réglage) ; `appBootstrap/wiring/lafoliecoffee/external-order-number-policy.module.ts` les relie.
 */
export abstract class ExternalOrderNumberPolicy {
  /** `false` : ni valeur propre ni héritage coché, ou société inconnue. */
  abstract acceptsFor(companyId: string): Promise<boolean>;
}

/**
 * Le réglage d'aucune société : une référence envoyée est refusée. Le défaut
 * des passations construites sans le port (les doubles des suites) ; Nest
 * injecte toujours l'adaptateur.
 */
export const NO_EXTERNAL_ORDER_NUMBER: ExternalOrderNumberPolicy = {
  acceptsFor: () => Promise.resolve(false),
};
