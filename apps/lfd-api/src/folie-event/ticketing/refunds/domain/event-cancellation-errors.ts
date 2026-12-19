import {
  BusinessError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

const CENTS_PER_EURO = 100;

function euros(cents: number): string {
  const rest = String(cents % CENTS_PER_EURO).padStart(2, "0");
  return `${String(Math.trunc(cents / CENTS_PER_EURO))},${rest} €`;
}

/** L'aperçu validé ne dit plus ce que la base dit : on ne valide que ce qu'on a lu. */
export class CancellationPreviewOutdatedError extends BusinessError {
  constructor(current: { readonly purchases: number; readonly amountCents: number }) {
    super(
      "folie_event.event_cancellation.preview_outdated",
      `Des billets ont été vendus, remboursés ou scannés depuis l'aperçu : il y a maintenant ${String(current.purchases)} commande(s) et ${euros(current.amountCents)} à rendre. Relisez l'aperçu, puis validez à nouveau.`,
    );
  }
}

/** Aucune commande de cette annulation n'a échoué sous ce nom, ou elle est hors du mur. */
export class CancellationRefundFailureNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.event_cancellation.refund_failure_not_found",
      "Cette commande n'a aucun échec de remboursement pour cette annulation, ou elle appartient à une société que vous ne gérez pas : rechargez le suivi des remboursements.",
    );
  }
}

/** Un compte d'échecs relu négatif : la base le refuse, le code ne l'attend pas. */
export class InvalidCancellationRefundFailureError extends TechnicalError {
  constructor() {
    super(
      "folie_event.event_cancellation.refund_failure_invalid",
      "Un compte d'échecs de remboursement relu est invalide : signalez-le à l'équipe technique.",
    );
  }
}
