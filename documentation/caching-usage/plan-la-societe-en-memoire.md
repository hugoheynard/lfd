# Plan — la société en mémoire

> **État : 📐 plan, écrit le 2026-12-05**, à la demande de Hugo, après la
> première mesure par route dans Sentry (`../ops/sentry.md`). Rien n'est bâti.
> Contredit par `vitruve` avant d'être soumis (§ 9).

> 🟦 **Bâti sur `dev` le 2026-12-05 (lots L1 et L2, pas encore en
> production)** : le sujet `companies` est attaché
> (`20261205110000_la_societe_sous_estampille`), la société en mémoire vit
> dans `lafoliecoffee/shared/company-snapshot/` (`CompanySnapshots`), et les
> trois lectures du lecteur de garde des commandes (statut, conditions
> accordées et blocage du prélèvement, forme juridique) passent par elle.
> La quatrième lecture du devis — la position de la personne dans la
> société (`readCompanyStanding`) — joint les adhésions, que le sujet ne
> surveille pas : elle reste en base. L3 (les autres lecteurs, la dette de
> la porte) : 22 lecteurs migrés le 2026-12-05 (`705e4532e`) ; le suivi des
> autres vit dans [`les-lecteurs-de-la-societe.md`](les-lecteurs-de-la-societe.md).

## En bref

La table `companies` est **la plus lue de toute l'application** : 16,7 % de
toutes les requêtes SQL mesurées le 2026-12-05 au matin, trois fois plus que
`orders`. Presque toujours la même lecture — **une** société, par son
identifiant, pour deux à cinq colonnes — écrite par une soixantaine de
lecteurs différents, chacun pour son compte. Un devis de la saisie de commande
la lit **quatre fois**.

Or une société change rarement, et la base sait dire quand elle a changé :
des déclencheurs le font déjà pour d'autres usages. Le plan est donc :

- **une estampille des sociétés** : une ligne que des déclencheurs font
  monter à toute écriture de `companies`, quelle que soit la colonne ;
- **garder chaque société en mémoire de l'API**, rangée sous l'estampille
  lue au moment où on l'a chargée ;
- **lire ce numéro une fois par requête** (une requête SQL) ; tant qu'il n'a
  pas bougé, toutes les lectures d'une société pendant la requête viennent de
  la mémoire ;
- **faire passer par cette lecture partagée** les lecteurs qui ne veulent
  qu'une société par son identifiant ; les listes, jointures et agrégats ne
  changent pas.

```mermaid
sequenceDiagram
  participant R as Requête
  participant M as Mémoire des sociétés
  participant B as Base
  R->>B: estampille des sociétés (1 fois par requête)
  R->>M: société X sous ce numéro ?
  alt déjà là
    M-->>R: la société, sans lecture
  else absente ou numéro changé
    M->>B: lire la société X
    M-->>R: la société, rangée sous le numéro lu AVANT
  end
```

Un devis passe de quatre lectures de `companies` à **une lecture de l'estampille**,
partagée avec tout ce que la requête lit d'autre d'une société. Une société
modifiée est vue **à la requête suivante**, jamais plus tard : la mémoire ne
tient aucun délai.

## 1. Ce qui a été mesuré (2026-12-05, Sentry, production `d7e7a64`)

Fenêtre de 06 h 58 à ~07 h 40 UTC, trafic réel du staff plus une visite des
47 sections du back-office. Sentry compte chaque requête SQL deux fois (le
span du pilote `pg` et celui de Prisma) : les nombres bruts sont divisés par
deux ici.

| Ce qui lit `companies`                    | Requêtes |
| ----------------------------------------- | -------- |
| `POST /admin/orders/estimate` (22 devis)  | ~198     |
| `GET /admin/companies/:id/customer-sheet` | ~44      |
| `POST /shop/suggestions/cart/mine`        | ~32      |
| `POST /admin/orders`                      | ~20      |
| `POST /shop/quote/mine`                   | ~18      |
| `GET /admin/companies/warnings-count`     | ~16      |
| toutes les autres routes                  | ~137     |
| **Total**                                 | **~465** |

Les cinq formes de lecture les plus fréquentes sont toutes
`WHERE "id" = $1`, pour 2 à 5 colonnes.

⚠️ **Ce que la mesure ne dit pas** : une fenêtre de 40 minutes, un seul
matin, mêlée à mes propres visites. Elle classe, elle ne chiffre pas une
journée. Le § 8 dit quelle mesure confirmera le gain.

## 2. Ce qui existe déjà (ouvert le 2026-12-05)

