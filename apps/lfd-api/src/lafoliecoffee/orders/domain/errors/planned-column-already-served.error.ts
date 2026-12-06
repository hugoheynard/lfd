import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * La colonne planifiée a déjà sa commande (index `orders_one_per_planned_column`) :
 * la commande de celui-ci s'annule avec sa transaction. Deux balayages qui
 * se croisent — la passation automatique le traduit en « déjà passée » —, ou
 * une saisie de l'équipe qui reprend une colonne déjà reprise : la phrase est
 * pour elle.
 */
export class PlannedColumnAlreadyServedError extends BusinessError {
  constructor(readonly columnId: string) {
    super(
      "orders.planned_column.already_served",
      "Cette commande planifiée a déjà été passée : détachez-la pour passer une commande ordinaire.",
    );
  }
}
