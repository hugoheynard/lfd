/**
 * Ce que l'écran répond à une lecture. Un objet neuf par réponse : deux fois
 * la même phrase font deux signaux.
 */
export interface ScanVerdict {
  readonly tone: 'accepted' | 'refused';
  readonly message: string;
  /** Une précision sur une lecture qui a déjà sonné : le texte et l'annonce, sans bip. */
  readonly quiet?: boolean;
}
