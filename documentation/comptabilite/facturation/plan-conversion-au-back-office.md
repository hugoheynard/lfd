# Plan — la conversion des factures v1, depuis le back-office

> 🗄️ **Retiré.** K1 et K2 bâtis et déployés le 2026-12-04 (`5c5fc4a17`,
> `2aac9d947`), les 16 pièces v1 converties le même jour ; le nettoyage (B8,
> branche `feat/invoicing-b8-v2`) retire routes, cas, faits émis, canal,
> écran, outil et ressource (§ 7). Ce qui reste : la table
> `invoice_v1_conversion_run` (inerte), la valeur d'enum, et les phrases des
> deux faits au journal du staff. État : [`le-bloc-invoicing.md`](le-bloc-invoicing.md), § 5.1 et § 9.1.

> 📐 **Plan v4, 2026-12-04, contredit quatre fois par vitruve, reste 0 bloquant** ; réécrit d'un seul tenant après la troisième passe (§ 9 : ce que chaque passe a changé). Décidé par Hugo le 2026-12-04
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

- **Essai à sec** : relit **toutes** les factures v1 en une fois, refait
  leur PDF, le compare à l'archivé, et garde le rapport (prouvée à
  l'octet, prouvée par le contenu, sans document, non prouvée et
  pourquoi). Ne touche à aucune facture.
- **Ouvrir la conversion** : un interrupteur, fermé par défaut, que Hugo
  ouvre pour deux heures quand le second déploiement est stable. Hors des
  heures d'émission seulement.
- **Convertir** : possible seulement après un essai propre ; refait la
  preuve et convertit tout. Une facture non prouvée arrête tout et dit
  laquelle.
- **Le journal** : la liste des factures converties, avec leur preuve.
- **Logo changé** : la page propose de télécharger le logo ressorti du PDF
  archivé, pour le geste de sortie.

## Partie 2 — technique

### 1. Ce qui existe (ouvert le 2026-12-04, `feat/invoicing`)

- `ConvertV1Invoices` (le fichier de la conversion, retiré par B8) :
  `dryRun()` rend les `V1PieceOutcome` sans rien écrire ; `apply()` prouve
  tout, puis écrit par `V1ConversionWriter` (une `$transaction` par pièce,
  `set_config('lfd.invoice_body_conversion', …, true)`, condition
  `body_version = 1`, journal `invoice_body_conversion`) ; tri
  `issuedOn` puis `number` (retiré par B8).
- L'outil en ligne de commande (`invoicing:convert-v1`, retiré par B8) les monte
  dans un contexte Nest minimal. Un test
  (le test de confinement, remplacé en K1 par le test du chemin unique) garantit
  qu'aucun module servi ne les importe : c'est ce qui ferme aujourd'hui
  l'exception d'`invoice_immutable` à l'API.
- Les routes staff du bloc sont sous `@AdminSurface("b2b_accounting")` ;
  une écriture déclare `@IntentKey()` ou `@Idempotent(raison)`
  (`lint:write-idempotence`). Les clôtures appartiennent au commerce
  (`lafoliecoffee/accounting/domain/ports/recorded-closure.reader.ts`) ;
  `invoicing → lafoliecoffee` est interdit (CLAUDE.md, matrice).

### 2. La frontière qui bouge, et ce qui la tient

**Décidé par Hugo le 2026-12-04 : tout depuis le back-office.** La porte de
la conversion devient atteignable par une route. Ce qui la tient :

1. **Un seul chemin d'écriture.** L'outil en ligne de commande perd
   `--apply` et garde `--dry-run`. `V1ConversionWriter` n'a qu'un appelant,
   le handler de `ApplyV1ConversionCommand` ; le test de confinement est
   remplacé par un test qui vérifie ce seul appelant, que le réglage
   n'apparaît que dans le writer, et qu'aucun `*.module.ts` hors du bloc ne
   monte `conversion/`. Le commentaire « seul l'outil » du `migration.sql`
   `20261203160000` devient inexact ; il ne se modifie pas (checksum), la
   doc d'état le dit.
2. **Le droit** `invoicing_v1_conversion` (§ 3), que seul Hugo s'accorde.
3. **L'interrupteur** : fermé par défaut ; Hugo l'ouvre pour deux heures,
   une fois le second déploiement stable ; il se referme seul.
4. **Le calendrier** : refus pendant une émission et la préparation du lot
   qui la suit (§ 5).
5. **L'essai propre** : aucune conversion sans un essai complet, fait
   **par le serveur**, sans pièce non prouvée, depuis l'ouverture (§ 4).

**Le retour arrière.** Si le second déploiement est retiré après une
conversion, l'image du préalable écrit de nouveau des pièces v1 : la
conversion se rouvre et se relance avant B8, qui refuse s'il en reste une.

