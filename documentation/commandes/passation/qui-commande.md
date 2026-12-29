# Qui commande, et sous quelle forme

> **Doc d'état, 2026-12-26.** La page Réglages › Commandes › Qui commande,
> demandée par Hugo le 2026-11-29 ( « centraliser en une
> page les réglages de quelle audience et staff peuvent commander sous quelle
> forme »), rangée en onglets, l'ouverture comprise, le 2026-12-26. Ce qui reste à faire est au § 8. Maquette d'exemple :
> [`maquettes/qui-commande.html`](maquettes/qui-commande.html), qui s'ouvre
> d'un double-clic (ses cases sont inventées, elle n'est pas en fold).

# Partie 1 — en simple

Pour savoir si un client — ou l'équipe pour lui — peut commander d'une
certaine façon, il fallait ouvrir cinq écrans et connaître des règles que le
code applique sans réglage. Une seule page répond désormais, d'un coup d'œil.

```mermaid
flowchart TB
  subgraph page["Réglages › Commandes › Qui commande"]
    G["Onglet Grille<br/>le point, un client,<br/>5 saisies × 5 formes"]
    O["Onglet Ouverture<br/>pros, particuliers, premier jour,<br/>exemptions"]
    L["Onglet Livraison et jour même<br/>livraison, aujourd'hui,<br/>par point"]
    T["Onglet Équipe et règles<br/>en lecture"]
  end
  O -->|"la grille se recalcule"| G
  L -->|"la grille se recalcule"| G
  D["Les pages de détail<br/>zones, heures,<br/>suivi du stock"] -.->|"une ligne d'état<br/>et un renvoi"| L
```

**La grille** croise qui saisit, pour quelle clientèle, et sous quelle forme :

|                                    | Particulier en ligne | Particulier par l'équipe | Pro en ligne | Pro par le commercial | Pro au comptoir |
| ---------------------------------- | -------------------- | ------------------------ | ------------ | --------------------- | --------------- |
| **Programmée, retrait**            | ① ② ⑤                | ⑤                        | ① ② ⑤        | ⑤                     | ⑤               |
| **Programmée, livraison**          | ① ② ④                | ④ équipe, déjà réglée    | ① ② ④        | ④                     | ④               |
| **Aujourd'hui, sur stock**         | ⑥, stock, créneau    | fermé                    | ⑥, stock     | toujours, stock       | toujours, ⑧     |
| **Aujourd'hui, à produire**        | ⑥, heure limite      | ⑥ « pros »               | ⑥            | ⑥ « pros »            | ⑥ « pros »      |
| **Panier récurrent, par échéance** | —                    | —                        | ① ② ④ ⑤      | —                     | —               |

Chaque case dit son état, les réglages qui en décident, et — au clic — la
phrase qui dit pourquoi. Un réglage que la page n'a pas pu lire rend « non
lu », jamais « fermé ».

**Les réglages**, numérotés partout de la même façon :

| #   | Réglage                                                                             | Où il se règle               |
| --- | ----------------------------------------------------------------------------------- | ---------------------------- |
| ①   | La boutique ouverte aux pros, aux particuliers                                      | ici                          |
| ①   | Ce que voient les particuliers : tout, ou une opération                             | ici                          |
| ②   | Le premier jour commandable, par clientèle                                          | ici                          |
| ③   | Les exemptions à la fermeture (une société, une adresse)                            | ici                          |
| ④   | La livraison proposée aux pros, aux particuliers, et à l'équipe pour un particulier | ici                          |
| ⑤   | Le retrait d'un point, par clientèle                                                | la page du site (montré ici) |
| ⑥   | Le jour même : particuliers (tout, ou une sélection), pros, pros en ligne aussi     | ici                          |
| ⑦   | Le pro sans crédit sur la vitrine ; la tenue d'un lien                              | ici                          |
| ⑧   | Vendre au comptoir sans le stock reçu, par point                                    | ici                          |

**Voir pour un client** : on choisit une société ou un particulier, et la
grille se recalcule pour lui — ses seules colonnes, sa clientèle, son
exemption s'il en a une. Un encadré dit ce qui ne vaut que pour lui : son
crédit, s'il est un organisme public, un de nos restaurants, la carte de son
site.

# Partie 2 — technique

## 1. La grille : `orderingGridOf`

`packages/contracts/backoffice/src/ordering-grid.values.ts`, sans zod, exportée par le
baril de `@lfd/contracts`. Elle n'a **aucune règle à elle** : chaque case
appelle les prédicats que la passation appelle — `ordersOpenTo`,
`deliveryOpenTo`, `pickupOpenTo`, `sameDayOpenTo` (ce dernier et
`sameDayDoorOf` vivent dans `same-day-doors.values.ts`, que l'API réexporte
par `order-cutoffs/domain/same-day-doors.ts`).

