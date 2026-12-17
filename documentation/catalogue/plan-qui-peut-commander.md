# Plan — « Qui peut le commander » : un seul réglage au Catalogue publié

> 🟦 Décidé par Hugo le 2026-12-17. Lot 1 en production depuis le 2026-12-17. Remplace le lot F3
> de [`plan-fin-du-sur-mesure.md`](plan-fin-du-sur-mesure.md), jamais déployé,
> et déplace au commerce la case « Sur mesure » du référentiel (D1 de
> [`plan-articles-sur-mesure.md`](plan-articles-sur-mesure.md), § 13).

## 1. En simple

Chaque déclinaison a UN réglage, dans Gestion Boutique › Catalogue publié :

| Choix                | Qui la voit en boutique                          | Qui peut la saisir                       |
| -------------------- | ------------------------------------------------ | ---------------------------------------- |
| **Tout le monde**    | toute la clientèle de l'article                  | clients et équipe                        |
| **Certains clients** | les comptes choisis ; personne s'il n'y en a pas | ces comptes, et l'équipe pour eux        |
| **Équipe seulement** | personne                                         | l'équipe, pour n'importe quel compte pro |

« Certains clients » est l'ancien « Sur mesure ». « Équipe seulement » sert
d'abord à la restauration : des plats que l'équipe met au compte d'un pro venu
manger ([`plan-restauration-au-compte.md`](../comptoir/plan-restauration-au-compte.md)).

Le réglage ne fait que **restreindre** l'audience du référentiel, le masquage
et la validation, qui restent jugés avant lui.

## 2. Ce qui existe (ouvert le 2026-12-17)

- Le référentiel pose `customRecipe` par déclinaison ; le fait de fiche l'écrit
  en `catalog_items.custom_recipe`. Le référentiel ne connaît aucun client.
- Le commerce tient `catalog_item_reservations` (article × société) et
  `catalog_item_overrides` (masquage, mise en avant, `reserved_visibility`).
- Le mur : `servableItemOf` (`catalog-item-access.ts`) compose l'article que
  `servedTo` puis `servedToViewer` jugent. Les lecteurs internes (fournil,
  heure limite, promotions…) passent par `staffViewer("pro")`, donc par
  `servedTo` seul, et voient le sur mesure.
- Un article ordinaire réservé (possible tant que F3 n'est pas posé) est caché
  aux autres pros.
- La saisie de l'équipe tarife avec le lecteur du CLIENT
  (`OrderLinePricing.billingViewer`) ; `minimumsWaived` y dit « l'équipe
  saisit ». Ses prix viennent du rayon en cache du client (`RecognisedShelf`).

## 3. Décisions

- **A1. La colonne.** `catalog_item_overrides.order_access` `TEXT NULL`, CHECK
  `everyone | selected_accounts | staff_only`. `NULL` = jamais décidé ici. Le
  déclencheur `catalog_item_overrides_context_version` est recréé avec elle.
- **A2. Le repli.** L'accès effectif d'un article non décidé est
  `selected_accounts` si `custom_recipe` ou s'il a une réservation, sinon
  `everyone`. C'est exactement ce que le mur fait aujourd'hui : la migration
  ne déplace aucune donnée et ne change ce que voit personne.
- **A3. La règle.** `everyone` décidé : les réservations restantes ne comptent
  plus. Elles ne sont **pas effacées** : revenir à « Certains clients » les
  retrouve. `staff_only` : absent pour le public, le pro anonyme et le pro
  reconnu ; servi au personnel, aux lignes gardées d'une révision, et à la
  saisie de l'équipe (`ProCatalogViewer.staffEntry`).
- **A4. La saisie de l'équipe.** `staffEntry` n'est posé que par
  `CatalogViewers.forBilling`, sur `OrderParties.staffEntry` — l'AUTEUR du
  geste. 🔴 Jamais sur `minimumsWaived` : le devis d'une demande de
  modification applique à un client les règles de l'équipe, et lui aurait
  rendu le nom et le prix du plat. Le rayon en cache du
  client ne le porte jamais : la table des prix de la saisie ajoute les
  articles d'équipe par une lecture À PART, non mise en cache. Une vente
  d'équipe à un particulier reste refusée (audience `public`).
- **A5. Le geste.** `PUT /admin/catalog/:sku/order-access`, journalisé
  (`catalog_item.order_access_changed`, de → vers), droit `lfc_catalog`. Un
  agrégat à part, `ArticleAccess`, qui n'écrit que sa colonne : le masquage
  relit puis réécrit toutes ses décisions, et rouvrirait un article fermé au
  même instant. L'écran dit ce que le choix change avant de l'appliquer.
- **A5 bis. La liste de clients.** « Choisir les clients… », sur la ligne de
  l'article, ajoute et retire des comptes (droit `lfc_made_to_order:write`,
  et `b2b_companies:read` pour les proposer). La fiche du client garde le même
  geste (Hugo, 2026-12-17).
