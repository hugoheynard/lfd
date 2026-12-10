/**
 * **L'application qui vend, telle que la facture la nomme** : chaque pièce
 * que La Folie Coffee demande porte cette valeur, et l'export comptable ne
 * reprend que les pièces qui la portent — ses comptes de ventes ne valent
 * que pour elles. Une VALEUR écrite dans `invoice.issuing_application`
 * (`CHECK invoice_issuing_application_known`) : elle ne se renomme que par
 * migration.
 */
export const LAFOLIECOFFEE_ISSUING_APPLICATION = "lafoliecoffee";
