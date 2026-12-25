/** Segments de clé du cadeau de commande (boutique) → ce que le texte est. */
export const GLOSSARY_GIFTS: Readonly<Record<string, string>> = {
  giftPerItem: 'Cadeau — annonce d’une opération, un par article',
  giftPerPiece: 'Cadeau — annonce d’une fiche, un par pièce',
  giftPerOrder: 'Cadeau — annonce, un par commande',
  giftOffered: 'Cadeau — mention « Offert » d’une ligne',
  giftUnnamed: 'Cadeau — nom de l’article quand il n’est pas connu',
  giftExhausted: 'Cadeau épuisé à la validation',
  giftChanged: 'Cadeau changé à la validation',
  giftFollows: 'Cadeau — note de la ligne, modification d’une commande',
  piecesGiftOne: 'Nombre d’articles, avec un offert',
  piecesGiftMany: 'Nombre d’articles, avec plusieurs offerts',
  recapGift: 'Récapitulatif — cadeau',
};
