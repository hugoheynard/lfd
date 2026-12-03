/**
 * **La naissance des réglages d'émission d'une société**
 * (`plan-bloc-invoicing.md`, § 3.5, point 1) : la déclaration d'une société
 * ouvre sa ligne `invoice_issuer` dans la même transaction. Ce n'est pas un
 * réglage (§ 3.4) : seul le bloc écrit la ligne, l'appelant ne fait que
 * demander qu'elle existe.
 *
 * Port à part d'`Invoices` (ISP) : celui qui déclare une société n'émet rien.
 */
export abstract class IssuerOpening {
  /** Ouvre les réglages par défaut, dans l'unité de travail de l'appelant. */
  abstract openIssuer(legalEntityId: string): Promise<void>;
}
