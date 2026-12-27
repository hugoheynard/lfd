import type {
  OrderDeadline,
  OrderDeadlineQuestion,
  OrderDeadlineVerdict,
} from "../../../order-cutoffs/index.js";

/** Le verdict, et s'il vient de la levée de l'heure limite générale. */
export interface PendingArrestVerdict {
  readonly verdict: OrderDeadlineVerdict;
  /** La saisie passe parce que le plan attend d'être arrêté à la main. */
  readonly openedByPendingArrest: boolean;
}

/**
 * **Le délai de commande d'une saisie de l'équipe** : l'heure limite générale
 * ne la ferme pas tant que le plan attend d'être arrêté à la main
 * (`documentation/fournil/arret-du-plan.md`). La passation et l'avis de
 * l'écran passent tous deux par ici : l'un n'annonce pas ce que l'autre refuse.
 *
 * `awaitsManualArrest` n'est demandé que si la règle générale est ce qui
 * retient le panier : une saisie à l'heure ne coûte aucune lecture de plus.
 * Jamais appelé pour un client.
 */
export async function verdictWhileArrestPending(
  deadline: OrderDeadline,
  awaitsManualArrest: (day: string) => Promise<boolean>,
  question: OrderDeadlineQuestion,
): Promise<PendingArrestVerdict> {
  const opposed = await deadline.verdict(question);
  if (
    opposed.kind === "open" ||
    opposed.source !== "general_rule" ||
    !(await awaitsManualArrest(question.serviceDay))
  ) {
    return { verdict: opposed, openedByPendingArrest: false };
  }
  const lifted = await deadline.verdict({
    ...question,
    asker: { ...question.asker, generalRule: "lifted" },
  });
  return { verdict: lifted, openedByPendingArrest: lifted.kind === "open" };
}