- **A6. Réserver** un article décidé autrement que « Certains clients » est
  refusé (409), avec le geste de sortie. Un article non décidé se réserve comme
  aujourd'hui (A2 le ferme aux autres).
- **A7. La case du référentiel part de l'écran au lot 1**, pas au lot 2 : deux
  endroits où l'un n'a plus d'effet laisseraient croire une recette fermée. Sa
  route, sa colonne et le champ du fil restent : A2 les lit encore.
- **A8. La fenêtre d'erreur.** Le 2026-11-02 la case était passée au
  référentiel parce qu'un article validé avant d'être réservé devenait visible
  de tous. Ici le réglage est offert **dès l'attente de validation**, et
  « Certains clients » sans compte ne sert personne. Une fiche neuve arrive
  « à valider », donc fermée. Une déclinaison détachée d'un article restreint
  est refusée à la validation (409) tant que rien n'est décidé pour elle.
- **A9. Le figé.** `order_lines.made_to_order` dit « vendu sur mesure » : la
  décision si elle existe, sinon la case du référentiel seule — un article
  ordinaire réservé n'a jamais compté, et les rapports ne bougent pas.
- **A10. Les options.** `GET /shop/catalogue/options` ne nomme que les articles
  du rayon de son lecteur ; elle nommait auparavant les articles cachés.
- **A11. Hors du lot.** Un panier récurrent refuse un article d'équipe
  (`ReservedArticleGuard` lit en client). Les habituels d'un client peuvent
  nommer un plat qu'il a déjà acheté, comme « plus disponible ». La carte d'un
  site et le tarif convenu d'un payeur sur devis s'appliquent aussi.

## 4. Lots

1. **Étendre et basculer** : A1 à A9. Additif ; l'ancien code ignore la
   colonne. ⚠️ Retour arrière : un article « Équipe seulement » redeviendrait
   visible des pros, et un article « Certains clients » décidé ici sans
   réservation aussi. Les masquer avant de revenir en arrière. Ne régler
   aucun article avant la fin du déploiement : l'ancien conteneur ignore la
   colonne et pourrait ranger un rayon trop ouvert quelques minutes.
2. **Resserrer**, dans un autre déploiement, après constat en production :
   reporter en `order_access` les articles que le repli ferme encore, retirer
   l'opération « Passer sur mesure les articles attribués », la route et le
   champ `customRecipe` du référentiel, puis le repli.

## 5. Tests

Table de vérité accès × réservation × lecteur ; repli identique à l'existant ;
e2e : équipe seulement absent du rayon du pro, du rayon public et de la
passation du pro, accepté en saisie d'équipe, au devis et à la révision ; **le
rayon du client lu après une saisie d'équipe ne le contient pas** ; réserver un
article ouvert à tous → 409 ; fait de fiche rejoué → la décision reste.
