/**
 * **« Ce payeur peut-il demander une facture à part ? »**
 * (`plan-facturer-une-commande-a-part.md`, § 4.5) — le réglage de la société
 * qui PAIE la commande, jamais celui du site qui commande. Port étroit, déclaré
 * par la commande, implémenté par le compte client (qui possède le réglage) ;
 * `appBootstrap/wiring/lafoliecoffee/separate-invoice-choice-policy.module.ts`
 * les relie.
 */
export abstract class SeparateInvoiceChoicePolicy {
  /** `false` : fermé, jamais réglé, ou société inconnue. */
  abstract isOpenFor(payerCompanyId: string): Promise<boolean>;
}

/**
 * Le choix ouvert à personne : une facture à part demandée est refusée. Le
 * défaut des passations construites sans le port (les doubles des suites) ;
 * Nest injecte toujours l'adaptateur.
 */
export const NO_SEPARATE_INVOICE_CHOICE: SeparateInvoiceChoicePolicy = {
  isOpenFor: () => Promise.resolve(false),
};