- **Entrées** (`OrderingGridInputs`) : l'ouverture, la livraison, le jour
  même, les points (`OrderingGridPoint` : clientèles du retrait et ⑧), le
  point regardé (`null` : tous), aujourd'hui à Paris, et un `client`
  facultatif (§ 6). Un réglage `null` n'a pas été lu.
- **Sortie** : `OrderingGrid`, 5 lignes (`ORDERING_GRID_ROWS`) × 5 colonnes
  (`ORDERING_GRID_COLUMNS`) de `{ state, reasons }`. L'état est celui de la
  raison la plus fermante (`unread` > `code` > `closed` > `conditional` >
  `open`) ; `none` : la forme n'existe pas pour cette saisie.
- **Les raisons sont codées** (`OrderingGridReason`, avec un `effect` :
  `opens`, `conditions`, `closes`) ; le back-office les met en mots
  (`reglages/commandes/ordering-grid-words.ts`).

**L'assemblage** — quels prédicats valent pour quelle case, et les règles qui
ne sont pas des réglages — est écrit une seconde fois à côté de la passation.
Ce qui le tient : la table de cas
`packages/contracts/backoffice/src/__tests__/ordering-grid.values.spec.ts` (chaque
réglage fermé tour à tour), et l'e2e `apps/lfd-api/test/ordering-grid.e2e-spec.ts`,
qui joue une case contre le serveur (livraison fermée aux pros : la grille
ferme la saisie du commercial, la passation la refuse en 409). Une case que
le serveur refuse alors que la grille la dit ouverte est un bug de la grille.

Les règles que la grille applique, ouvertes dans le code le 2026-11-29 :

- **① ② ne retiennent que le client en ligne** ; la saisie de l'équipe passe
  outre (décidé par Hugo le 2026-11-23, `OrderIntake`).
- **④ et ⑤ retiennent tout le monde**, équipe comprise
  (`cart-adjustments.service.ts`) ; pour un particulier, l'équipe a sa propre
  case ④ (décidé par Hugo le 2026-12-29).
- **⑥ par porte** : `sameDayDoorOf` range toute saisie de l'équipe à la porte
  `counter`, société ou non, donc ⑥ « pros » — y compris la commande du jour
  à produire d'un particulier noté par l'équipe (`OrderDrafting.ensureDayOpen`).
- **⑥ limité à une sélection** (décidé par Hugo le 2026-12-26) : les cases
  d'aujourd'hui des particuliers en ligne restent sous condition et le disent
  ([`jour-meme-sur-stock.md`](../../limites-de-commande/jour-meme-sur-stock.md), § 10).
- **La vitrine de l'équipe ne dépend d'aucun réglage du jour même** : le
  Retrait boutique sur stock du commercial et le Retrait immédiat du comptoir
  restent sous condition (stock reçu, créneau à venir) ; ⑧ n'élargit que le
  Retrait immédiat.
- **Aujourd'hui à produire** reste sous condition de l'heure limite, que la
  grille ne calcule pas : elle dépend de l'heure et du jour visé.
- **Le panier récurrent** se passe comme si le pro commandait en ligne
  (`UnattendedOrderPlacement`, `RECURRING_OCCURRENCE_POLICY`, sans
  dérogation) ; il est ouvert si la livraison OU le retrait sert les pros.

## 2. La page, son droit, son rail

- Route `/reglages/commandes/qui-commande` (`reglages/reglages.routes.ts`),
  sous `anyPermissionGuard` : l'un de `lfc_order_opening:read`,
  `lfc_order_settings:read`, `delivery_availability:read`,
  `lfc_site_settings:read`. `/reglages/commandes` y mène ;
  `/reglages/commandes/ouverture` et `/reglages/commandes/jour-meme` y
  redirigent, chacune sur son onglet.
- **Quatre onglets** (décidé par Hugo le 2026-12-26), ouverts par
  `?onglet=ouverture`, `livraison` ou `equipe` ; sans paramètre, ou sans le
  droit de l'onglet demandé, la grille. « Ouverture » demande
  `lfc_order_opening:read` ; « Livraison et jour même », la lecture de l'un de
  ses blocs. La grille est masquée et non démontée : le client regardé survit
  au changement d'onglet.
- Première entrée de la section « Commandes » du rail
  (`shared/workspace-rail/workspaces.ts`). `WorkspaceView.needsAny` dit
  « l'un de ces droits » à côté de `needs` (tous). Les tuiles du menu mobile
  lisent le même modèle.
