/**
 * Le port `ProductImageLibrary` tel que la racine de composition l'implémente
 * sur la médiathèque.
 *
 * Il est DÉCLARÉ par le produit (`product/domain/ports/product-image-library.ts`),
 * qui a besoin de savoir qu'une image est déposée avant de l'accrocher ; ce
 * fichier n'en est que la porte publiée : on n'atteint la Folie Shop que par
 * `channels/`, et la classe — donc le jeton d'injection — est la même des
 * deux côtés.
 */
export { ProductImageLibrary } from "../../product/domain/ports/product-image-library.js";
