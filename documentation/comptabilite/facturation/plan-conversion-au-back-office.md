# Plan — la conversion des factures v1, depuis le back-office

> 📐 **Plan v3, 2026-12-04, contredit deux fois par vitruve** — les objections de la seconde passe sont reprises au § 9. Décidé par Hugo le 2026-12-04
> (« ajoute-la au back-office »), pour que l'essai à sec et la conversion se
> lancent depuis son accès staff, sans secret de production sur un poste.
> Se livre avec le second déploiement du bloc
> ([`le-bloc-invoicing.md`](le-bloc-invoicing.md), § 9.1), et disparaît avec
> B8.

## Partie 1 — en très simple

Les factures émises avant le second déploiement sont rangées dans l'ancien
format (v1). Il faut les convertir une fois, en prouvant pour chacune que
son PDF ne change pas. Aujourd'hui, c'est une commande à lancer sur un
poste avec les accès de la production.

Le plan ajoute une page au back-office, **Comptabilité › Conversion des
factures**, réservée à qui en reçoit le droit :

```mermaid
flowchart LR
  E[Essai à sec] -->|rapport, rien n'est écrit| R{toutes prouvées ?}
  R -->|oui| C[Convertir]
  R -->|non| S[voir la facture et sa différence]
  C -->|une par une, avec preuve| J[journal des conversions]
```

- **Essai à sec** : relit chaque facture v1, refait son PDF, le compare à
  l'archivé, et affiche le rapport (prouvée à l'octet, prouvée par le
  contenu, sans document, non prouvée et pourquoi). N'écrit rien.
- **Ouvrir la conversion** : un interrupteur, fermé par défaut, que Hugo
  ouvre pour deux heures quand le second déploiement est stable. Hors des
  heures d'émission seulement.
- **Convertir** : refait la preuve, par lots de 25, et convertit chaque lot
  entier ou pas du tout. Une facture non prouvée arrête tout et dit
  laquelle.
- **Le journal** : la liste des factures converties, avec leur preuve.
- **Logo changé** : la page propose de télécharger le logo ressorti du PDF
  archivé, pour le geste de sortie.

## Partie 2 — technique

### 1. Ce qui existe (ouvert le 2026-12-04, `feat/invoicing`)

- `ConvertV1Invoices` (`src/invoicing/invoice/legacy-v1/conversion/convert-v1.ts:52`) :
  `dryRun()` rend les `V1PieceOutcome` sans rien écrire ; `apply()` prouve
  tout puis convertit tout ou rien (`V1ConversionWriter`, une transaction
  par pièce, journal `invoice_body_conversion`), et rend `V1ConversionRun`
  avec les logos ressortis (`archivedLogoOf`, `archived-logo.ts:39`).