- La page (`reglages/commandes/ordering-grid-page/`) lit chaque réglage que
  ses droits ouvrent ; un échec ou un droit absent entre à `null`, et un
  `fold-callout` nomme les réglages non lus, avec « Réessayer ». Chaque bloc
  ne s'affiche qu'à qui a son droit de lecture.
- La grille : `reglages/commandes/ordering-grid-card/` (`fold-data-table`) ;
  le choix du point : un `fold-view-toggle` sur les sites `pickup` non
  archivés.

## 3. Les réglages, à un seul endroit

Un interrupteur vit à **un** endroit : le garder sur sa page et l'ajouter ici
ferait revenir la question que la page éteint, « où je règle ça ? ».

| Bloc sur la page                        | Ce qu'il règle                                                 | Droit d'écriture              | Route                                 |
| --------------------------------------- | -------------------------------------------------------------- | ----------------------------- | ------------------------------------- |
| `order-opening-audiences-card/`         | ① et ② : une carte par clientèle, confirmation avant de fermer | `lfc_order_opening:write`     | `PATCH /admin/order-opening`          |
| `order-opening-exemptions-card/`        | ③ : ajouter dans un panneau, retirer après confirmation        | `lfc_order_opening:write`     | `/admin/order-opening/exemptions`     |
| `b2b/reglages/delivery-audiences-card/` | ④, avec confirmation avant de fermer                           | `delivery_availability:write` | `PATCH /admin/delivery-availability`  |
| `same-day-circuit-card/`                | ⑥ et ⑦                                                         | `lfc_order_settings:write`    | `PATCH /admin/order-cutoff-settings`  |
| `ordering-points-card/`                 | ⑧ par point ; ⑤ en lecture, avec un lien vers le site          | `lfc_order_settings:write`    | `PUT /admin/counter-settings/:siteId` |

Une carte **dit** ses réglages, une ligne chacun (`setting-row/`), et les change
par un dialogue centré ou une confirmation. En tête de l'onglet « Ouverture »,
l'encadré de fermeture (`closure-notice.ts`, décidé par Hugo le 2026-10-26) dit
à qui la boutique est fermée et combien d'exemptions jouent.

Après un geste accepté, le réglage relu remplace celui de la page et la grille
se recalcule ; un refus s'affiche sans rien appliquer.

**⑤ reste sur la page du site** : les clientèles d'un retrait s'enregistrent
avec tous les rôles du site (`PUT /admin/sites/:id/roles`) ; les régler d'ici
obligerait à renvoyer le formulaire entier du site.

Les pages de détail gardent ce qui ne tient pas dans une grille, et une ligne
d'état qui renvoie ici :

- **Livraison** (`delivery-availability-page/`) : le mode de fenêtre, les
  marges, les zones.
- **Comptoir › Suivi du stock** (`counter-settings-page/`) : le suivi du
  stock par point ; ⑧ y est en lecture.

## 4. L'équipe

`reglages/commandes/ordering-team-card/`, en lecture, sous `staff_access:read` :
un tableau rôle × geste, lu sur les permissions que le serveur a résolues
pour chaque rôle (`StaffRolesService.list()`, rôles archivés exclus), et un
lien « Modifier dans Rôles ». Les gestes (`TEAM_GESTURES`) :

| Geste                       | Droit                              |
| --------------------------- | ---------------------------------- |
| Commander pour un client    | `b2b_place_order:write`            |
| Offrir une commande         | `b2b_offer_order:write`            |
| Retrait immédiat            | `handover_counter:write`           |
| Au compte, au comptoir      | `b2b_counter_accounts:write`       |
| Passer outre une limite     | `lfc_product_limit_override:write` |
| Dérogation à l'heure limite | `b2b_order_waivers:write`          |

Ils s'accordent à l'écran des rôles ; aucune migration ne les donne
(`lint:no-role-grants-in-migrations`).

## 5. Les règles du code

`reglages/commandes/ordering-code-rules-card/`, en lecture : ce que le code
décide seul, et que rien ne règle.

- **Le règlement par saisie** : le particulier paie en ligne par carte ; le
  pro selon son compte ; l'équipe au compte, par lien ou offert ; le comptoir
  au compte (`ensureCounterSettlement`) ; le particulier noté par l'équipe à la
  caisse de la boutique (`shop_till`,
  [`commande-particulier-reglee-en-boutique.md`](commande-particulier-reglee-en-boutique.md)).
- **Le particulier noté par l'équipe se livre** à une adresse dictée, si ④ est
  ouvert à l'équipe et que la commande est **déjà réglée** ou offerte
  ([`la-commande-offerte.md`](la-commande-offerte.md)). **À payer au retrait,
  elle se retire** (`ensureShopTillPickup`). Il n'a pas de vitrine.
