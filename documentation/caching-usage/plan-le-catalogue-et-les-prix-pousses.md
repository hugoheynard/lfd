# Le catalogue et les prix poussés

> ⏸ **Plan, 2026-12-06 — arrêté après contradiction.** Rien n'est bâti.
> `vitruve` y a trouvé deux bloquants (§ 5). **Décidé par Hugo le
> 2026-12-06 : on laisse** — la garantie des articles réservés vaut plus que
> ~4 900 lectures par jour. À rouvrir seulement si la mesure d'un jour ouvré
> le demande. Il touche à ce qu'un devis affiche (les prix). Mesure Sentry
> du 2026-12-06 ; affirmations relues dans le code le même jour. Docs d'état :
> [`le-catalogue-en-memoire.md`](le-catalogue-en-memoire.md),
> [`plan-l-estampille-generique.md`](plan-l-estampille-generique.md).

# Partie 1 — L'explication simple

Le catalogue et les règles de prix sont déjà gardés en mémoire. Mais avant de
s'en servir, chaque requête de la boutique demande à la base « le catalogue a-t-il
changé ? » et « les prix ont-ils changé ? ». Deux lectures par requête, à chaque
devis, chaque rayon, et toutes les minutes pour les écrans de vitrine : environ
**4 900 lectures par jour** (Sentry, 24 h au 2026-12-06), pour une réponse
presque toujours « non ».

**L'idée** : c'est la base qui prévient quand ils changent, comme elle le fait
déjà pour le staff, la société et la cloche. Tant que rien ne change, plus
aucune lecture ; si l'écoute est coupée, on revient à la relecture d'aujourd'hui.

```mermaid
sequenceDiagram
  participant D as Devis ou rayon
  participant A as API
  participant B as Base
  Note over A,B: aujourd'hui, à chaque requête
  D->>A: un devis
  A->>B: le catalogue a-t-il changé ?
  A->>B: les prix ont-ils changé ?
  A-->>D: le prix, tiré de la mémoire
  Note over A,B: demain
  B-->>A: le catalogue a changé (seulement quand c'est vrai)
  D->>A: un devis
  A-->>D: le prix, tiré de la mémoire, sans rien demander
```

# Partie 2 — Technique

## 1. Ce qui existe, relu dans le code

- **Le catalogue** : `CatalogueSnapshotStore` lit `public.context_versions`
  (trois lignes : `catalog`, `operations`, `order_cutoffs`) une fois par
  requête (`readContextVersions`) et range chaque morceau sous le numéro de
  SON contexte. Ces numéros montent par `catalog_version_bump()`,
  `operations_version_bump()`, `order_cutoffs_version_bump()`
  (`20261106120000_les_versions_par_contexte`), en `BEFORE … FOR EACH
STATEMENT` : un `INSERT … ON CONFLICT DO UPDATE` de la ligne du contexte,
  verrouillée jusqu'à la validation.
- **Les prix** : `PricingMaterialsCache` lit une fois par requête le plus
  grand `pricing_events.id` sous `ULID_CEILING` (`freshStamp`), et vide tout
  après sa propre écriture (`invalidate()`, appelé par `PricingActWriter`).
  Une lecture qui échoue retombe sur la dernière estampille connue.
- **L'écoute** : `PgStampFeed` (`LISTEN cache_stamps`) suit les sujets du
  registre (`cache-subjects.ts`), relit `cache_stamps` à la reconnexion et
  compare en `BigInt`. `RequestStamps` sert l'estampille poussée quand
  l'écoute est saine et que la requête n'a pas écrit ; sinon il relit.

## 2. Le verrou : pourquoi c'est sûr ici, et pas pour les journaux

L'essai des journaux globaux (2026-12-06) a montré qu'une estampille sur une
table écrite **avec une autre estampille** peut croiser deux verrous. Ici :

- **Catalogue** : le sujet se pose sur `context_versions` elle-même. Toute
  transaction qui le fait monter tient **déjà** la ligne de son contexte ; le
  déclencheur ajoute la ligne de son sujet, **toujours dans le même ordre**
  (le déclencheur `BEFORE` de `context_versions` passe avant la mise à jour de
  la ligne). Aucune transaction ne prend ces deux verrous dans l'ordre
  inverse. À vérifier par `vitruve` : qu'aucun écrivain ne touche à la fois
  une table sous le sujet `companies` ou `staff` et une table du catalogue
  dans l'autre ordre.
- **Prix** : le sujet se pose sur `pricing_events`, écrite par un acte
  tarifaire à la fois (rare). À vérifier : qu'aucun acte n'écrit aussi une
  table sous une autre estampille.

## 3. Ce qui se bâtit