- L'outil en ligne de commande (`prisma/invoicing-convert-v1.ts`) le monte
  dans un contexte Nest minimal ; `--apply` exige la migration
  `20261203160000` (exception d'`invoice_immutable`, journal).
- Les routes staff du bloc sont sous `@AdminSurface("b2b_accounting")`
  (`admin-invoice-issuer.controller.ts:30`, `admin-issued-pieces.controller.ts:39`) ;
  une écriture déclare `@IntentKey()` ou `@Idempotent(raison)`
  (`lint:write-idempotence`).

### 2. La frontière qui bouge, et ce qui la tient

Aujourd'hui, seul l'outil en ligne de commande pose
`lfd.invoice_body_conversion` ; un test le garantit
(`conversion/__tests__/conversion-setting-confined.spec.ts`), et c'est ce
qui fait de l'exception d'`invoice_immutable` une porte fermée à l'API.
**Hugo a décidé le 2026-12-04 de tout faire depuis le back-office** : la
porte devient atteignable par une route. Ce qui la tient désormais, en
couches :

1. **Le droit** : une ressource neuve, `invoicing_v1_conversion` (outil =
   le bloc, CLAUDE.md et `staff-access.ts:34-42`), que seul Hugo
   s'accorde ;
2. **L'interrupteur** : la conversion est **fermée** par défaut. Hugo
   l'ouvre à l'écran pour **deux heures** (« Ouvrir la conversion »), une
   fois le second déploiement stable ; elle se referme seule. C'est l'ordre
   de Hugo du plan du bloc, rendu exécutable ;
3. **Le calendrier** : ouverte ou non, la conversion refuse du dimanche
   20 h au lundi 13 h 45 (heure de Paris) et tout le 31 décembre — les
   fenêtres d'émission et de prélèvement de `le-bloc-invoicing.md` § 9.1 ;
4. **Un seul chemin** : le test de confinement est **remplacé** par un test
   qui exige que le réglage n'apparaisse que dans `V1ConversionWriter`, et
   que ce writer n'ait qu'un appelant, le handler de
   `ApplyV1ConversionBatchCommand`. Le commentaire du `migration.sql`
   `20261203160000` (« seul l'outil ») devient inexact et ne se modifie pas
   (checksum) : la doc d'état le dit.

**Le retour arrière.** Si le second déploiement est retiré après une
conversion, l'image du préalable écrit de nouveau des pièces v1 : la
conversion se rouvre et se relance avant B8, qui refuse s'il en reste une
(déjà dit au § 9.1 du bloc). L'interrupteur ne s'ouvre qu'une fois le
second déploiement stable, ce qui réduit ce cas à un retrait volontaire.

### 3. Le droit (tout ce qu'il touche)

Ajouter une ressource touche, d'après `packages/contracts/src/staff-access.ts`
(relu par la contradiction le 2026-12-04) : `staffResourceSchema` (l.61),
`STAFF_RESOURCE_LABELS` (l.937, exhaustif), `ROLE_GRANTS.admin` (l.1094 :
la graine couvre tout, un test l'exige — c'est une graine, pas une
migration), les portées (`staff-resource-scopes.ts`), l'enum Prisma
(`staff.prisma:48`) et la migration qui ajoute la valeur. Aucune migration
n'écrit de droit ; Hugo se l'accorde à `/admin/staff-roles`. Avec B8, la
ressource passe dans `RETIRED_STAFF_RESOURCES` (l.861) : on ne garde pas
de ressource sans routes.

### 4. Les routes (bloc `invoicing`, un contrôleur neuf sous `invoice/http/`)

Le contrôleur n'injecte que les bus. Tout se fait **par lots de 25 pièces**,
dans l'ordre d'émission : une requête reste courte quel que soit le
corpus, et l'écran enchaîne les lots.

| Route                                                | Cas                             | Ce qu'elle fait                                                                                                   |
| ---------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `GET admin/accounting/v1-conversion`                 | `V1ConversionStateQuery`        | le nombre de pièces v1 restantes, l'interrupteur (ouvert jusqu'à quand), le calendrier (refusé maintenant ?)      |
| `GET admin/accounting/v1-conversion/dry-run?after=`  | `V1ConversionDryRunQuery`       | l'essai sur les 25 pièces v1 suivantes : niveau de preuve, première différence ; rien n'est écrit                 |
| `POST admin/accounting/v1-conversion/window`         | `OpenV1ConversionCommand`       | ouvre l'interrupteur pour deux heures ; `@IntentKey`                                                              |
| `POST admin/accounting/v1-conversion/batches`        | `ApplyV1ConversionBatchCommand` | prouve les 25 pièces v1 suivantes et les convertit toutes, ou aucune ; `@IntentKey`, handler scellé (`runSealed`) |
| `GET admin/accounting/v1-conversion/journal`         | `V1ConversionJournalQuery`      | les lignes d'`invoice_body_conversion`, paginées                                                                  |
| `GET admin/accounting/v1-conversion/:invoiceId/logo` | `ArchivedV1LogoQuery`           | le logo ressorti du PDF archivé de cette pièce, ou 409 avec la raison                                             |

- **Un refus nomme le cas réel** (CLAUDE.md § 0) : interrupteur fermé
  (`v1_conversion_closed`), fenêtre interdite (`v1_conversion_forbidden_window`,
  avec l'heure de réouverture), pièce non prouvée
  (`v1_conversion_unproven`, avec les numéros et la première différence) —
  chacun une `BusinessError` 409. Un lot converti rend `204`. Il n'y a plus
  de « 204 sur refus ».
- **Deux `POST` simultanés** : le perdant trouve ses pièces déjà converties
  (condition `body_version = 1` du writer) ; le lot s'arrête et le dit
  (`v1_conversion_raced`, 409). Le sceau d'intention rend le même résultat
  à un rejeu de la même clé.
- **Tout ou rien par lot**, plus pour tout le corpus : chaque pièce est
  prouvée seule, et une pièce prouvée convertie ne dépend pas des autres.
  Une pièce non prouvée arrête le lot et tous les suivants (l'écran ne
  propose plus « Convertir »), comme l'outil arrête tout.
- **Le journal du staff** : chaque pièce convertie publie
  `invoice.body_converted` (numéro, niveau de preuve, auteur) par
  `publishTraced`, **dans la transaction de sa conversion** :
  `V1ConversionWriter` passe sous l'`UnitOfWork` du bloc au lieu d'ouvrir
  sa propre `$transaction`. Une coupure laisse des pièces converties avec
  leur fait, jamais l'un sans l'autre. Un refus ne publie rien.
  L'ouverture de l'interrupteur publie `invoice.v1_conversion_opened`.
- **L'interrupteur** est une ligne d'une table du bloc,
  `invoice_v1_conversion_window` (`opened_until`, `opened_by`), lue et
  écrite par le seul bloc ; elle disparaît avec B8 (la table reste en base,
  inerte, comme toute table : pas de suppression en production).

### 5. L'écran (back-office, `pablo`)

`Comptabilité › Conversion des factures`, visible avec le droit :

- l'état : pièces v1 restantes, interrupteur, calendrier (« fermé jusqu'à
  lundi 13 h 45 ») ;
- « Lancer l'essai à sec » : les lots s'enchaînent, le tableau se remplit
  (numéro, date, niveau, première différence), total par niveau ;
- « Ouvrir la conversion (2 h) », avec confirmation ;
- « Convertir », actif seulement si l'interrupteur est ouvert, la fenêtre
  permise, et l'essai complet sans pièce non prouvée ; confirmation qui
  dit le nombre de pièces et « irréversible : le corps v1 n'est pas gardé,
  le PDF archivé l'est » ; les lots s'enchaînent, un refus s'affiche avec
  son message et arrête la suite ;
- le journal, et l'essai relancé, qui doit dire zéro pièce restante ;
- « Télécharger le logo d'origine » sur une pièce « logo changé ».

Fold-ng d'abord, libellés en français, clés par `GestureIntents`
(`lint:front-intent-keys`).

### 6. Ce qui disparaît avec B8

Les routes, les cas, les faits, l'écran et l'interrupteur disparaissent
avec le code v1 ; la ressource passe dans `RETIRED_STAFF_RESOURCES`.

### 7. Les lots

| Lot | Contenu                                                                                                                                                                    | Preuve                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1  | Ressource et tout ce qu'elle touche ; migration (valeur d'enum, table de l'interrupteur) ; writer sous `UnitOfWork` ; les six routes, cas et faits ; test du chemin unique | e2e : sans le droit, 403 partout ; fermé, 409 ; fenêtre interdite (horloge fixée), 409 ; essai sur pièces semées, rien d'écrit ; lot converti avec ses faits ; pièce non prouvée, lot refusé et rien converti ; deux POST, l'un convertit, l'autre 409 ; rejeu d'une clé ; portes `write-idempotence`, `controller-buses`, `journal-tracked`, `no-role-grants-in-migrations`, `context-boundaries` |
| K2  | L'écran                                                                                                                                                                    | spec du composant (boutons et confirmations), build AOT, `lint:fold-unknown-attributes`                                                                                                                                                                                                                                                                                                            |

### 8. Ce que la seconde contradiction a tranché (2026-12-04)

Ces décisions **priment** sur les §§ 2 à 7 où elles les contredisent :

1. **Un seul chemin d'écriture.** L'outil en ligne de commande perd
   `--apply` : il ne garde que `--dry-run` (lecture seule, base locale ou
   production retapée). `V1ConversionWriter` n'a qu'un appelant, le handler
   de `ApplyV1ConversionBatchCommand` ; le test du chemin unique le vérifie,
   et vérifie aussi qu'aucun autre `*.module.ts` que celui du bloc ne monte
   le dossier `conversion/` (ce que le test de confinement tenait).
2. **Tout ou rien sur tout le corpus, tenu par le serveur.** La ligne de
   l'interrupteur porte `clean_dry_run_at` : l'instant où un essai **complet**
   (tous les lots, enchaînés par l'écran, le dernier rendant « plus rien »)
   s'est terminé **sans pièce non prouvée**, depuis l'ouverture. Un lot de
   conversion est refusé (`v1_conversion_no_clean_dry_run`) tant que ce
   champ est vide ; une pièce non prouvée trouvée par un lot vide le champ
   et arrête tout. La règle de Hugo (« une seule pièce non prouvée, et rien
   n'est écrit », `le-bloc-invoicing.md` § 5.1) tient donc : la conversion
   ne commence qu'après un essai complet propre. Une pièce qui deviendrait
   non prouvée entre l'essai et sa conversion (un logo changé entre-temps)
   arrête la suite ; ce qui a déjà été converti l'a été avec preuve.
3. **Un lot = une unité de travail.** La preuve (lecture au stockage,
   rendu) se fait **avant**, hors transaction (`network-outside-transaction`).
   Puis une seule `UnitOfWork` relit l'interrupteur et le calendrier,
   pose `set_config('lfd.invoice_body_conversion', …, true)` — actif pour
   toute la transaction du lot, et pour elle seule —, convertit les 25 sous
   la condition `body_version = 1`, publie un fait par pièce et scelle
   l'intention. Une pièce trouvée déjà convertie (course) fait échouer le
   lot entier (`v1_conversion_raced`) : rien n'est écrit, et un nouvel essai
   la verra convertie.
4. **Le calendrier se lit, il ne se recopie pas.** Les jours interdits sont
   calculés par le port de temps métier (`Clock`, `Europe/Paris`,
   `lint:business-day`) à partir **des clôtures réellement réglées** par la
   comptabilité (la lecture qui alimente le tableau de bord des
   clôtures) : de 20 h la veille d'une clôture jusqu'à 13 h 45 le jour
   même. Le bâti nomme le port utilisé ; s'il n'en existe pas de
   publiable, il l'écrit dans la doc du chantier et s'arrête.
5. **Données du staff.** `opened_by` et l'auteur des faits entrent au
   registre `documentation/legal/rgpd-registre.json` (`lint:rgpd-staff`).
6. **Le test de course est déterministe** : il force l'entrelacement (le
   second lot commence après la preuve du premier et avant son écriture) et
   vérifie l'invariant — chaque pièce convertie une fois, avec un fait, et
   l'un des deux lots refusé sans écriture.
7. **Le curseur** de l'essai est le couple `(issuedOn, number)`, dans
   l'ordre de `convert-v1.ts:90`.
8. **Au retrait (B8)**, la table de l'interrupteur reste en base, déclarée
   dans `prisma-model-ownership` et dans le schéma (`schema-drift`) jusqu'à
   une migration de suppression que Hugo ordonnera ou non.

### 9. Hors de ce plan

- Remettre l'ancien logo en place : l'écran des sociétés le fait déjà, hors
  des heures d'émission.
- L'essai à sec **avant** le premier déploiement : le premier déploiement
  est parti sans lui (Hugo, 2026-12-04). Une pièce non prouvée découverte
  après le second déploiement se traite par un déploiement de plus ; elle
  ne touche pas les pièces v2, rendues par le même code.
- L'outil en ligne de commande reste pour l'essai à sec seulement (§ 8.1).
