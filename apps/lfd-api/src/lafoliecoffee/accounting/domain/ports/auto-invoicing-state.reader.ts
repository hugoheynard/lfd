/**
 * **L'émission automatique est-elle allumée pour CETTE entité ?** — la
 * question de la retenue de l'e-mail « Votre facture » : allumée, la facture
 * de clôture part à son émission ; éteinte, émettre et envoyer sont deux
 * gestes. Une entité sans réglage est éteinte.
 */
export abstract class AutoInvoicingStateReader {
  abstract enabledFor(legalEntityId: string): Promise<boolean>;
}
