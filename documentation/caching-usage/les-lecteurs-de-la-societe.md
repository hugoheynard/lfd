# Les lecteurs de la société — qui passe par la mémoire, qui attend quoi

> **Suivi tenu au fil des chantiers**, ouvert le 2026-12-05. Il dit, pour
> chaque endroit du code qui lit `public.companies`, s'il passe par la société
> en mémoire (`CompanySnapshots`) et, sinon, **ce qui le débloquerait**. Plan
> d'origine : [`plan-la-societe-en-memoire.md`](plan-la-societe-en-memoire.md) ;
> primitive : [`plan-l-estampille-generique.md`](plan-l-estampille-generique.md).
> Relevé par lecture du code le 2026-12-05 (`dev` = `705e4532e`).

## En bref

La société en mémoire garde **douze colonnes de la ligne `companies`** :
identité (nom, enseigne, SIREN, référence) et état (statut, archivage,
société principale, conditions de paiement, forme juridique, point de retrait
préféré). Un lecteur y passe quand il ne veut **que ces colonnes, d'une
société, par son identifiant**.

Les autres ne sont pas en retard : ils lisent **autre chose** — une autre
table jointe, une condition dans la requête, une donnée personnelle, une
liste. Les faire passer par la mémoire servirait des données que rien
n'invalide. Chacun entrera quand ce qu'il lit aura son propre sujet.

| Situation                             | Lecteurs | Ce qui les débloque                                         |
| ------------------------------------- | -------- | ----------------------------------------------------------- |
| ✅ passent par la mémoire             | 25       | —                                                           |
| joignent une autre table              | 13       | que cette table ait son sujet d'estampille                  |
| filtrent dans la requête              | 6        | rien : ils restent en base (§ 3)                            |
| portent une donnée personnelle        | 1        | rien : jamais dans un cache partagé                         |
| fonction partagée qui reçoit `prisma` | 1        | lui passer `CompanySnapshots` (petit chantier)              |
| listes, comptes, agrégats             | ~30      | hors du sujet : une mémoire par identifiant ne les sert pas |

## 1. Ceux qui passent par la mémoire

- **Le régime est poussé** depuis le 2026-12-05 : l'estampille arrive par
  l'écoute, aucune lecture par requête tant qu'aucune société ne change
  (`plan-l-estampille-generique.md`, § 4 bis).
- **La liste des commandes du staff** (`orders/…/prisma-admin-order-list.reader.ts`) :
  les noms de la société et de sa principale, une fois par société de la
  page. Elle lisait `companies` deux fois par appel (Sentry, 2026-12-05).
- **La garde des commandes** (`orders/…/prisma-order-guard.reader.ts`) :
  statut, conditions de paiement et blocage du prélèvement, forme juridique
  (`8be4c974b`).
- **Vingt-deux adaptateurs de onze contextes** (`705e4532e`) : `account`
  (cycle de vie, nom, société principale, acheteur du panier), `accounting`
  (libellé, relevés, dossier de facture, établissements), `alerts`,
  `catalog` (réservations), `client-notes`, `contact`, `feature-access`,
  `growth` (nommeurs), `orders` (demandeur du récapitulatif, retrait
  préféré), `payments` (lien de paiement), `pricing` (nommeur, existence),
  `promotions` (statut, principal).

## 2. Ceux qui joignent une autre table

Regroupés par la table qui les retient : le jour où elle a son sujet
d'estampille, ses lecteurs peuvent composer la société en mémoire et la
lecture de cette table.

| Table jointe                                | Lecteurs                                                                                                                                          | Note                                                                                                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `memberships` (adhésions)                   | `shared/company-standing/…/read-company-standing.ts` (la position d'une personne)                                                                 | **la quatrième lecture du devis** ; c'est aussi une table du principal client : sujet sensible                                                                          |
| `company_follows` (suivi commercial)        | `account/…/prisma-customer-sheet.reader.ts`, `orders/…/prisma-order-payer.reader.ts`, `payments/…/prisma-mandate-debtor.reader.ts`                | la fiche client est la deuxième route qui lit le plus `companies`                                                                                                       |
| la société principale (même table)          | `account/…/prisma-external-order-number-policy.ts`, `account/…/prisma-sub-account-menu.reader.ts`, `shared/…/read-reservation-holders.ts` (l. 60) | **migrable sans nouveau sujet** : deux `of()`, la société puis sa principale — à condition que le reste de la requête (menus, numéro de commande externe) ait son sujet |
| menus des sites, numéro de commande externe | `account/…/prisma-sub-account-menu.reader.ts`, `account/…/prisma-external-order-number-policy.ts`                                                 | tables à elles                                                                                                                                                          |
| `in_house`, `chorus_routing`                | `account/…/prisma-in-house-declaration.reader.ts`, `account/…/prisma-payer-commitment-requirements.ts`                                            | tables à elles                                                                                                                                                          |
| `company_bank_accounts`                     | `account/…/prisma-admin-company.reader.ts` (l. 165)                                                                                               | **jamais** : coordonnées bancaires                                                                                                                                      |
| l'agrégat entier                            | `account/…/prisma-company.repository.ts` (chargements de l'agrégat)                                                                               | **jamais** : un agrégat se charge pour être écrit, souvent dans une transaction                                                                                         |
| autre                                       | `account/…/external-order-number-scope.rows.ts`, `accounting/…/prisma-payer-standing.reader.ts`                                                   | à relire                                                                                                                                                                |

## 3. Ceux qui filtrent dans la requête

Leur `where` porte une règle (« cette société **et** ouverte au comptoir »).
Les réécrire en « lire la société, puis tester » change leur sens — une
ligne absente et une ligne présente qui ne passe pas le test ne se
distinguent plus de la même façon. Ils restent en base, sauf migration
prouvée par un test.

- `account/…/prisma-admin-company.reader.ts` (l. 276)
- `account/…/prisma-counter-customer.reader.ts`
- `orders/…/counter-opening-buyer-role.ts`
- `loyalty/…/prisma-loyalty-holder.directory.ts`
- `account/…/prisma-company.repository.ts` (recherches par SIRET, référence)

## 4. Les autres

- **Donnée personnelle** : `payments/…/prisma-payment-mandate.repository.ts`
  (l. 212) lit l'e-mail de contact de la société. Il reste en base.
- **Fonction partagée** : `shared/company-standing/…/read-reservation-holders.ts`
  (l. 141) ne lit que le statut et l'archivage, mais c'est une fonction qui
  reçoit `prisma` en paramètre, appelée de plusieurs endroits. Lui passer
  `CompanySnapshots` est un petit chantier à part.
- **Listes, comptes, agrégats** (`findMany`, `count`…) : une trentaine
  d'appels. Leur réponse dépend de toutes les sociétés : ils ne sont pas visés
  par une mémoire par identifiant.

## 5. Les secondaires — à noter au fil de l'eau

Ce qu'on remarque en passant et qui ne mérite pas encore un chantier. Une
ligne par trouvaille, datée ; on la raye quand elle est traitée.

- 2026-12-05 — La règle « supprimée ou résiliée » était recopiée par le
  premier jet de la migration des promotions : réglé dans `705e4532e`
  (`isClosedWith`, une seule écriture de la règle).
- 2026-12-05 — `shared/public-settings-cache/` est un cache fait main : il
  figure dans la dette de la porte `cache-stamps`. À examiner quand on
  migrera les caches existants.
- 2026-12-05 — La fiche client (`customer-sheet`) relit la société et son
  suivi : candidat naturel dès que `company_follows` a son sujet.
