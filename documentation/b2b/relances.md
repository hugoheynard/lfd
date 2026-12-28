# Les relances — qui appeler, et ce que l'appel a donné

> État du code au 2026-12-27. Écran : Commercial › Relances
> (`/commercial/relances`), droit `b2b_companies`.

## En simple

Tous les clients et sous-comptes, dans une table. Pour un jour (demain par
défaut), elle dit :

- qui **n'a jamais commandé** ;
- qui **n'a rien commandé pour ce jour** ;
- qui l'équipe a **contacté**, quand, par qui ;
- si une **commande a suivi**, et qui l'a passée : le client, l'équipe, ou son
  panier récurrent.

Un client sans commande, mais dont un panier récurrent ou une commande planifiée
vise ce jour, reste dans la liste **avec sa précision** : « Récurrence prévue »
(rien à faire), « refusée » ou « manquée » avec la raison (à appeler), ou
« Commande planifiée sans mode ni heure ».

« J'ai contacté ce client » note un appel en un clic. « Autre… » ouvre « Noter un contact », pour
un autre mode, un autre jour ou une note. Un client qui commande quitte tout
seul la liste « Sans commande ».

Un contact noté par erreur s'annule par la croix à côté de lui : il ne compte
plus, et le contact d'avant revient. La ligne montre aussi la dernière commande,
son montant HT et son lien (« Retour » ramène à la liste telle qu'on l'a
laissée), et se déplie sur tous les contacts du client avec leur rôle.

La liste compte des **clients**, l'écran Commandes compte des **commandes** : un
client qui en passe deux n'a qu'une ligne ici. La phrase au-dessus de la table
donne les deux nombres.

« Masquer jamais commandé », coché d'office, retire ces clients des listes et de
leurs chiffres, sauf de « Jamais commandé » et de « Contactés aujourd'hui ».
« Première commande » signale un client dont c'est la seule commande, passée par
lui ou par l'équipe.

Un **compte principal** se lit avec ses sous-comptes : s'ils ont commandé pour le
jour, il n'est plus « sans commande » (« Commandé pour demain, par 10
sous-comptes sur 14 »), et une commande d'un sous-compte après l'appel au principal est la
suite de cet appel. Ses sous-comptes disent que leur principal a été contacté.

Une commande **offerte** par l'équipe est du démarchage (décidé par Hugo le
2026-12-27) : un client qui n'a reçu que des offres reste « Jamais commandé »,
avec la date de l'offre. Une commande interne d'un de nos restaurants compte.

```mermaid
flowchart LR
  A[Sans commande pour demain] -->|J'ai contacté ce client| B[Contacté aujourd'hui]
  B -->|le client commande| C[Commandé par le client]
  B -->|l'équipe saisit| D[Commandé par l'équipe]
```

## Technique

- **Aucune table.** Un appel est un `company.contacted` du journal, le même que
  celui de la fiche : il compte aussi au
  [suivi commercial](plan-suivi-commercial.md).
- **Annuler** : `DELETE /admin/companies/:id/noted-contacts/:contactId` écrit
  `company.contact_withdrawn`, qui désigne la note. Rien ne s'efface du journal.
  Tous ses lecteurs (relances, suivi, synthèse du jour, historique de la fiche)
  passent par `withoutWithdrawnContacts` (`account/domain/services/`).
- **Lecture** : `GET /admin/order-reminders?date=AAAA-MM-JJ`, dans
  `apps/lfd-api/src/lafoliecoffee/growth/`. Sept requêtes au plus, quel que soit
  le nombre de clients. Les comptes supprimés et résiliés n'y sont pas.
- **« A commandé »** : une commande ni brouillon, ni annulée, ni offerte, réglée ou
  non. Si la
  commande qui suivait l'appel est annulée, le client redevient « sans commande ».
- **La dernière commande** : la plus récente, avec le « Total HT » de sa page
  (`orderPretaxCents`), le commandé et non le facturé. Une commande interne n'a
  pas de montant. Le lien demande `b2b_orders:read`.
- **Les contacts** : le détenteur en tête, puis le carnet, comme sur la fiche. Un
  sous-compte sans contact propre n'en montre aucun.
- **La commande attendue** : `ExpectedOrders`, publié par
  `recurring/channels/commerce/`. Un panier en pause, arrêté, ou une échéance
  sautée n'annoncent rien. Plusieurs pour un même client : la plus pressante.
  Une échéance se passe 7 jours avant son jour : pour demain, une récurrence en
  règle est donc le plus souvent déjà une commande.
- **La suite d'un contact** (`growth/domain/order-reminders.ts`) : la première
  commande passée après le dernier contact, pour n'importe quel jour servi. Elle
  suit l'appel dans le temps ; rien ne prouve qu'il l'a causée. Un contact noté
  après coup compte depuis le début du jour dit. Les contacts sont relus sur
  14 jours. Un complément constaté après coup n'est pas une suite.
- **Qui l'a passée** : `orderOriginOf`, la règle de la liste des commandes.
- **Rafraîchissement** : l'écran suit les numéros `orders-all` et `companies`
  (toutes les 15 s, onglet visible). Sans le droit `b2b_orders`, `orders-all`
  n'est pas servi : la relecture se fait alors toutes les cinq minutes. L'appel
  noté par un collègue peut attendre ce même délai.

## Ce qui n'y est pas

- Les commandes sans société (particuliers).
