# Les numéros de journée sans lecture

> 📐 **Plan, 2026-12-05.** Rien n'est bâti : option A retenue par Hugo, mise
> en attente par la mesure (§ 4). Affirmations relues dans le code le 2026-12-05 (`dev` = `38ca1a863`).
> Doc d'état des écrans de journée :
> [`le-cache-du-back-office.md`](le-cache-du-back-office.md).

# Partie 1 — L'explication simple

Les écrans de journée (colisage, Supervision, atelier, comptoir, tournées,
bons de livraison) gardent déjà leur **contenu** dans l'objet partagé des
journées. Pour savoir s'il a changé, chaque appel relit **en base** les
numéros des journaux de la journée — un petit calcul par journal (le plus
grand identifiant et le nombre de lignes du jour). Le tableau du colisage en
lit quatre par appel : fournil, colisage, commerce, livraison.

Le but : ne plus relire ces numéros tant que la journée ne bouge pas, comme
on vient de le faire pour la cloche.

**L'obstacle.** La cloche, la société et le staff montent une estampille par
un `UPDATE` d'une seule ligne de `cache_stamps`. Cette ligne reste
verrouillée jusqu'à la fin de la transaction. Écrits rarement, ces sujets ne
le sentent pas. Les journaux de journée, eux, sont écrits à **chaque** geste
de la journée : la même mécanique ferait attendre toutes les écritures d'un
journal les unes derrière les autres, et deux transactions qui écrivent deux
journaux dans l'ordre inverse se bloqueraient l'une l'autre. Les journaux
sont en ajout seul, sans ligne commune, précisément pour l'éviter.

# Partie 2 — Technique

## 1. Ce qui existe, relu dans le code

| Journal (contrat) | Table(s)                                       | Lecteurs Prisma                                                                                           |
| ----------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `orders`          | `public.day_change`                            | `PrismaOrderDayVersionReader`, `PrismaCommerceDayVersionReader`, `ProductionCommerceDayVersionReader`     |
| `production`      | `production.day_change` + `packing.day_change` | `PrismaProductionDayVersionReader`, `PrismaPackingDayVersionReader` (somme, `ProductionDayVersionSource`) |
| `delivery`        | `delivery.day_change`                          | `PrismaDeliveryDayVersionReader`                                                                          |
| `my-round`        | `delivery.day_change` + `public.day_change`    | `MyRoundDayVersionSource` (somme)                                                                         |

- Chaque lecteur fait un `aggregate` (`_max(id)`, `_count`) filtré par
  journée ; `journalVersion` les plie en un entier.
- `DayVersionRegistry.versionsOf` les lit **en base, avant les données**, pour
  six écrans (`get-packing-board`, `worksheet-contents`, `get-handover-queue`,
  `get-delivery-rounds-day`, `list-order-delivery-notes`,
  `get-in-house-recap`) : une étiquette lue après le contenu couvrirait une
  écriture qu'il n'a pas.
- Les journaux sont remplis par déclencheurs, en ajout seul, et balayés la
  nuit (`*-day-change.pruner.ts`, suppression physique des jours passés).
- `bump_cache_stamp` (`20261205100000_l_estampille_generique`) :
  `INSERT … ON CONFLICT DO UPDATE` sur `(subject, scope = '')`, puis
  `pg_notify`. Un verrou de ligne jusqu'à la validation.

## 2. Pourquoi pas l'estampille générique

- **Attente** : toutes les transactions qui écrivent un même journal
  passeraient l'une après l'autre sur la ligne du sujet.
- **Interblocage** : une transaction qui écrit `production` puis `packing`
  et une autre dans l'ordre inverse se tiennent. `attach_cache_stamp` ne
  l'écarte que pour une seule instruction.

## 3. Les options

| Option                                                                                                                                                                                                                                                                                                | Lectures                                                   | Fraîcheur                                                                       | Coût                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **A. Un signal sans ligne.** Un déclencheur `AFTER INSERT` par instruction sur chaque `day_change` envoie `pg_notify('day_change', '<journal>:<journée>')`, sans rien verrouiller. L'écoute qui existe déjà le reçoit et marque la journée « à relire » ; le numéro gardé est relu au prochain appel. | 0 tant que la journée ne bouge pas ; 1 par journal ensuite | quelques millisecondes ; écoute coupée → relu à chaque appel, comme aujourd'hui | un second canal sur l'écoute et une petite mémoire par (journal, journée) — une mécanique à côté de l'estampille |
| **B. Les numéros de l'objet partagé.** Les écrans prennent les numéros que la porte des versions garde déjà dans l'objet des journées (fenêtre de 15 s), au lieu de les relire en base.                                                                                                               | 0 de plus                                                  | jusqu'à 15 s de retard sur un écran                                             | presque rien ; mais revient sur la règle « numéros lus en base » posée pour ces écrans                           |
| **C. Ne rien faire.** 4 petites lectures d'index par appel du colisage, une par journal sur les autres écrans.                                                                                                                                                                                        | inchangé                                                   | inchangée                                                                       | rien                                                                                                             |

**Recommandation : A.** Elle garde la règle des écrans (l'étiquette n'est
jamais plus neuve que le contenu : un signal en retard fait servir une
étiquette plus vieille, le sens sûr) et la fraîcheur de quelques
millisecondes, sans aucun verrou. `pg_notify` prend à la validation un verrou
de la file des notifications, commun à toutes les transactions qui
notifient : à notre débit, il ne se sent pas, et c'est déjà le cas des
estampilles.

## 4. La mesure du 2026-12-05

Sentry n'a des données que depuis le 2026-12-05 (installé ce jour-là), un
samedi, visites de mesure comprises : **~106 lectures** des journaux de
journée en 24 h (212 spans, comptés en double), dont le tableau du colisage
36, la porte des versions 18, le comptoir 24, la Supervision 21. À comparer
aux ~5 760 lectures par jour du numéro de la cloche, réglées le même jour.

**Décision : A n'est pas bâtie tant qu'une journée de semaine ne la justifie
pas.** Une mécanique à côté de l'estampille pour une centaine de lectures
par jour coûterait plus qu'elle ne rend. À remesurer sur un jour ouvré
(postes ouverts au fournil, au colisage, au comptoir) : si les lectures
dépassent quelques milliers par jour, A se bâtit telle que décrite.

Avant de bâtir A, **mesurer** dans Sentry, sur une journée : les appels des
six écrans (le gain) et les écritures des journaux (le débit du signal).
