/**
 * **L'interrupteur de l'émission automatique des factures.** Coupé, le passage
 * de 23h55 et son rattrapage horaire ne tentent rien : la facture s'émet par
 * le bouton du staff (décidé par Hugo le 2026-12-01).
 */
export abstract class InvoiceAutopilotSwitch {
  abstract enabled(): boolean;
}
