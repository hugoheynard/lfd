# Plan — facturer une commande à part

> 🟦 **Lots 0 et 1 bâtis sur `dev` le 2026-12-26**, pas en production. Les lots
> 2 et 3 (espace client) sont à détailler. Contredit par `vitruve` avant d'être
> bâti ; le § 8 dit ce que cela a changé, le § 9 ce que le bâti a tranché.
>
> 🔴 **Deux mises en production** : le lot 0 (`f184027496`) seul, vérifié en
> ligne, puis le lot 1 et sa migration `20261230170000`. Jamais ensemble
> (§ 4.1).

## 1. En simple

Un client au compte reçoit une facture par période. Pour certaines commandes,
il lui faut une facture à elles seules.

- L'équipe ouvre la commande et choisit « Facturer à part ».
- À la clôture du client, la commande fait **sa propre facture** ; les autres
  font la facture habituelle.
- Le rythme, l'échéance et le moyen de paiement ne changent pas.
- Le choix se défait tant que la commande n'est pas facturée.

**Décidé par Hugo le 2026-12-26** : la facture séparée part **à la clôture**,
pas dès la remise.

```mermaid
flowchart LR
  A[Commandes soldées de la période] --> B{Facturer à part ?}
  B -- non --> C[Facture habituelle]
  B -- oui --> D[Une facture pour elle et ses compléments]
  C --> E[Même clôture, même échéance]
  D --> E
  E --> F[Prélèvement : une ligne par mandat, somme des factures]
  E --> G[Virement ou lien : chaque facture se règle seule]
```

## 2. Ce qui existe (ouvert le 2026-12-26)

Racine : `apps/lfd-api/src/lafoliecoffee/`.

- `accounting/domain/services/monthly-invoicing.ts` : `invoiceGroupKey` range
  les bons par payeur, mandat effectif et engagement budgétaire. Une clé, une
  facture ; la clé dit aussi « déjà facturé ».
- `invoice_monthly_outcome` : ces mêmes éléments forment sa clé primaire.
  La migration `20261118160000_l_engagement_budgetaire` l'a déjà élargie ainsi.
- `accounting/application/live-invoice-group.ts` : le groupe est relu sous le
  verrou des lignes `orders`, avant le numéro.
- `orders/domain/entities/order-budget-commitment.ts` : le modèle d'un geste
  de l'équipe sur une commande, refusé une fois engagée ou rangée en devis.
- `accounting/domain/services/collection-assembly.ts` : une ligne de
  prélèvement regroupe les factures d'un payeur sous un mandat.

## 3. Les règles

1. **Qui** : une commande au compte d'une société, vivante, que la comptabilité
   n'a pas engagée. Refusées : la commande payée par carte, et celle dont le
   **payeur** est un de nos restaurants (jamais facturé).
2. **Jusqu'à quand** : jusqu'à l'émission. Le refus nomme le cas réel —
   facturée (son numéro, et l'avoir pour sortie), en prélèvement, réglée
   autrement, passée en perte, ou rangée dans un devis de période.
3. **Payeur public sur devis de période** : marque refusée. S'il passe au devis
   après coup, la marque est neutralisée (§ 4.2).
4. **Une commande marquée et ses compléments = une facture.** Un complément
   suit toujours la facture de son origine : le remplacement « au prix
   d'origine » n'est juste que sur une même facture. Marquer ou démarquer
   déplace l'origine et ses compléments ensemble, ou est refusé si l'un d'eux
   est engagé. Deux commandes marquées ne se regroupent pas.
5. **Le reliquat** transformé en commande reprend la marque de son origine : à
   la même clôture, même facture ; à une clôture suivante, la sienne.
   Décidé par Hugo le 2026-12-26.
6. **Quand** : la clôture qui suit son solde. Si la facture est déjà passée à
   cette clôture, la suivante (§ 4.2).
7. **Site facturé au principal** : la facture va au principal.
8. **Le total** : chaque facture calcule sa TVA. La somme de deux factures peut
   différer d'un centime de la facture unique ; c'est la facture qui fait foi.
9. **Commande à zéro au compte** : marque acceptée, facture à 0 € sans échéance
   ni moyen, comme une facture habituelle nulle.

## 4. Le bâti

### 4.1 Données (additif, deux déploiements)

- `orders.separate_invoice_order_id TEXT NULL` : l'identifiant de la commande
  d'origine. La marquée porte le sien, ses compléments le recopient. `NULL` =
  facture habituelle. Un booléen ne saurait pas dire « avec son origine ».
- `invoice_monthly_outcome.separate_order_id TEXT NOT NULL DEFAULT ''`, ajoutée
  à la clé primaire.

**Pourquoi deux déploiements** : `recordIssued` fait un `upsert` sur la clé
primaire à six colonnes. Une fois la clé élargie, l'ancien code ne peut plus
écrire une issue : chaque payeur serait signalé, sans facture.

1. Le code écrit l'issue sans nommer la clé primaire (mise à jour du refus,
   sinon insertion). Aucun changement visible.
2. Les colonnes, la clé, puis la fonction. Un retour au code du premier
   déploiement émet encore.

**Point de non-retour : la première facture séparée émise.** Après elle, la clé
ne se rétrécit plus, et l'ancien code la lirait comme la facture habituelle du
client. On corrige alors en avançant.

### 4.2 Domaine et émission

