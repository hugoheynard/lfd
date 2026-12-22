/**
 * **La commande est-elle engagée ?** — facturée, relevée, prélevée, ou son
 * reste déjà demandé à la carte. Une seule définition : celle du solde
 * (`OrderBillingCloser.isEngaged`, les bons de livraison), que ce port
 * expose aux commandes sans la recopier (`appBootstrap/wiring/packing/delivery-note-planning.module.ts`).
 * Un engagement qu'on ne sait pas établir compte comme engagé.
 */
export abstract class OrderEngagementReader {
  abstract isEngaged(orderId: string): Promise<boolean>;
}