### 3. Le droit (tout ce qu'il touche)

Ressource `invoicing_v1_conversion` (l'outil est le bloc,
`staff-access.ts:34-42`). Elle touche, dans `packages/contracts/backoffice/src/staff-access.ts` :
`staffResourceSchema` (l.61), `STAFF_RESOURCE_LABELS` (l.937),
`ROLE_GRANTS.admin` (l.1094, une graine, qu'un test exige complète) ; les
portées (`staff-resource-scopes.ts`) ; l'enum Prisma (`staff.prisma:48`) ;
une migration qui ajoute la valeur, sans aucun droit. Avec B8 elle passe
dans `RETIRED_STAFF_RESOURCES` (l.861).

### 4. L'essai et la conversion

**Une ligne d'état**, table du bloc `invoice_v1_conversion_run` (une seule
ligne) : `opened_until`, `opened_by`, `dry_run_at`, `dry_run_report`
(jsonb : le niveau de chaque pièce, sa première différence),
`dry_run_clean` (aucune pièce non prouvée), `dry_run_pieces` (le nombre de
pièces v1 prouvées).

| Route                                                | Cas                            | Ce qu'elle fait                                                                                             |
| ---------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `GET admin/accounting/v1-conversion`                 | `V1ConversionStateQuery`       | pièces v1 restantes, interrupteur, calendrier, dernier essai (rapport)                                      |
| `POST admin/accounting/v1-conversion/window`         | `OpenV1ConversionCommand`      | ouvre pour deux heures, efface l'essai précédent                                                            |
| `POST admin/accounting/v1-conversion/dry-runs`       | `RunV1ConversionDryRunCommand` | prouve **toutes** les pièces v1 en une requête, hors transaction, puis écrit le rapport sur la ligne d'état |
| `POST admin/accounting/v1-conversion/conversions`    | `ApplyV1ConversionCommand`     | reprouve tout, puis convertit tout (§ ci-dessous)                                                           |
| `GET admin/accounting/v1-conversion/journal`         | `V1ConversionJournalQuery`     | `invoice_body_conversion`, paginé                                                                           |
| `GET admin/accounting/v1-conversion/:invoiceId/logo` | `ArchivedV1LogoQuery`          | le logo ressorti du PDF archivé, ou 409 avec la raison                                                      |

