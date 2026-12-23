# Le chiffre d'affaires — la première vue d'Analytics

> ✅ **En production depuis le 2026-12-11** (demandé par Hugo : « que la première page
> soit dédiée au CA »).

## Partie 1 — l'idée, simplement

En ouvrant Analytics › La Folie Coffee, on voit d'abord **combien on vend, si ça
monte, et qui le porte**. On choisit une période, et chaque chiffre est comparé à
la période d'avant.

```mermaid
flowchart LR
  P["Période choisie<br/>ce mois, 30 jours, 90 jours, 12 mois"] --> C["Les commandes qui comptent"]
  A["Période d'avant,<br/>de même longueur"] --> C
  C --> K["CA HT, commandes,<br/>panier moyen"]
  C --> G["Jour par jour"]
  C --> V["Pro / particulier<br/>Retrait / livraison<br/>Activité des pros"]
  C --> T["Dix premiers clients"]
```

- **« Ce mois »** se compare aux mêmes jours du mois d'avant : le 11, du 1er
  au 11. Comparé au mois entier, chaque début de mois montrerait une chute.
- **Un mois passé** se choisit avec les flèches à côté du mois : il se lit
  entier et se compare au mois d'avant entier. La flèche suivante s'arrête au
  mois en cours.
- **30, 90 jours, 12 mois** se comparent aux jours qui précèdent. La journée en
  cours compte, alors qu'elle n'est pas finie.
- **Sans rien avant**, l'écran dit « Rien à comparer », jamais un pourcentage.
- **« Voir plus »**, sur la carte du panier moyen, déplie ce qui le fait bouger
  ([`le-panier-moyen.md`](le-panier-moyen.md)).

### Deux diagrammes, deux questions

| Diagramme                     | Question                                        | Réglage                         |
| ----------------------------- | ----------------------------------------------- | ------------------------------- |
| Où en est-on ? (cumul)        | en avance ou en retard sur la période d'avant ? | la période, en haut de la page  |
| CA HT par jour, semaine, mois | combien à chaque pas de temps ?                 | 31 jours, 8 semaines ou 12 mois |

Le cumul additionne le CA depuis le premier jour : la courbe bleue au-dessus de
la pointillée, on est en avance. Sans aucune vente avant, il n'y a pas de
pointillée.

Les barres ne suivent pas la période du haut : elles ont leur propre fenêtre. La
case **« B2B et B2C à côté »** ajoute, près de chaque total, la barre des pros et
celle des particuliers. La semaine commence le lundi ; la dernière barre, en
cours, est plus pâle. Le montant abrégé (« 16,7 k€ ») est écrit au-dessus du
total, le montant exact dans l'infobulle ; sur un téléphone, la vue par jour n'a
que l'infobulle. Les semaines portent leur numéro ISO (« S49 »).

### Par activité

Un anneau répartit le **CA des clients pros** par famille d'activité, d'après le
code NAF de leur société. Les particuliers n'y sont pas : ses parts se lisent sur
le CA pro, pas sur le total. Les familles se règlent à part
([`les-familles-d-activite.md`](les-familles-d-activite.md)).

### Les frais de livraison

Un tableau rapporte les frais facturés au **CA des commandes livrées** (frais
compris), puis dit ce qui a été offert : combien de livraisons, combien de
clients, et le **manque à gagner**, réparti entre le seuil de la zone et les
promotions.

- **Aucune exemption n'est attachée à un compte** : une livraison est offerte
  parce que le panier dépasse le seuil de la zone, ou par une promotion. Un
  « client exempté » est donc un client qui a eu au moins une livraison offerte
  sur la période ; il a pu en payer d'autres.
- Le montant est celui **figé sur la commande** le jour de la passation.
- Ce n'est pas une perte certaine : sans livraison offerte, certains auraient
  commandé moins. Une zone dont le tarif est à zéro n'y figure pas.

### Les modes de paiement des comptes pros

> ✅ En production depuis le 2026-12-22.

En bas de page, deux barres à 100 % : la part des **comptes** par mode de
paiement, et la part du **CA pro**. L'écart entre les deux dit quels modes
pèsent plus que leur nombre. Dessous, l'évolution : une barre à 100 % par mois
(12) ou par semaine (8), en comptes ou en CA.

