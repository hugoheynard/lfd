# Les événements et leurs fiches de fonction

> ✅ **Doc d'état. En production depuis le 2026-11-25.** Mise en service :
> accorder la ressource `events` à l'écran `/admin/staff-roles`.

# Partie 1 — En simple

La production a un circuit parallèle : pour un **événement** (une journée
d'event), une **fiche de fonction** décrit le déroulé de la journée et ce qu'il
faut produire. Le back-office a :

1. une entrée **Événements** dans le menu principal : la table des événements
   et un bouton « Créer un événement » qui ouvre un popover (nom + date) ;
2. une page **détail** d'un événement où l'on dépose, remplace et retire ses
   fiches de fonction (en PDF) ;
3. ces fiches **imprimées avec le dossier de production du jour** de
   l'événement, à la fin, derrière un intercalaire.

```mermaid
flowchart LR
  E[Événement : nom, date, applications] --> F[Fiches de fonction en PDF]
  F --> D[Dossier de production du jour de la date]
```

Les événements sont transverses : ils vivent **dans leur propre bloc et leur
propre schéma**, et chaque événement **dit quelles applications il concerne**
— aujourd'hui `lafoliecoffee` seule.

Une fiche se dépose en **PDF** (Excel → « Exporter en PDF ») : décidé par
Hugo le 2026-11-24. Un événement dure **un seul jour**, et ses fiches sont
pour **le jour même** (Hugo, 2026-11-24). Si quelqu'un dépose une version plus
récente d'une fiche, c'est elle qui part dans le dossier suivant (Hugo,
2026-11-24).

# Partie 2 — Technique

## 1. Le bloc `events/` et le schéma `events`

Un bloc de premier niveau, sans clé étrangère qui sort
(`apps/lfd-api/src/events/`) :

```
src/events/
├── event/            l'agrégat Event (fiches comprises), ses routes /admin/events
├── function-sheet/   dépôt, remplacement, retrait, téléchargement d'une fiche
├── channels/
│   └── production/   l'implémentation du port que le fournil déclare
└── events.module.ts  EventsBlockModule
```

Le module s'appelle `EventsBlockModule` : `EventsModule` existe déjà dans
`platform/events`. Le style de fichiers est celui du commerce (une commande
et son handler dans deux fichiers, `application/commands/`,
`application/queries/`).

Tables (`apps/lfd-api/prisma/schema/events.prisma`) :

| Table                   | Colonnes                                                                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `events.event`          | `id`, `name`, `event_date` (`date`), `applications` (`text[]`, `CHECK` sur les valeurs connues, non vide), `archived_at`, `created_by`, `created_at`, `updated_at`              |
| `events.function_sheet` | `id`, `event_id` (FK interne au schéma), `file_name`, `storage_key`, `content_type`, `size_bytes`, `position`, `replaces_sheet_id`, `uploaded_by`, `uploaded_at`, `archived_at` |

- **`applications`** : un `text[]` plutôt qu'une table, il n'y a rien à dire
  d'une application ici que son nom. L'écran ne les choisit pas : la création
  pose toutes celles connues, soit `lafoliecoffee`.
- **Pas de DELETE** : un événement et une fiche s'archivent. La fiche
  remplacée reste en base et au stockage.
- Le rang n'est unique que parmi les fiches en vigueur : index unique partiel
  `function_sheet_active_position_key` sur `(event_id, position) WHERE
archived_at IS NULL`, posé en SQL.
- Pas de journal (`@sans-journal`) : l'auteur est gardé sur la ligne
  (`created_by`, `uploaded_by`).

## 2. L'agrégat `Event`

`apps/lfd-api/src/events/event/domain/entities/event.ts` porte l'événement
**et** ses fiches (`function-sheet.ts` à côté n'est pas un agrégat de plus) :

| Geste                     | Ce que l'agrégat refuse                                                        |
| ------------------------- | ------------------------------------------------------------------------------ |
| `Event.declare(…)`        | un nom vide, une date invalide, une liste d'applications vide ou inconnue      |
| `rename`, `reschedule`    | un événement archivé (`EventArchivedError`, 409)                               |
| `archive`                 | rien : rejouable                                                               |
| `depositSheet`            | un événement archivé (le PDF est vérifié avant, par son value object)          |
| `replaceSheet(id, dépôt)` | un événement archivé, une fiche inconnue ou déjà retirée                       |
| `archiveSheet`            | un événement archivé, une fiche inconnue ; une fiche déjà retirée ne bouge pas |

`replaceSheet` archive l'ancienne fiche et donne **son rang** à la nouvelle,
qui porte `replaces_sheet_id`. Un dépôt qui n'est pas un PDF, ou trop lourd, est refusé
par le value object de la fiche, avec le geste de sortie : « Exportez la fiche en PDF depuis Excel »
(`FunctionSheetNotPdfError`, `domain/errors/event-errors.ts`).

## 3. La frontière

- `events` n'importe que `staff` (autorisation) et `platform`. Seule la
  racine l'importe.
- **`production` DÉCLARE** `production/channels/events/` :
  `EventFunctionSheetsReader` (les fiches à joindre au dossier de ce jour :
  nom de l'événement, fiches dans l'ordre, octets lus au stockage) et
  `InForceFunctionSheetsReader` (la même chose sans les octets, pour la
  fenêtre d'impression). `events` les implémente
  (`events/channels/production/`), `appBootstrap/wiring/production/events-feed.module.ts` les
  relie. Le filtre « concerne `lafoliecoffee` » est dans l'implémentation.
  `production → events` reste interdit : le fournil ne sait pas qui lui
  fournit des fiches.
- Les portes connaissent le bloc : `context-boundaries`,
  `prisma-schema-layout`, `prisma-model-ownership`.

## 4. Les droits et les routes

Ressource `StaffResource.events`, **sans droit accordé par migration** : elle
s'accorde à l'écran. Lire = voir la table et le détail ; écrire = créer,
renommer, déplacer, archiver, déposer, remplacer, retirer.

| Route                                                         | Ce qu'elle fait                                                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GET /admin/events`                                           | la table : à venir du plus proche au plus lointain, puis passés du plus récent ; archivés exclus |
| `POST /admin/events`                                          | `{ name, date }` → id (`@IntentKey`)                                                             |
| `GET /admin/events/:id`                                       | le détail et ses fiches                                                                          |
| `PATCH /admin/events/:id`                                     | nom, date                                                                                        |
| `DELETE /admin/events/:id`                                    | archive l'événement (pas d'effacement), rejouable                                                |
| `POST /admin/events/:id/function-sheets`                      | dépôt d'un PDF (multipart, `@IntentKey`), rangé au stockage                                      |
| `POST /admin/events/:id/function-sheets/:sheetId/replacement` | dépôt d'une version plus récente (multipart, `@IntentKey`)                                       |
| `GET /admin/events/:id/function-sheets/:sheetId`              | sert le fichier                                                                                  |
| `DELETE /admin/events/:id/function-sheets/:sheetId`           | archive la fiche                                                                                 |

Contrôleurs : `events/event/http/admin-events.controller.ts`,
`events/function-sheet/http/admin-event-function-sheets.controller.ts`.
Contrat : `packages/contracts/backoffice/src/admin-events.ts`.

## 5. L'impression dans le dossier du jour

- La fenêtre d'impression du dossier a une partie **Fiches de fonction**,
  cochée par défaut quand le jour a un événement.
- Le dossier est un PDF tiré par le serveur ; les fiches y sont **ajoutées à
  la fin**, précédées d'un intercalaire « Événement : <nom> — fiches de
  fonction ». La fusion passe par `platform/pdf/embedded-pdf.ts` (`pdf-lib`,
  consommateur unique). Lecture côté fournil :
  `production/plan/application/services/dossier-function-sheets-reading.service.ts`.
- Les fiches ne sont **pas figées à l'arrêt** : chaque tirage — provisoire,
  dossier, retirage, extrait — lit les fiches en vigueur à cet instant. Un
  dossier déjà archivé garde la version qu'il a imprimée ; une version plus
  récente sort au tirage suivant, et la fenêtre d'impression signale « fiche
  de fonction remplacée depuis l'impression #N ».
- Un `events` muet (panne) laisse partir le dossier **sans les fiches et non
  archivé**, comme un commerce muet pour les BL ; le pied le dit.

## 6. Le back-office

`apps/lfd-backoffice-frontend/src/app/evenements/` — entrée de menu
**Événements** (`/evenements`), à côté de la production :

- `events-page/` : table fold (nom, date, applications, nombre de fiches) ;
  « Créer un événement » ouvre un popover (nom, date) puis mène au détail ;
- `event-page/` : nom et date modifiables, archivage ;
- `function-sheets-card/` : liste des fiches (télécharger, remplacer,
  retirer), zone de dépôt.

## Reste à faire

- Un événement sur **plusieurs jours** (Hugo, 2026-11-24 : « pour l'instant on
  fait simple »). Le passage à une date de début et de fin reste additif :
  `event_date` deviendrait le premier jour.
