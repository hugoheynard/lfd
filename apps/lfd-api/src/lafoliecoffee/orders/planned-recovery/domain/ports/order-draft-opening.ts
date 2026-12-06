import type { OrderDraftPayload, OrderDraftView } from "@lfd/contracts";

/** Ce que l'ouverture d'un brouillon a fait : ouvert, ou refusé parce qu'il y en a un. */
export type OrderDraftOpeningOutcome =
  | { readonly kind: "opened"; readonly draft: OrderDraftView }
  | {
      readonly kind: "taken";
      /** La fiche staff qui a enregistré le brouillon en place, ou `null`. */
      readonly savedByStaffId: string | null;
    };

/**
 * **Ouvre le brouillon de saisie d'une société, s'il n'y en a pas** — la
 * reprise d'une commande planifiée
 * (`documentation/commandes/planificateur/plan-reprise-commande-sans-creneau.md`, § 3.2).
 *
 * Un port à part d'`OrderDraftRepository` (ISP) : celui-là remplace, celui-ci
 * crée et n'écrase jamais la saisie d'un collègue. **Atomique** : une création,
 * que l'unicité du brouillon par société refuse — pas « lire puis écrire ».
 */
export abstract class OrderDraftOpening {
  abstract open(
    companyId: string,
    payload: OrderDraftPayload,
    savedByStaffId: string,
  ): Promise<OrderDraftOpeningOutcome>;
}