| Mode                             | Ce que c'est                                      |
| -------------------------------- | ------------------------------------------------- |
| Prélèvement SEPA, virement, lien | une commande au compte, et le moyen de son payeur |
| Carte à la commande              | une commande encaissée en ligne                   |

- **Les comptes pros qui ont commandé** sur la période. Les particuliers règlent
  en ligne : ils n'y sont pas, comme dans « Par activité ».
- **Un compte est compté une fois**, dans le mode qui porte le plus de son CA. Le
  CA, lui, se range commande par commande : un mode peut donc avoir du CA et
  aucun compte.
- **Le moyen est celui du jour de la commande** : un client passé au virement en
  décembre reste au prélèvement en novembre. Un site prend le moyen du payeur
  copié sur sa commande.
- **« Moyen à confirmer »** : un client au compte dont personne n'a dit comment il
  règle, ni choix ni mandat signé. Il est facturé au prélèvement par défaut ; dès
  qu'un choix existe, ses commandes passées se relisent au prélèvement.

### Ce qui compte, et ce qui ne compte pas

| Compté                                                      | Pas compté                                  |
| ----------------------------------------------------------- | ------------------------------------------- |
| commandes au compte, ou payées par carte                    | brouillons, annulées, cartes non encaissées |
| la livraison et la surtaxe de retard (dans le HT et le TTC) | commandes offertes                          |
|                                                             | commandes réglées à la caisse (vue à part)  |

Un **remboursement partiel n'est pas déduit** : même règle que les autres vues de
la croissance. Ce chiffre est celui des **commandes passées** ; il ne remplace ni
les factures ni la comptabilité.

## Partie 2 — technique

- **Route** : `GET /admin/growth/revenue?period=month|30|90|365[&month=AAAA-MM]`, sous
  `b2b_growth:read`, contrat `packages/contracts/backoffice/src/revenue-report.ts`.
  `month` n'est admis qu'avec la période « mois » ; un mois qui n'est pas passé
  se lit comme le mois en cours (`domain/revenue/revenue-periods.ts`).
- **Cumul** : calculé par le serveur (`cumulativeHtCents` de chaque jour), jamais
  additionné par l'écran.
- **Barres** : `GET /admin/growth/revenue/bars?grain=day|week|month`, une seule
  requête, les mêmes cases que le rapport (`domain/revenue/revenue-bars.ts`).
- **Modes de paiement** : `GET /admin/growth/revenue/payment-modes` (les
  paramètres du rapport) et `GET /admin/growth/revenue/payment-modes/trend?grain=week|month`,
  contrat `packages/contracts/backoffice/src/revenue-payment-modes.ts`. Une
  requête chacun, additionnée en base par compte et par mode ; le mode principal
  se choisit dans `domain/revenue/revenue-payment-modes.ts`. Le moyen à la date
  vient de la comptabilité
  (`accounting/infrastructure/collection-means-at.sql.ts`, traduction de
  `collectionMeansAt`). La facture, elle, prend le moyen de la période où la
  commande est soldée : une commande passée juste avant un changement peut y
  porter l'autre moyen.
- **Périmètre** : les constantes de
  `apps/lfd-api/src/lafoliecoffee/growth/domain/revenue-scope.ts`, les mêmes que
  les autres lecteurs de CA. Le HT est le TTC moins la TVA, comme l'export des
  ventes ; le panier moyen se calcule sur les marchandises, sans port ni surtaxe.
- **Trois requêtes** par affichage, additionnées en base
  (`prisma-revenue-report.reader.ts`) : les cases par jour, clientèle et
  acheminement des deux périodes, les livraisons (`free_delivery_waived_cents`),
  puis les premiers clients. Les ventilations
  viennent des mêmes cases que le total : leur somme le redonne au centime.
- **Jour** : celui de la passation, à Paris. Les graphes de « Croissance »
  rangent encore les leurs au jour UTC : une commande passée entre minuit et une
  ou deux heures peut y tomber la veille.
- **Écran** : `apps/lfd-backoffice-frontend/src/app/analytics/chiffre-d-affaires/`.
  `/analytics` y mène.

L'onglet « Volume / CA » de Croissance reste : secteurs NAF, concentration,
récurrent ou ponctuel, en TTC sur treize semaines.
