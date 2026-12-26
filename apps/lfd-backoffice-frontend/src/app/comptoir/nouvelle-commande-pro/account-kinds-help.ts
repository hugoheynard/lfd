/**
 * **Ce que sont un compte au comptoir et un prospect**, dits une seule fois :
 * la prise de commande et les réglages montrent les mêmes mots
 * (`plan-comptes-du-comptoir.md`, § 3).
 */
export interface AccountKindHelp {
  /** Le nom du « ? » pour un lecteur d'écran. */
  readonly label: string;
  readonly text: string;
}

export const COUNTER_ACCOUNT_HELP: AccountKindHelp = {
  label: 'Qu’est-ce qu’un compte au comptoir ?',
  text: 'Un client pro qui veut commander tout de suite, sans donner son SIRET. Il commande au compte, retire en boutique et règle par virement ; le service commercial complète sa fiche ensuite.',
};

export const PROSPECT_HELP: AccountKindHelp = {
  label: 'Qu’est-ce qu’un prospect ?',
  text: 'Une enseigne que l’on démarche, pas encore cliente : par exemple pour lui offrir une dégustation. Elle ne commande pas au compte tant que le service commercial ne l’a pas validée, et aucun e-mail ne lui est envoyé à la création.',
};
