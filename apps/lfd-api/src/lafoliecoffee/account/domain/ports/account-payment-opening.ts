import type { CollectionMeansName } from "@lfd/contracts";

/** Le compte à qui l'on accorde le paiement au compte, et le nom que le journal affiche. */
export interface OpenedAccountPayer {
  readonly id: string;
  readonly name: string;
}

/**
 * **Accorder le paiement au compte, c'est dire comment le client règle**
 * (`plan-paiement-au-compte-en-procedure.md`, § 2).
 *
 * Déclaré ici et implémenté par la comptabilité, qui possède les moyens
 * d'encaissement ; relié à la racine de composition, comme
 * `CounterPayerOpening`. Appelé DANS la transaction, APRÈS l'écriture de
 * l'accord : la carte par lien n'est permise qu'à un client au compte, et un
 * refus du moyen annule l'accord avec lui.
 */
export abstract class AccountPaymentOpening {
  /**
   * Pose `means` chez chaque entité en service, au nom de `staffUserId`. Un
   * site facturé chez son principal n'a pas de moyen à lui : rien ne s'écrit.
   * `null` n'est admis que si le payeur a déjà choisi chez toutes.
   */
  abstract open(
    payer: OpenedAccountPayer,
    means: CollectionMeansName | null,
    at: Date,
    staffUserId: string,
  ): Promise<void>;
}