- **Le journal `public.company_change`**
  (`prisma/migrations/20261112180000_les_journaux_des_comptes_et_des_commandes`) :
  une ligne par **instruction** qui a touché au moins une ligne de
  `companies`, `users`, `memberships`, `addresses`, `delivery_procedures`,
  `delivery_procedure_steps`, `company_contacts`, `company_follows`,
  `company_collection_form`, `support_requests`, `payment_mandates`,
  `company_bank_accounts` — par déclencheur `AFTER … FOR EACH STATEMENT`.
  Aucun code ne l'écrit : un `UPDATE` en SQL brut le fait monter aussi.
- **Son numéro** : `PrismaCompanyChangeVersionReader` (`max(id)` et `count`
  en une requête, via `journalVersion`), servi aujourd'hui à la porte des
  versions par `CompaniesVersionSource` (fenêtre de 30 s).
- **L'estampille du principal** (`public.principal_stamp`,
  `CachedPrincipalResolver`) : le précédent exact du geste proposé — lire un
  numéro tenu par déclencheur à chaque requête, et ne relire le principal que
  s'il a bougé, en rangeant sous le numéro lu **avant**. Elle ne convient pas
  ici : depuis `20261122090000_un_compte_se_supprime`, son déclencheur sur
  `companies` ne regarde que `id`, `status`, `parent_company_id` et
  `archived_at`. Un nom ou une enseigne changés ne la font pas monter.
- **La brique `lafoliecoffee/shared/company-standing/`** (`readCompanyStanding`) :
  la seule lecture partagée de la société aujourd'hui, réservée au rôle d'une
  personne dans une société (porte `lint:company-role-readers`).
- **Les lecteurs** : environ 70 fichiers de `src/` (hors `dev/`, tests et
  client Prisma généré) appellent `prisma.company.find…` / `count` /
  `aggregate` / `groupBy` — 68 ou 70 selon le motif de recherche (le
  2026-12-05) ; le décompte exact, reproductible, est l'objet du lot L0.

## 3. Ce qu'on garde, et ce qu'on ne garde pas

**Gardé** : une **société par identifiant**, avec les colonnes que lisent les
lecteurs `WHERE id = $1` — la liste exacte sort de l'inventaire du lot L0,
pas de mémoire. Une forme unique, assez large pour servir la plupart d'entre
eux : mieux vaut lire dix colonnes une fois que trois colonnes quatre fois.

**Jamais gardé** :

- les **données sensibles** — coordonnées bancaires (déjà chiffrées et dans
  `company_bank_accounts`), données de personnes ; la forme gardée ne porte
  que des champs de la société elle-même ;
- les **listes, recherches, comptes et agrégats** (`findMany`, `count`,
  `groupBy`) : leur réponse dépend de toutes les sociétés, une mémoire par
  identifiant ne les sert pas ;
- les **lectures dans une transaction d'écriture** : un geste qui lit puis
  écrit une société lit la base, sans quoi il raisonnerait sur une valeur que
  sa propre transaction ne voit pas.

## 4. La justesse

0. **L'estampille est celle de la primitive**
   ([`plan-l-estampille-generique.md`](plan-l-estampille-generique.md)) :
   le sujet `companies` dans `cache_stamps`, attaché à `public.companies`
   avec la liste des colonnes de la forme gardée. Pas le numéro du journal
   `company_change`, purgé à 7 jours et qui revient alors à `0`, un numéro
   déjà vu (`vitruve`, 2026-12-05, bloquant). Les règles de justesse
   ci-dessous sont portées par la brique `StampedCache`, pas par ce plan.
1. **Le numéro d'abord, la société ensuite**, rangée sous le numéro lu
   **avant** la lecture. Lu dans l'autre ordre, une société d'avant une
   écriture pourrait se ranger sous le numéro d'après, et y rester. C'est la
   règle de `CachedPrincipalResolver`, pour la même raison.
2. **Un numéro par requête, jamais gardé d'une requête à l'autre.** Une
   société modifiée est vue à la requête suivante. Il n'y a donc **aucune
   fenêtre** : pas de 30 s comme la porte des versions, pas de délai de vie
   comme l'index des auteurs.
   2 bis. **Une requête voit sa propre écriture, rien n'est servi dans une
   transaction, `TRUNCATE` et le harnais sont couverts** : règles 3, 3 bis, 4
   et 5 de la primitive.
3. **Tout ce qui fait monter le journal invalide.** Le numéro est global :
   l'écriture d'une société invalide toutes les autres. C'est voulu — une
   société change rarement, et une invalidation trop large coûte une
   relecture, jamais une valeur fausse.
4. **Plusieurs instances** : chaque instance a sa mémoire, mais lit le même
   numéro en base. Rien ne diverge.
5. **Le mur tenant ne change pas.** La mémoire est rangée par identifiant de
   société ; elle ne décide de rien. Le lecteur qui l'appelle a déjà reçu
   l'identifiant du `Principal` (résolu en base) ou d'une route du staff sous
   garde de droit, exactement comme aujourd'hui.

## 5. Le coût

