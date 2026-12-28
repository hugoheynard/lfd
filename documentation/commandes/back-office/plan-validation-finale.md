# Les contrôles d'une commande, et le pointage

> ✅ **En production depuis le 2026-12-15** : « À vérifier » et « À pointer »
> (à l'adresse `/commandes/a-pointer` ; `/commandes/a-clore` y redirige).
> Le contrôle du jour J est mis de côté jusqu'à leur mise en service (§ 2.4).

## Partie 1 — l'explication simple

Une commande passe par des contrôles qui se suivent. Chacun a son moment et son
onglet dans Commandes (demandé par Hugo le 2026-12-15) :

```mermaid
flowchart LR
  V["À vérifier<br/>avant de servir : le client<br/>s'est-il trompé ?"] --> J["Le contrôle du jour<br/>ce qu'on envoie est-il bon ?<br/>qualité, quantité"]
  J --> C["À constater<br/>le retrait n'a pas été saisi"]
  C --> R["Rattrapages à valider<br/>une correction attend"]
  R --> F["À pointer<br/>dernier regard, par facture"]
  F --> P["La facture part,<br/>puis le prélèvement"]
```

- **À vérifier** : les commandes qu'un client pro a passées seul, tant qu'elles
  sont **à servir**. Remise, ou d'un jour passé, une commande en sort : il n'y a
  plus d'erreur à éviter.
- **À pointer** : les **factures du prochain cycle de prélèvement**, avec leur
  montant, ce qui reste à pointer et ce qui bloque. On pointe un bon, ou tous
  ceux d'une facture, ou tous ceux du cycle. Le pointage reste un geste humain. Il
  remplace la page Comptabilité › Pointage. Dessous, les bons **pas encore
  constatés** : ils ne sont dans aucune facture, et chaque ligne mène à
  « À constater » (décidé par Hugo le 2026-12-28).

## Partie 2 — la technique

### 2.1 « À vérifier »

La vue `to_review` (`admin-order-list-view.where.ts`) ajoute à la règle du visa
([`le-visa-des-commandes.md`](le-visa-des-commandes.md)) : pas encore remise
(`handed_over_at` nul), et un jour demandé aujourd'hui ou plus tard, au jour de
Paris donné par le `Clock`. Sans jour demandé, la commande reste. Aucun visa
n'est écrit pour celles qui sortent : elles n'ont pas été vérifiées.

### 2.2 « À pointer »

- `/commandes/a-pointer`, sous `b2b_orders:read`, `b2b_accounting_adjustments:read`
  et `b2b_accounting:read` (elle lit les entités émettrices). Pointer demande
  `b2b_accounting_adjustments:write`, émettre une retenue `b2b_accounting:write`.
- Code : `apps/lfd-backoffice-frontend/src/app/commandes/a-clore/`. Le cycle
  ouvert est la première clôture à venir qui a des factures ; les clôtures
  passées dont une facture n'est pas partie se choisissent à côté et s'émettent là,
  même quand plus rien ne la retient.
- Elle lit `GET admin/accounting/adjustments/closures` sur 35 jours en arrière et
  33 en avant, et le calendrier des rythmes pour le jour du prélèvement.
- **Le montant** (`totalTtcCents`) est calculé par `upcomingInvoiceOf`, que la
  procédure de prélèvement partage : celui de l'émission, jamais la somme des
  bons. Il bouge tant que des commandes du cycle restent à remettre.
- ✅ En production depuis le 2026-12-28 : **« Pointer les N bons sans écart »** pointe tous les bons sans
  écart que la table montre, recherche comprise. L'écran envoie un lot par
  facture, l'une après l'autre ; un refus n'arrête pas la suite, et un encadré
  nomme chaque client refusé avec sa raison. Un bon à écart reste à régler.
- ✅ En production depuis le 2026-12-28 : **les bons pas encore constatés** viennent de
  `GET …/adjustments/unconfirmed-deliveries`, la lecture d'« À constater », les
  retards d'abord. Sans les particuliers (leurs commandes ne se pointent pas), ni les
  bons qu'une facture montre déjà avec leur écart. Leur lecture ne retient pas les
  factures ; si elle échoue, la page le dit.
- « Nos restaurants » est un volet de la même page (`?volet=restaurants`).
- La règle d'argent ne change pas : le réglage, ce qui retient une facture, le
  tout ou rien d'un lot, la chute du pointage quand un bon change. Tables,
  faits, routes et droits gardent le mot « pointage ».

### 2.3 Ce que la page Pointage faisait, et où c'est

| Dans Pointage                                   | Maintenant                                           |
| ----------------------------------------------- | ---------------------------------------------------- |
| pointer, dépointer                              | À pointer : « Pointer », « Retirer le pointage »     |
| les gestes de rattrapage sur une ligne          | la fiche de la commande, ouverte par son numéro      |
| le calendrier et la vue par jour                | retirés ; `GET …/days` et `GET …/day` restent servis |
| la note posée en pointant                       | retirée ; les notes écrites se lisent                |
| les commandes offertes d'une clôture            | retirées de la liste ; leur fiche garde les gestes   |
| les réglages « retient la facture », « à deux » | Réglages › Facturation automatique                   |

Les anciennes adresses redirigent, avec le client cherché.

⚠️ **La lecture des clôtures est lente** : 7,2 s mesurées en production sur une
fenêtre de 98 jours ([`plan-pointage-rapide.md`](../../comptabilite/facturation/plan-pointage-rapide.md)).
La fenêtre est ici de 68 jours ; le gain n'est pas mesuré. L'onglet n'affiche
donc pas de compte.

### 2.4 Le contrôle du jour J — mis de côté

Décidé par Hugo le 2026-12-15 : dans Commandes, le commercial laissera **une
trace** (OK, ou une réserve) sur ce qui part le jour même. Il ne retient pas la
commande, et ne libère pas ce que le superviseur retient
([`le-controle-qualite.md`](../../fournil/le-controle-qualite.md)). Livré après
la mise en service d'« À pointer ».
