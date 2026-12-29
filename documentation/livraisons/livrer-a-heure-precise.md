# Livrer à heure précise

> ✅ **En production depuis le 2026-12-11.** Demandé par Hugo :
> « certains clients ont besoin d'une livraison à heure précise, exemple 7 h 00
> pile ». Décisions de Hugo le même jour : **zéro marge**, un **troisième
> mode** avec une ou plusieurs heures par jour, posé **par l'équipe
> seulement**.

## 1. En deux mots

Une adresse de livraison se règle de trois façons :

| Mode              | Ce que le client obtient   | Le livreur                           |
| ----------------- | -------------------------- | ------------------------------------ |
| Créneau           | « entre 6 h 00 et 8 h 00 » | arrive dans la plage                 |
| Échéance          | « avant 7 h 00 »           | arrive quand il veut, mais avant 7 h |
| **Heure précise** | « à 7 h 00 précises »      | **ni avant, ni après** : il attend   |

```mermaid
flowchart LR
  A["Fiche client, adresse"] -->|"l'équipe choisit Heure précise<br/>et pose 07:00"| B["consignes de l'adresse<br/>windowMode = exact<br/>deadlines = 07:00"]
  B --> C["Commande<br/>fenêtre 07:00 - 07:00"]
  C --> D["Tournée<br/>attend 07:00, en retard après"]
  C --> E["Papiers, e-mails, écrans<br/>« à 07:00 précises »"]
```

**Pour la poser** : fiche du client, adresse de livraison, « Créneau ou
échéance » → « Heure précise », puis les heures, les mêmes tous les jours ou
jour par jour. Le client voit ses heures dans « Mon compte », avec la phrase
« Ces heures se règlent avec votre commercial » ; le reste de l'adresse lui
reste ouvert.

**Pour un particulier**, il n'y a pas de fiche où la régler : l'équipe choisit
**échéance, créneau ou heure fixe** sur la commande, à la saisie au comptoir comme
en la modifiant (décidé par Hugo le 2026-12-29). Elle n'est pas tenue aux heures de
la zone. Le client, lui, ne peut pas la demander, mais garde celle qui est convenue.

## 2. La technique

**La forme.** Une heure précise est une fenêtre **sans largeur** :
`{ start: "07:00", end: "07:00" }` (`exactWindowOf`, `isExactWindow`,
`packages/contracts/shared/src/delivery-availability.values.ts`). Les heures
d'une adresse se rangent dans la liste des échéances
(`DeliverySpecs.deadlines`) ; le mode dit comment la lire. Aucune migration :
consignes et fenêtre convenue vivent en JSON.

**Deux listes de modes.** `ADDRESS_WINDOW_MODES` (`slot`, `deadline`, `exact`)
pour une adresse ; `WINDOW_MODES` (les deux premiers) pour le réglage global,
qui ne peut pas être une heure précise. `fulfillmentWindowSchema` admet une
fenêtre sans largeur ; un créneau inscrit et les heures d'ouverture d'un point
de retrait la refusent.

**La passation** (`orders/domain/services/delivery-window.ts`) :

- une adresse `exact` n'admet que ses heures, pour le client comme pour
  l'équipe (`orders.fulfillment.exact_time_not_registered`, 409) ;
- une fenêtre sans largeur est refusée partout ailleurs — retrait, créneau,
  échéance, client particulier (`orders.fulfillment.exact_not_offered`, 400) ;
- l'équipe livrant un particulier à une adresse libre choisit son mode
  (`staffChoosesTime`) : ni le mode global, ni la grille de la zone ne la refusent.
  En révision, c'est l'auteur du geste qui compte (`choosesTimeAsStaff`) ;
- dans une zone qui génère ses fenêtres, l'adresse **garde ses heures** ;
- un panier récurrent garde la fenêtre choisie à son ouverture, comme les
  autres.

**L'équipe seulement** est tenu par le serveur, dans le carnet :
`DeliveryAddressBook.addByCustomer` et `editByCustomer` refusent au client de
poser le mode, d'en sortir ou d'en changer les heures
(`account.address.exact_time_reserved`, 409).

**Les tournées** (`delivery/domain/services/route-timing.ts`) : le livreur
attend le début de la fenêtre, et tout ce qui dépasse la fin est un retard. La
marge de sécurité du calcul s'applique **avant** l'heure : on vise d'arriver la
marge en avance, puis on attend. Sans elle, le moindre ralentissement ferait un
retard.

**Le fournil** : la sortie se compte sur le début de la fenêtre
(`dueClockOf`), moins la marge de livraison — donc 7 h 00 moins la marge.

**Les e-mails** : un texte `windowExact` (« à {end} précises ») pour la
confirmation et le départ en livraison, modifiable comme les autres.
