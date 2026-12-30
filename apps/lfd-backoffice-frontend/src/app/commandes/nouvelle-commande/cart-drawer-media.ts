/**
 * Sous cette largeur, le panier passe en tiroir derrière la barre du bas. Seuil
 * PROPRE à la saisie, plus large que celui du back-office : la colonne du panier
 * n'est que le tiers du contenu, et sur un iPad mini à l'horizontale (1133 px, menu
 * ouvert) elle tombait à ~280 px, onglets coupés et réglages écrasés (Hugo,
 * 2026-11-03).
 */
export const CART_DRAWER_MEDIA = '(max-width: 1279px)';
