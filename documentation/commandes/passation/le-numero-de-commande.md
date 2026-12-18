# Le numéro de commande — `ORD-1042`

## Partie 1 — l'explication simple

Chaque commande reçoit à sa passation un numéro court qui se dit et se tape au
comptoir : `ORD-1`, `ORD-42`, `ORD-1042`. Ni année, ni zéros devant. Un seul
compteur pour toute la plateforme, qui ne repart jamais à 1 : `ORD-1042`
désigne une seule commande, pour toujours (décidé par Hugo le 2026-10-23).

Les commandes plus anciennes gardent leur numéro long à deux tirets
(`ORD-MV84O2XA-Y9W3`) : il est imprimé sur des bons et cité dans des e-mails
partis. Les deux formes ne se confondent pas.

Le numéro suit la commande : la modifier ne le change pas. Tout ce qui
affiche une commande — bons, e-mails, Mes commandes, comptoir, back-office,
journal, recherche — montre ce numéro. L'identifiant technique de la commande
reste son `cuid`.

Un trou dans la suite est permis : une passation qui échoue après avoir pris
son rang le consomme. Une commande n'est pas une pièce comptable (la facture a
sa propre suite, sans trou).

## Partie 2 — technique

- **Le format** : `formatOrderNumber(rank)`
  (`apps/lfd-api/src/lafoliecoffee/orders/domain/services/order-number.ts`)
  rend `ORD-<rank>` et refuse un rang qui n'est pas un entier ≥ 1
  (`InvalidOrderNumberRankError`, technique).
- **Le compteur** : table `order_number_counter`, une seule ligne
  (`singleton`, `last_rank`), migration
  `20261023210000_le_numero_de_commande_court`, additive. Le déclencheur
  `order_number_counter_forward` refuse qu'il recule ou se supprime : un rang
  rendu ressortirait sur une seconde commande, et `orders.order_number` est
  unique.
- **La prise du rang** : `PrismaOrderRepository.place`
  (`apps/lfd-api/src/lafoliecoffee/orders/infrastructure/prisma-order.repository.ts`)
  fait `INSERT … ON CONFLICT DO UPDATE … RETURNING` dans la transaction de la
  passation, comme le compteur des factures : la ligne reste verrouillée
  jusqu'au COMMIT, une passation concurrente attend et prend le rang suivant.
  Pas de semis : la première passation crée la ligne au rang 1. C'est le seul
  écrivain de `order_number` : client, boutique, équipe, devis et semis passent
  par lui.
- **Les tests** : `apps/lfd-api/test/order-number.e2e-spec.ts` (rangs
  successifs, passations concurrentes, ancien numéro gardé).

À distinguer : la **référence de commande du client** (son numéro de bon
d'achat) est une autre donnée, décrite dans
[`reference-de-commande-du-client.md`](reference-de-commande-du-client.md).