- **Le reliquat transformé** prend la case de l'équipe, au prix d'origine,
  port offert (`backorderPolicyOf`).
- **Le restaurant maison** commande par tous les chemins, et chaque commande
  naît offerte, `in_house`.
- **L'heure limite du moment**, lue par `OrderCutoffsService.general()` sous
  `lfc_order_settings:read`, avec un renvoi vers sa page : elle dit « jusqu'à
  quand », pas « qui »
  ([`le-verdict-de-l-heure-limite.md`](../../limites-de-commande/le-verdict-de-l-heure-limite.md)).

## 6. Voir pour un client

La grille dit « en principe » ; au téléphone, la question est « pourquoi ce
client ne peut pas ».

**Le serveur.** `GET /admin/ordering-grid/companies/:companyId` et
`GET /admin/ordering-grid/particulars/:userId`
(`orders/http/admin-ordering-grid.controller.ts`, sous `b2b_companies` en
lecture, le droit de la fiche client) exécutent `GetClientOrderingFactsQuery`
et rendent `ClientOrderingFactsView`. Chaque fait vient de la garde qui le
juge à la passation :

| Fait                                      | D'où                                                                                                      |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| la clientèle, l'ouverture, l'exemption, ② | `OrderIntake.standingFor` — pour une société, sans acheteur : seule une exemption de la société la couvre |
| le statut de la société                   | `OrderGuardReader.companyStatusOf` (404 si inconnue)                                                      |
| payeur public, règlement au compte        | `OrderGuardReader.isPublicPayer`, `settlesOnAccount`                                                      |
| la nature maison                          | `InHousePayerReader`                                                                                      |
| la carte du site                          | `SubAccountMenuReader` : la sienne si elle compte, sinon celle du principal, sinon aucune                 |
| un particulier                            | le mur du comptoir (`ensureParticular`) : 404 sans fiche, 409 rattachée ou désactivée                     |

La clientèle d'une société est celle de la passation (`audienceOf`) : pro si
active, suspendue ou en attente ; particulier si close ou ouverte au
comptoir.

**La grille.** `client` entre tel quel dans `orderingGridOf` : seules les
colonnes de sa famille restent, sa clientèle remplace celle des colonnes, son
ouverture remplace ① ② (raison `exemption` quand une exemption l'ouvre), et
un payeur public ferme le panier récurrent (raison `public_payer`, règle du
code). La carte du site dit **quoi** commander, pas sous quelle forme :
aucune case ne la lit.

**La page.** `reglages/commandes/ordering-client-card/`, affichée sous
`b2b_companies:read` : on cherche une société (la recherche du panneau
d'exemption, `AdminCompaniesService` et `matchesCompanySearch`) ou un
particulier (`app-particular-picker`, sans création). L'onglet « Un
particulier » demande aussi les droits de la recherche du comptoir
(`b2b_counter:read` et `b2b_place_order:write`). L'encadré
(`ordering-client-words.ts`) dit la clientèle, l'ouverture pour lui, le
règlement au compte, le payeur public, la nature maison et la carte du site.
Une lecture en cours ne charge que l'encadré ; un échec y dit « non lu » et la
grille reste celle de principe ; un 404 ou un 409 affiche le message du
serveur.

## 7. Ce que la carte révèle — à trancher, pas à corriger en douce

1. **Pour l'équipe, ⑥ « pros » ne garde qu'une forme que l'heure limite ferme
   déjà** : la commande du jour à produire, que l'heure limite refuse dès
   qu'elle est passée. La case le dit. Simplifier ⑥ est une autre décision.
2. **La commande du jour à produire d'un particulier noté par l'équipe suit
   ⑥ « pros »**, parce que toute saisie de l'équipe passe par la porte
   `counter`. Couper « pros » la ferme aussi.
3. **`same_day_allowed` est une colonne morte** (Hugo, 2026-11-02) : la page
   ne la montre pas.

## 8. Ce qui reste à faire

- **L'encadré du client ne lit pas encore** les adresses de livraison
  desservies, le minimum d'achat ni les limites de produit, et le dit à
  l'écran. Chacun demande une lecture publiée par son propriétaire (le carnet
  d'adresses du compte, les zones, le catalogue).
- **Les numéros d'une case ne sont pas des liens** vers leur interrupteur.
- **L'e2e de l'accord grille ↔ passation ne joue qu'une case** ; la table de
  cas tient les autres.
- **`fold-data-table` parle anglais** dans ses textes d'interface : l'app ne
  fournit pas `provideFoldDataTableLabels`, pour aucun de ses tableaux.