- **Une requête de plus par requête HTTP qui lit une société** (le numéro),
  au lieu de N lectures de `companies`. ⚠️ Sur une route qui ne lit
  aujourd'hui qu'**une** société, le premier passage coûte **2** au lieu de
  1 (numéro, puis société manquée) : le gain n'existe que si l'entrée survit
  d'une requête à l'autre, c'est-à-dire si aucune société n'a été écrite
  entre-temps. Le § 8 mesure donc aussi le taux de réussite de la mémoire sur
  la journée, pas seulement le devis (le cas favorable). Une requête qui ne lit aucune
  société ne paie rien : le numéro se lit à la première demande, puis se
  garde le temps de la requête (contexte de requête, CLS).
- **La mémoire** : une société pèse moins d'un kilo-octet ; quelques
  centaines de sociétés, quelques centaines de kilo-octets. Une borne de taille
  (LRU) quand même, par principe.
- **La librairie** : `lru-cache` (décidé par Hugo le 2026-12-04 : l'outil
  standard plutôt qu'une mécanique maison), derrière un port de `platform/`.

## 6. La frontière

La société appartient à `lafoliecoffee/account`. La lecture partagée y vit,
déclarée comme une **lecture nommée du propriétaire** (§ 3 de `CLAUDE.md`,
« Le propriétaire parle de ce qui est à lui ») et rangée dans l'`index.ts` du
contexte. Les lecteurs des autres contextes du bloc `lafoliecoffee` la
composent ; aucun bloc extérieur n'y a accès (la matrice ne change pas).

Une porte, sur le modèle de `lint:company-role-readers` : un nouveau lecteur
`prisma.company.findUnique({ where: { id } })` **avec l'identifiant pour
seule condition** hors de la brique échoue, et les lecteurs pas encore migrés
sont une dette comptée qui ne peut que décroître.

⚠️ **Un `where` qui porte une condition ne se migre pas en « lecture par
identifiant, puis test en code »** (`vitruve`, 2026-12-05) : par exemple
`{ id, status: counter_opened }` (`counter-opening-buyer-role.ts`), ou les
lecteurs qui refusent sur `status` / `archivedAt`
(`prisma-promotion-company-status.reader.ts`). L0 les classe à part ; ils
restent en base tant qu'une migration n'a pas prouvé, test à l'appui, que la
sémantique est la même. La porte ne vise pas ces lecteurs, pour ne pas
pousser à aplatir leur `where`.

## 7. Les lots

| Lot | Contenu                                                                                                                                                                                                                                                                                        |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L0  | Inventaire : chaque lecteur `findUnique`/`findFirst` par identifiant, ses colonnes, s'il lit dans une transaction d'écriture. La forme gardée en sort.                                                                                                                                         |
| L1  | Après les lots P1–P3 de la primitive : l'attache du sujet `companies` (migration, colonnes de la forme gardée), le `StampedCache` des sociétés, la lecture nommée, rangée dans la porte du contexte `account`. Tests : une société modifiée vue à la requête suivante et dans la même requête. |
| L2  | Le devis de la saisie et la commande passée : leurs lectures de la société passent par la brique. Mesure Sentry avant et après.                                                                                                                                                                |
| L3  | La porte et sa dette : les autres lecteurs, migrés au fil des chantiers.                                                                                                                                                                                                                       |

## 8. Comment saura-t-on que ça marche

Dans Sentry, sur une journée complète avant et après L2 : la part de
`companies` dans les requêtes SQL, et le nombre de requêtes par devis. Cible :
de 4 lectures de `companies` à 1 lecture de l'estampille par devis.

## 9. Ce qui reste ouvert

- **Les tables voisines** du devis (`payer_in_house`, `company_mercuriales`,
  menus des sites, `volume_commitments`) : `company_change` ne les surveille
  pas. Elles ne peuvent pas entrer dans cette mémoire sans leur propre
  déclencheur ; à décider après L2, sur mesure.
- **Les tables du staff** (`staff_users`, `staff_role_definitions`,
  `staff_permission_overrides` : ~14 % des requêtes mesurées) : le résolveur
  d'accès garde les droits 30 s, chaque onglet appelle la porte des versions
  toutes les 15 s, et une relecture coûte trois requêtes (Prisma 7 charge
  chaque relation à part). Sujet à part.
- **Le taux d'écriture** des sociétés en production n'est pas mesuré : c'est
  lui qui décide du taux de réussite de la mémoire (§ 5).
- **Contradiction** : `vitruve`, 2026-12-05. Deux bloquants (le numéro du
  journal qui revient à 0 après purge ; une requête qui ne voyait pas sa
  propre écriture) et quatre sérieux (lecteurs à condition, `TRUNCATE`, coût
  sous-chiffré, numéro lu dans une transaction) ont été intégrés aux § 4, 5
  et 6 ci-dessus.