| Lot | Contenu                                                                                                                                                                                                                                                                                                                            |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Deux sujets au registre, régime poussé : `catalogue-versions` (table `public.context_versions`, colonne `value`) et `pricing` (table `public.pricing_events`). Une migration de deux `attach_cache_stamp`. La porte `cache-stamps` les accorde.                                                                                    |
| P2  | Une lecture publique de l'estampille pour qui n'est pas un `StampedCache` : la brique expose `stampOf(subject)` (même règle que `RequestStamps` : poussée si saine et sans écriture de la requête, relue sinon).                                                                                                                   |
| P3  | `CatalogueSnapshotStore.versions()` : l'estampille `catalogue-versions` d'abord ; si elle n'a pas bougé depuis la dernière lecture de `context_versions` de l'instance, les numéros gardés servent ; sinon une lecture de `context_versions` (une seule pour les trois contextes), rangée sous l'estampille lue **avant**.         |
| P4  | `PricingMaterialsCache.stamp()` : l'estampille `pricing` remplace le plus grand `pricing_events.id`. Elle corrige au passage un défaut : un acte validé après un autre, mais d'identifiant plus petit, ne faisait pas bouger le plus grand identifiant. Le repli « dernière estampille connue » est gardé.                         |
| P5  | E2E : un prix modifié par un acte est servi par le devis suivant (après réception de l'écoute) ; un article modifié est vu par le rayon suivant ; sans changement, ni `context_versions` ni `pricing_events` ne sont lus ; écoute coupée, on relit comme aujourd'hui. Budgets de `catalogue-reads` et `pricing-budget` mis à jour. |

**Gain attendu** : ~4 900 lectures par jour (Sentry), et un aller-retour de
moins à chaque devis et chaque rayon de la boutique. Ce que la base facture
moins, la boutique le gagne en temps de réponse.

## 4. Ce que le plan ne change pas

- La passation et l'écriture d'une modification relisent toujours la base et
  refusent un total changé (`ensureTotalSeen`).
- L'arrêt d'urgence `CATALOGUE_SNAPSHOT_MEMORY=off` fait toujours relire la
  base.
- L'estampille du client (`principal_stamp`) reste relue à chaque requête :
  un compte désactivé est coupé tout de suite.

## 5. Ce que `vitruve` a trouvé (2026-12-06)

**Bloquants**

1. **La confidentialité des articles réservés.** `CatalogueSnapshotStore` lit
   les réservations de l'appelant en base, fraîches, AVANT les numéros
   (`catalogue-snapshot.store.ts`, § 9 de la doc d'état) : le compteur de
   l'instantané est alors au moins aussi récent que la liste. Un numéro poussé
   pas encore reçu casse cette garantie : un article qui vient d'être réservé à
   la société Y reste visible de tous — anonymes compris — pendant le retard
   de l'écoute (quelques millisecondes ; jusqu'à ~10 s si l'écoute est
   dégradée sans le savoir). C'est la règle « chaque audience, son
   information » qui cède, pour une durée bornée.
2. **L'ordre des verrous du § 2 est faux.** Un `INSERT … ON CONFLICT DO
UPDATE` déclenche les déclencheurs d'instruction `BEFORE INSERT` **et**
   `BEFORE UPDATE` : la ligne du sujet est prise AVANT celle du contexte. Pas
   d'interblocage entre contextes, mais une seule ligne chaude pour les trois
   (catalogue, opérations, heure limite), qui sérialise leurs écritures, et
   deux montées et deux notifications par écriture.

**Sérieux** : une écriture du catalogue validée n'est pas relue par la
requête suivante de la même instance avant la notification ; `pricing`
croise `companies` dans le détachement d'un site (même ordre partout, à
établir) ; chaque suivi de mercuriale (`inscribeAll`) ferait recharger les
prix de toutes les instances ; `prisma-promotion.repository.ts` écrit
`pricing_events` hors de `PricingActWriter` ; `stampOf` n'a pas le repli
« dernière estampille connue » ; `forget()` des e2e et l'estampille `null`
après `TRUNCATE` ne sont pas traités.

**Ce qui en découle** : le catalogue ne se pousse pas par une estampille sur
`context_versions`. Les voies possibles, à trancher :

- **(a) Les prix seuls** (~2 600 lectures par jour) : pas de question de
  confidentialité (un prix périmé de quelques millisecondes est refusé à la
  passation par `ensureTotalSeen`), mais les sérieux ci-dessus à régler
  avant ;
- **(b) Le catalogue par un signal sans verrou** (l'option A des journaux) :
  `pg_notify` dans les trois fonctions de montée, sans ligne de plus ; le
  bloquant 1 demande en plus que la lecture des réservations et celle des
  numéros restent dans le même ordre — un numéro poussé n'y suffit pas ;
- **(c) Rien** : ~4 900 lectures par jour, environ un dixième du total
  mesuré, pour garder la garantie d'aujourd'hui.
