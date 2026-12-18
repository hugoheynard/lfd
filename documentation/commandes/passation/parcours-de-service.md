# Le parcours de service — jour, mode, lieu, heure

> **Doc d'état**, écrite le 2026-10-27 à partir du code. Elle remplace le plan
> « le jour se choisit en premier » (supprimé ; il reste dans l'historique git).
> Demande de Hugo ce jour-là, après trois incohérences vues en production :
> « je ne veux aucune incohérence », « j'ai vraiment besoin que cette partie
> soit fiable ».

Toutes les questions de service de la boutique (« quand ? retrait ou
livraison ? où ? à quelle heure ? ») sont posées par **un seul service**,
`OrderDoors` (`apps/lfc-ecommerce-frontend/src/app/client/shop/order-doors.ts`),
en dialogues. Aucun écran ne les pose lui-même ; chacun appelle une porte
nommée.

## 1. La règle

1. **L'ordre est unique : jour, puis mode, puis maison ou adresse, puis heure.**
2. **Le jour se choisit à UN endroit**, le panneau du jour (`DayPickerDialog` :
   aujourd'hui, les six jours suivants, autre date).
3. **Les dialogues d'heure et d'adresse exigent un jour.**
   `SlotPickerData.day` et `DeliveryAddressData.day` sont des `string`
   obligatoires : il est inexprimable de les ouvrir sans. Ils affichent le jour
   comme un fait, sans onglets ni liste de journées.
4. **« Je change de date »**, dans l'heure ou dans l'adresse, ferme le dialogue
   avec `CHANGE_DAY` ; la porte rouvre le panneau du jour, puis **le même
   dialogue, sur la même maison ou la même adresse**.
5. **Ce qui est connu ne se redemande pas.** Un choix déjà posé garde son jour
   quand on change de maison, d'adresse, d'heure ou de mode.
   **Changer de maison garde aussi l'heure** quand la nouvelle maison a le
   même créneau ouvert ce jour-là : l'heure ne se redemande pas
   (`sameSlotAt`, 2026-10-27). Une seule maison servie : « Changer de
   maison » n'apparaît ni dans la barre ni dans « Modifier ».
6. **Toucher une maison la choisit** ; toucher une heure la prend. Il n'y a pas
   de bouton de confirmation. La croix ferme, et fermer ne pose rien.

Le jour manquant passe toujours par `dayOr(day)` : le jour connu, sinon le
panneau du jour.

### Ce qui a disparu

- Les **onglets de la semaine** du sélecteur d'heure : ouverts sans jour, ils
  faisaient du sélecteur le « vieux panneau qui mêlait jour et heure ».
- La **liste de journées** du dialogue de livraison, qui glissait en silence
  vers une autre journée quand celle du panneau n'avait pas d'heure inscrite à
  l'adresse. Le refus « aucune heure inscrite » le dit désormais, à côté de
  « Je change de date ».
- Le pied **« Choisir mon heure »** du choix de la maison.

## 2. Les portes

```mermaid
flowchart TD
  D[Panneau du jour] --> M{Retrait ou livraison ?}
  M -->|retrait| H[Maison<br/>sautée s'il n'y en a qu'une]
  H --> S[Heure — jour imposé]
  M -->|livraison| A[Adresse et heure — jour imposé]
  S -->|Je change de date| D2[Panneau du jour] --> S
  A -->|Je change de date| D3[Panneau du jour] --> A
```

| Porte                                             | Appelée par                                                                                | Sans service choisi                    | Avec un service choisi                    |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------- | ----------------------------------------- |
| `choose()`                                        | « Choisir », « Régler »                                                                    | jour → mode → …                        | reprend le brouillon                      |
| `resume()`                                        | la barre du panier                                                                         | ce qui manque au brouillon             | —                                         |
| `startPickup()` / `startDelivery()` / `startAt()` | les cartes de l'accueil                                                                    | jour → maison → heure / jour → adresse | —                                         |
| `pickup(id)`                                      | « Changer de maison » (barre de la boutique)                                               | jour → maison → heure                  | maison → heure, **jour gardé**            |
| `time(…)`                                         | « Changer l'heure »                                                                        | jour → heure                           | heure, **jour gardé**                     |
| `delivery(id)`                                    | « Changer d'adresse »                                                                      | jour → adresse                         | adresse, **jour gardé**                   |
| `switchMode()`                                    | « La récupérer en boutique », « Me faire livrer » (panier, barre de la boutique au bureau) | = `choose()`                           | l'autre mode, **jour gardé**              |
| `changeDate()`                                    | l'encart « ce jour n'est plus possible », « Changer le jour » en livraison (barre)         | = `choose()`                           | jour → heure de la même maison ou adresse |
| `modify()`                                        | « Modifier » (barre, panier)                                                               | = `choose()`                           | « Modifier mes choix » → l'étape choisie  |
| `askChoice()` / `askTime()`                       | la modification d'une commande passée                                                      | jour → mode → …                        | — (n'écrit pas le brouillon)              |
| `designate(point)`                                | le lien direct `?retrait=` (§2 bis)                                                        | brouillon « retrait à cette maison »   | le lien l'emporte, **jour gardé**         |

`modify()`, `switchMode()` et `changeDate()` partagent une seule branche,
`apply(change, choice)` : « mode » et « Changer la date » ne peuvent donc pas
diverger entre le panneau « Modifier » et les gestes directs.

## 2 bis. Le lien direct d'un point de retrait (2026-10-30)

Pour le bouton « Commander » d'une fiche Google My Business, une adresse par
site :

```
https://<boutique>/boutique?retrait=<id du point de retrait>
```

- **Un paramètre de requête, pas un fragment** : un `#` n'arrive pas au rendu
  serveur et se perd chez les intermédiaires. Lu sur la route par `PickupLink`
  (`apps/lfc-ecommerce-frontend/src/app/client/shop/pickup-link.ts`, figure de `shelf-address.ts`), sans `window` ;
  rien ne s'applique au rendu serveur.
- **À l'arrivée**, une fois la liste des points servie pour qui regarde : un
  point offert devient le brouillon « retrait à cette maison »
  (`OrderDoors.designate`) — ce que pose la carte d'une maison à l'accueil. Un
  choix complet exige un jour et une heure, que le lien ne dit pas : la barre
  dit la maison, et « Régler » reprend au jour (`resume()`).
- **Le lien l'emporte** sur un autre service retenu : le choix complet est
  effacé, sa journée passe au brouillon, son heure non (elle appartenait à
  l'autre lieu). Déjà retenu à ce point : rien ne bouge. **Le panier n'est pas
  touché** : changer de point ne vide aucune ligne, seul le devis se refait
  (la remise est celle du point).
- **Puis le paramètre quitte l'adresse** (`replaceUrl`) : un rechargement ou un
  partage ultérieur ne réimpose pas le choix.
- **Inconnu, archivé ou fermé à cette clientèle** : absent de la liste servie,
  il est ignoré sans erreur — la boutique s'ouvre normalement, la console de
  dev seule le dit. Une lecture des points en échec laisse le paramètre.
- **Le brouillon d'une maison désignée survit au rechargement** (Hugo,
  2026-10-30) : `OrderContextStore.pinHouse` le persiste en `localStorage`
  (clé `lfc.order.houseDraft`, même prudence que le choix : lecture validée,
  rien au rendu serveur). Relu au chargement, il est revalidé contre les
  points servis : un point devenu non offert est oublié. Il cesse de se
  persister dès qu'un choix complet s'écrit, ou que le brouillon parle d'une
  autre maison, de la livraison, ou de rien. La carte d'une maison à
  l'accueil (`startAt`) pose le même brouillon persistant ; les autres
  parcours interrompus restent en mémoire.
- **Au back-office**, la fiche d'un site de retrait (Réglages › Sites) montre
  le lien en lecture seule avec « Copier le lien », construit sur
  `SHOP_PUBLIC_URL` (variable `LFC_BOUTIQUE_URL` en déployé, la même que
  `CLIENT_BASE_URL` de l'API). Vide : la carte le dit, sans lien.

## 2 ter. La barre qui accompagne le parcours

### En simple

Dès qu'une étape est répondue, la barre du panier se montre en bas et se
complète au fil du parcours (idée de Hugo, 2026-10-27) : « Ma commande ·
Retrait » puis « Le Labo · jeu. 29 oct. », avec l'étape qui manque sur son
bouton (« Choisissez l'heure », « Choisissez l'adresse » en livraison). Son
geste reprend là où l'on s'est arrêté. Dans les dialogues du jour et de
l'heure, la barre **est** le pied du dialogue : plus de « Retour » ni de
« Choisissez un créneau », une croix en haut à droite ferme. Un clic sur un
jour ou une heure avance, sans bouton de validation (Hugo, 2026-10-27) : se
tromper ne coûte rien, le seul geste qui engage reste « Régler ».

### Technique

- **Le brouillon** : `OrderContextStore.draft`, en mémoire, tous champs
  facultatifs (`date` compris : partie d'une porte, la commande connaît son
  mode avant son jour), avec `pickupAddressId` et `address` pour que la reprise
  rouvre l'heure de la maison retenue. `OrderDoors` le pose à chaque étape
  (`track`/`note`), `resume()` reprend ce qui manque, `startAt()` sert la carte
  d'une maison de l'accueil. Il n'est gardé à la fermeture d'un dialogue que
  s'il dit quelque chose et qu'aucun choix complet n'existe.
- **La barre** : `CartBar`
  (`apps/lfc-ecommerce-frontend/src/app/client/cart/cart-bar/cart-bar.ts`) lit
  le brouillon puis le choix ; l'entrée `docked` la monte dans le pied d'un
  dialogue, où l'étape est un état inactif — sans brouillon (modification
  d'une commande passée) elle ne s'y montre pas. Dans le shell, `journey-bar`
  (`client/cart/journey-bar/`, montée en `@defer` par
  `client/shell/client-shell.html`) la porte hors boutique, où « Régler » mène
  à `/boutique` ; la boutique garde la sienne. Au bureau, elle n'est visible
  que tant qu'un brouillon existe.
- La croix est celle de `fold-panel-header` (`closeLabel` pour son nom
  accessible).

## 3. Ce qui le tient

- **Les types** : les deux dialogues d'heure n'ont pas de champ de jour
  optionnel. Un appelant qui l'oublie ne compile pas. C'est ainsi que les
  appelants restants ont été trouvés le 2026-10-27.
- **La matrice des parcours** (`order-doors.spec.ts`, « la matrice des
  parcours ») : pour chaque porte, la **suite exacte** des dialogues ouverts et
  le jour reçu par l'heure ou l'adresse, avec et sans service choisi, avec
  « Je change de date », et l'invariant « aucune heure sans jour ». Éprouvée
  par mutation le 2026-10-27 : retirer le jour gardé de `pickup()` fait
  échouer la ligne « Changer de maison ».
- **Les scènes de l'aperçu** (`preview/app/journeys/`) partent d'un brouillon
  qui porte déjà le jour, comme un parcours réel arrivé à cette étape.

## 4. Limites connues

- **« Jour servi » est une fenêtre, pas une liste** : `GET /fulfillment-days` ne
  rend que la première journée par porte. Un jour de fermeture au-delà n'est
  pas grisé dans le panneau ; l'heure le dit ensuite (« aucun créneau »).
- **« Autre date » est un `fold-date` borné**, pas un calendrier :
  `fold-calendar-month` n'a ni jour désactivable ni jour sélectionné.
- Le libellé « Aujourd'hui »/« Demain » des dialogues se calcule à leur
  ouverture : un dialogue laissé ouvert passé minuit garde le mot de la veille.
