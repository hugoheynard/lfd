/**
 * Les segments des textes de la référence de commande donnée par le client
 * (`documentation/commandes/passation/reference-de-commande-du-client.md`) :
 * le champ du panier, le rappel de la confirmation, et la correction depuis
 * « Mes commandes ».
 */
export const GLOSSARY_EXTERNAL_ORDER_NUMBER: Readonly<Record<string, string>> = {
  externalOrderNumber: 'Référence de commande du client — champ',
  externalOrderNumberHint: 'Référence de commande du client — aide',
  externalOrderNumberOptional: 'Référence de commande du client — mention « facultatif »',
  externalOrderNumberTooLong: 'Référence de commande du client — trop longue',
  recapExternalOrderNumber: 'Récapitulatif — référence de commande du client',
  detailExternalOrderNumber: 'Détail — référence de commande du client',
  externalOrderNumberTitle: 'Correction de la référence — titre',
  externalOrderNumberSubtitle: 'Correction de la référence — sous-titre',
  externalOrderNumberAdd: 'Correction de la référence — bouton « ajouter »',
  externalOrderNumberChange: 'Correction de la référence — bouton « corriger »',
  externalOrderNumberSave: 'Correction de la référence — enregistrer',
  externalOrderNumberCancel: 'Correction de la référence — annuler',
  externalOrderNumberClear: 'Correction de la référence — effacer',
  externalOrderNumberClearOnly: 'Correction de la référence — effacer seulement',
  externalOrderNumberRefused: 'Correction de la référence — refus',
  externalOrderNumberRefusedInvalid: 'Correction de la référence — refus (forme)',
  externalOrderNumberRefusedInvoiced: 'Correction de la référence — refus (déjà facturée)',
  externalOrderNumberRefusedNotAccepted:
    'Correction de la référence — refus (le client ne donne plus de référence)',
  externalOrderNumberRefusedQuote: 'Correction de la référence — refus (devis de période)',
};