- Un agrégat `OrderInvoiceSeparation` (l'origine et ses compléments) :
  `separate()` et `regroup()`, avec les refus du § 3. Toutes les lignes sont
  verrouillées ; le geste est journalisé dans la même transaction.
- `invoiceGroupKey` reçoit `separateOrderId`. Sans marque, la clé reste
  identique au caractère près.
- Sous verrou, un bon dont la marque a changé sort du groupe et repart à
  l'émission suivante, comme un engagement corrigé.
- **Devis de période** : la marque est neutralisée **avant**
  `planMonthlyInvoices` pour un payeur sur devis, et toujours dans
  `period-quote-invoice-planner.ts`. La relecture sous verrou compare la marque
  neutralisée. Sinon le second groupe disparaît en silence : la base n'admet
  qu'un devis vivant par payeur et clôture.
- **Clôture rejouée** : une marquée n'y part que si la facture n'y était pas
  encore passée, ou si elle y a déjà un refus rangé. Sinon elle attend la
  suivante, comme l'annonce `pending-order-cycle.ts`.
- **Refus périmés** : `stillCarried` et `resumedGroup` jugent sur la facture qui
  porte réellement la commande. Le refus d'une marque retirée ou d'une commande
  annulée ne s'affiche plus.
- **Dossier de facturation : pas bâti.** `invoice-dossier-support.ts` simule une
  seule facture pour tout le cycle (§ 9).
- Suivent aussi la clé : issues, tableau de clôture, lignes « factures à venir ».

### 4.3 Écrans du back-office

- Carte « Facturation » sur la commande : la période prévue, le geste, puis le
  numéro de la facture.
- Le même choix à la saisie d'une commande pour un client.
- La clôture montre une ligne par facture séparée, avec sa commande : champ
  additif dans `PointageClosureGroupView` et `MonthlyInvoiceView`.

### 4.4 Espace client

Trop court pour être bâti : à détailler avant le lot 2, dont ce que voit un
site facturé au principal.

- Lot 2 : « Facturée séparément » sur la commande.
- Lot 3 : le client choisit au panier et sur sa commande, si l'équipe l'a
  ouvert sur sa fiche. Mur `company_id` dans la requête du verrou.

## 5. Lots

| Lot | Contenu                                          |
| --- | ------------------------------------------------ |
| 1   | Données, émission, carte et saisie, clôture      |
| 2   | L'affichage dans l'espace client                 |
| 3   | Le choix par le client, ouvert client par client |

## 6. Tests

- Sans marque : mêmes clés, mêmes factures ; suites existantes inchangées.
- Une marquée et deux ordinaires : deux factures, un seul prélèvement de la somme.
- Marque posée ou retirée entre la préparation et l'émission.
- Clôture rejouée : aucune seconde facture.
- Marquée tardive, clôture déjà passée : elle part à la suivante.
- Complément avant ou après la marque : même facture que l'origine ; un
  remplacement « au prix d'origine » garde TVA et TTC au centime.
- Payeur passé au devis de période : un seul devis, « Engagement reçu » aboutit.
- Refus : chaque cas du § 3.
- Refus rangé puis marque retirée : il ne s'affiche plus « reprise ».

## 7. Pas dans ce plan

- La facture dès la remise.
- Une facture séparée pour plusieurs commandes ensemble.
- Une échéance ou un moyen de paiement propre à la facture séparée.

## 8. Ce que la contradiction a changé (2026-12-26)

- **Bloquants** : la marque et les devis de période ; le complément séparé de
  son origine ; le retour arrière du code après l'élargissement de la clé.
- **Sérieux** : la clôture rejouée ; les refus périmés ; le reliquat, qui est une
  nouvelle commande ; le dossier de facturation ; nos restaurants.
- **À ouvrir au bâti** : le SQL exact de l'`upsert` ; l'export comptable, « Mes
  factures », l'archive du récapitulatif et l'impayé ; le droit de l'équipe qui
  ouvre le geste.
- **Limite connue** : sous un mandat ponctuel, une facture séparée bloquée puis
  émise après le dépôt du lot trouve son mandat déjà consommé.

## 9. Ce que le bâti a tranché (2026-12-26)

- **Clôture passée** : lue sur la dernière clôture où la facture est passée,
  comme la prévision (`closureHasPassed`, `pending-order-cycle.ts`). Une émission
  interrompue puis reprise laisse les factures à part restantes à la clôture
  suivante.
- **Reliquat converti** : il suit son origine s'il partage sa facture et qu'il
  est libre. Déjà facturé, en devis ou mis à part pour lui-même, il garde la
  sienne et ne bloque pas le geste.
- **Payeur sur devis** : mettre à part est refusé, rendre à la facture
  habituelle reste permis.
- **L'historique de la commande** dit qui a choisi, et dans quel sens
  (`order.invoice_separation_changed`).

**Reste à faire**

- **Le dossier de facturation** d'un client qui a une commande à part montre une
  seule facture ; sa TVA peut différer d'un centime des vraies. Le corriger
  demande une liste de factures dans le contrat, l'écran et les CSV.
- **Course connue** : une origine marquée pendant la conversion de son reliquat
  peut laisser celui-ci sur la facture habituelle. La fiche du reliquat le
  corrige.
- **Brouillon de saisie** : le choix n'est pas conservé, comme l'engagement et la
  référence du client.