- **L'essai est une commande** (il écrit la ligne d'état ; CLAUDE.md § 4) :
  `@Idempotent` — un rejeu refait la même lecture et réécrit le même
  rapport ; il ne touche à aucune facture. Il est **complet par
  construction** : une requête prouve toutes les pièces v1 du moment, et
  le serveur pose `dry_run_clean` et `dry_run_pieces` lui-même. Au-delà
  de **100** pièces v1, il refuse (`v1_conversion_too_large`) ; le
  corpus de production se lit à l'écran (pièces restantes) avant tout
  clic, et le plafond se mesure au bâti (temps d'une pièce, en local).
- **La conversion** (`@IntentKey`, handler scellé) refuse, dans l'ordre et
  chacun en `BusinessError` 409 qui nomme le cas : interrupteur fermé
  (`v1_conversion_closed`) ; calendrier (`v1_conversion_forbidden_window`,
  avec l'heure de réouverture) ; pas d'essai propre depuis l'ouverture, ou
  un nombre de pièces v1 différent de `dry_run_pieces`
  (`v1_conversion_no_clean_dry_run`). Puis elle **reprouve toutes** les
  pièces hors transaction : une pièce non prouvée efface `dry_run_clean`
  **dans sa propre transaction, validée**, puis lève
  `v1_conversion_unproven` (numéros et première différence) — rien n'est
  converti. Enfin, **une seule `UnitOfWork`** relit interrupteur et
  calendrier, pose le réglage (local à cette transaction), convertit toutes
  les pièces sous `body_version = 1`, publie un fait `invoice.body_converted`
  par pièce (`publishTraced`), et scelle l'intention. Une pièce trouvée
  déjà convertie (course) annule tout (`v1_conversion_raced`).
- **Le corpus** étant borné à 100, une transaction pour tout le corpus
  reste courte ; c'est elle qui tient « une seule pièce non prouvée, et rien
  n'est écrit » (`le-bloc-invoicing.md`, § 5.1), sans lots.
- **Le plafond se mesure en production, pas en local** (la base y est
  distante et facturée à l'opération). L'essai rend sa durée et le nombre
  de pièces ; c'est cette mesure, prise par le premier essai, qui confirme
  ou corrige le plafond. La transaction de conversion reçoit un
  `timeoutMs` explicite de **30 s** (`unit-of-work.ts:41`) : un
  dépassement est intercepté et rendu en refus nommé
  (`v1_conversion_timed_out`, rien n'est converti), jamais en 500.
- **Le corpus réel** se compte avant le bâti, sur l'écran des factures du
  back-office : toutes les pièces émises avant le second déploiement sont
  v1 (premières émissions le 2026-12-01). **S'il dépasse 100**, ou si la
  mesure montre qu'une requête de 100 pièces est trop longue, le recours
  est le même : le plafond est une constante, relevée (ou la conversion
  découpée par société émettrice, chacune tout ou rien après un essai
  propre de toutes) dans un déploiement de plus, **avant** B8 — B8 attend
  de toute façon la conversion.

### 5. Le calendrier, par un canal

Le bloc **déclare** `invoicing/channels/calendar/` :
`IssuanceCalendar.forbiddenUntil(now): Date | null` — « une émission ou la
préparation de son lot est-elle en cours ou imminente, et jusqu'à
quand ? ». Le commerce l'**implémente** à partir des clôtures réglées
(la règle : de 20 h la veille d'une clôture à 13 h 45 le jour de la
clôture, `Europe/Paris`, port de temps métier, `lint:business-day`) ;
`appBootstrap` les relie (la figure de `production/channels/commerce/`).
`lafoliecoffee → invoicing` par le canal, comme le reste. **Si le commerce
ne répond pas, la conversion est refusée** (fermée par défaut).

### 6. L'écran (back-office, `pablo`)

`Comptabilité › Conversion des factures`, visible avec le droit : l'état
(pièces restantes, interrupteur, calendrier) ; « Ouvrir la conversion
(2 h) » avec confirmation ; « Lancer l'essai à sec » et son rapport ;
« Convertir », actif si ouvert, permis et l'essai propre, avec une
confirmation qui dit le nombre de pièces et « irréversible : le corps v1
n'est pas gardé, le PDF archivé l'est » ; le journal ; « Télécharger le
logo d'origine » sur une pièce « logo changé ». Un refus s'affiche avec son
message. Fold-ng d'abord, libellés en français, clés par `GestureIntents`.

### 7. Les données du staff, et le retrait

- `opened_by` et l'auteur des faits entrent au registre
  `documentation/legal/rgpd-registre.json` (`lint:rgpd-staff`).
- Avec B8 : routes, cas, faits, canal, écran et outil disparaissent ; la
  ressource est retirée (§ 3) ; la table reste en base, déclarée au schéma
  et à `prisma-model-ownership`, jusqu'à une suppression que Hugo
  ordonnera ou non.

### 8. Les lots

| Lot | Contenu                                                                                                                                                                                | Preuve                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1  | Ressource ; migration (valeur, table d'état) ; canal du calendrier et son implémentation ; les six routes et cas ; writer réécrit ; outil réduit à `--dry-run` ; test du chemin unique | e2e : sans droit, 403 ; fermé, 409 ; calendrier (horloge fixée), 409 ; commerce injoignable, 409 ; sans essai propre, 409 ; essai sur pièces semées, aucune facture touchée ; conversion, faits écrits ; pièce non prouvée, rien converti et l'essai effacé ; course forcée, une seule conversion ; rejeu d'une clé ; portes du § 2.1, `write-idempotence`, `controller-buses`, `journal-tracked`, `no-role-grants-in-migrations`, `context-boundaries`, `rgpd-staff`, `network-outside-transaction` |
| K2  | L'écran                                                                                                                                                                                | spec du composant, build AOT, `lint:fold-unknown-attributes`                                                                                                                                                                                                                                                                                                                                                                                                                                         |

### 9. Ce que les contradictions ont changé

- **Première passe** : la frontière nommée ; l'interrupteur ; le calendrier ;
  les refus en 409 ; le droit et tout ce qu'il touche ; le retrait.
- **Deuxième** : un seul chemin d'écriture ; tout ou rien sur tout le
  corpus ; les faits dans la transaction qui écrit ; la course.
- **Quatrième** (0 bloquant) : le plafond mesuré en production, le délai de la
  transaction fixé et son dépassement nommé, le recours au-delà de 100.
- **Troisième** : l'essai devient une commande complète par construction
  (plus de lots enchaînés par l'écran) ; l'effacement d'un essai sur refus
  se valide à part ; le calendrier par un canal que le commerce implémente,
  fermé s'il ne répond pas ; le plan réécrit d'un seul tenant.

### 10. Hors de ce plan

- Remettre l'ancien logo en place : l'écran des sociétés le fait déjà, hors
  des heures d'émission.
- L'essai **avant** le premier déploiement : le premier déploiement est
  parti sans lui (Hugo, 2026-12-04). Une pièce non prouvée découverte
  après le second déploiement se traite par un déploiement de plus ; elle
  ne touche pas les pièces v2, rendues par le même code.
