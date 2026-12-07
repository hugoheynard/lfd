# Plan — l'émission automatique des factures, un réglage à l'écran

📐 Plan du 2026-12-07, rien de bâti. Demandé par Hugo le 2026-12-06 : « le
réglage factu auto doit aller dans Réglages › Comptabilité, plus de switch
variable ».

## Partie 1 — l'explication simple

### Aujourd'hui

Le passage de 23h55 (la veille d'une clôture) émet les factures tout seul
quand la variable d'environnement `INVOICE_AUTOPILOT` vaut `on`. Elle vaut
`off` en production depuis le 2026-12-01 (décidé par Hugo) : les factures
s'émettent au bouton « Émettre les factures » de la procédure de prélèvement.
Une fois émise, la facture part toute seule par e-mail, PDF joint.

Changer d'avis demande donc de poser une variable et de redéployer l'API :
un geste de développeur pour une décision de comptabilité.

### Demain

```mermaid
flowchart LR
  R["Réglages › Comptabilité<br/>« Émettre les factures tout seul »<br/>Activer / Désactiver"] --> S["le réglage de l'entité<br/>(en base, journalisé)"]
  C["le passage de 23h55"] --> S
  S -->|activé| E["émet les factures de la clôture"]
  S -->|désactivé| B["rien : le bouton du staff"]
```

- Une section **Réglages › Comptabilité**, et une vue **« Facturation
  automatique »** : pour chaque entité émettrice, un interrupteur « Émettre
  les factures tout seul », éteint par défaut, avec la phrase qui dit ce
  qu'il fait.
- Le passage de 23h55 lit ce réglage, entité par entité. La variable
  `INVOICE_AUTOPILOT` disparaît.
- **Allumer ne rattrape pas le passé** : seules les clôtures dont l'émission
  tombe après l'allumage partent toutes seules. Les factures d'avant restent
  au bouton, comme aujourd'hui.
- Chaque bascule est un fait du journal (qui, quand, activé ou désactivé),
  comme celle du prélèvement automatique.
- **Rien ne change le jour du déploiement** : le réglage naît éteint pour
  toutes les entités, ce qui est exactement l'état de la production.

## Partie 2 — la technique

### 2.1 L'état vérifié le 2026-12-07

- **Le port** `InvoiceAutopilotSwitch` (`accounting/domain/ports/invoice-autopilot-switch.ts`) :
  `enabled(): boolean`, global. Son seul adaptateur, `ConfigInvoiceAutopilotSwitch`,
  lit `AppConfig.invoiceAutopilotEnabled()`, qui lit `INVOICE_AUTOPILOT`
  (`platform/config/env-readers.ts`). Branché dans `accounting.module.ts`.
- **Le seul lecteur** : `RunInvoiceAutopilotHandler.execute()` — s'il est coupé,
  il ne rend rien ; sinon il boucle sur `issuers.activeIssuers()` et tente les
  clôtures de chaque entité (`periodsOf`, `tryClosure`).
- **La variable** est transmise au conteneur (`container/worker.ts`, liste des
  clés, tenue par `container/__tests__/runtime-keys.spec.ts`) ; les e2e
  l'allument (`test/setup-env.ts:236`). Aucune variable ni aucun secret ne la
  pose en production (vérifié le 2026-12-06 : `wrangler secret list`, variables
  GitHub).
- **Le modèle**, le prélèvement automatique — copié pour la forme, pas pour
  la table (§ 2.2) :
  - le réglage `auto_collection_enabled` dans `entity_collection_settings`
    (`prisma/schema/public/accounting.prisma`), une ligne par entité ;
  - l'agrégat `EntityCollectionSettings.setAutoCollection(enabled)` rend vrai
    si l'état change ;
  - la commande `SetAutoCollectionCommand` (`set-auto-collection.handler.ts`) :
    charger, muter, sauver et publier `AutoCollectionChangedEvent` dans une
    unité de travail ; faits `legal_entity.auto_collection_enabled|disabled` ;
  - la route `PUT admin/accounting/legal-entities/:id/auto-collection`
    (`admin-legal-entity-banking.controller.ts`) ;
  - le lecteur `PrismaAutoCollectionEntitiesReader.enabled()` : les entités
    vivantes au réglage activé, pour le passage du lot ;
  - l'écran : la carte des réglages de prélèvement sur la fiche de l'entité
    (`collection-settings-card`), bouton Activer / Désactiver.
- **Les Réglages** n'ont pas de section Comptabilité (sections : Commandes,
  Production, Livraison, Colisage, Comptoir, Commercial, Sites, Légal…).
  `/reglages/facturation` est déjà pris par une redirection vers la
  documentation (`reglages.routes.ts:74`).

### 2.2 Lot A1 — le réglage, dans sa table à lui

**Décidé à la relecture (`vitruve`, 2026-12-07) : une table à elle, pas une
colonne de `entity_collection_settings`.** Trois raisons, chacune suffisante :

- **Le verrou.** `PrismaEntityCollectionSettingsRepository.save` conditionne
  sur la `version` des réglages de prélèvement : basculer la facturation la
  ferait monter, et une carte de prélèvement ouverte en même temps
  échouerait en `LegalEntityChangedConcurrentlyError` sans raison visible.
- **Le refus.** Sur une ligne absente, `loadCollectionSettingsOrFail` lève
  une erreur qui parle de prélèvement, au staff qui bascule la facturation.
- **La frontière.** Les réglages du prélèvement sont ceux d'un métier
  (`plan-legal-entities.md`, § 2.3) ; la facturation en est un autre, qui ne
  doit pas suivre le prélèvement s'il change de bloc. Déplacer une colonne
  après le premier déploiement coûterait trois déploiements ; la séparer
  maintenant ne coûte rien.

- **Migration** `…_l_emission_automatique_au_reglage` : une table
  `public.entity_invoicing_settings` (`legal_entity_id` clé primaire, sans clé
  étrangère, comme `entity_collection_settings` et pour la même raison ;
  `auto_invoicing_since timestamptz NULL` ; `version int NOT NULL DEFAULT 0` ;
  `updated_at`). **Aucune ligne n'est écrite** : une entité sans ligne est une
  entité éteinte. Additive pure ; retour arrière : `DROP TABLE`, qui ne perd
  que les bascules faites depuis.
- **L'agrégat** `EntityInvoicingSettings` (contexte `accounting`) :
  - `autoInvoicingSince: Date | null` — `null` : éteint ; une date :
    allumé depuis cet instant ;
  - `enableAutoInvoicing(now): boolean` pose l'instant s'il était éteint, ne
    change rien s'il était déjà allumé (l'instant d'allumage ne recule ni
    n'avance) ;
  - `disableAutoInvoicing(): boolean` efface l'instant ;
  - `static absent(legalEntityId)` : l'état d'une entité sans ligne
    (éteinte), que le dépôt rend au lieu de `null` — une bascule sur une
    entité qui n'a jamais été allumée n'est pas une erreur.
- **Le dépôt** `EntityInvoicingSettingsRepository` (`load` / `save`, insertion
  à la première bascule, verrou sur sa propre `version`) et son adaptateur
  Prisma avec ses deux mappers.

### 2.3 Lot A2 — la commande, le fait, la route

- `SetAutoInvoicingCommand(legalEntityId, enabled, staffUserId)` : vérifier
  que l'entité existe et est vivante (`identityOrFail`, comme le
  prélèvement), charger, muter, et seulement si l'état change : sauver et
  publier `AutoInvoicingChangedEvent` dans une unité de travail.
- Faits `legal_entity.auto_invoicing_enabled` (avec l'instant d'allumage) et
  `legal_entity.auto_invoicing_disabled` (`ACCOUNTING_FACTS`), journalisés,
  avec leurs libellés au journal du back-office.
- `PUT admin/accounting/legal-entities/:id/auto-invoicing`, corps
  `{ enabled: boolean }`, par intention (`Idempotency-Key`). Le droit est
  `b2b_accounting:write`, **hérité** de `@AdminSurface("b2b_accounting")` du
  contrôleur des réglages de l'entité, comme le prélèvement automatique :
  décidé ainsi parce que c'est le droit du bouton « Émettre les factures »,
  et que l'automatisme ne fait rien de plus que le presser.
- Une lecture nommée pour l'écran : `GET admin/accounting/auto-invoicing`
  (`ListAutoInvoicingQuery`) — les entités vivantes, leur état et leur
  instant d'allumage.

### 2.4 Lot A3 — le passage lit le réglage, et ne rattrape pas l'avant

- `InvoiceAutopilotSwitch` est remplacé par
  `AutoInvoicingEntitiesReader.enabled(): Promise<ReadonlyMap<string, Date>>`
  — les entités vivantes allumées, avec leur instant d'allumage.
- `RunInvoiceAutopilotHandler.execute()` ne tente que les émetteurs actifs de
  cette carte ; carte vide : `{ runs: [] }`, comme aujourd'hui.
- 🔴 **Pas de rattrapage de l'avant-allumage** (objection bloquante de
  `vitruve`). Coupé, le passage ne range aucune tentative : à l'allumage,
  `closuresToAttempt(now, latest(last, floor))` rendrait toutes les clôtures
  depuis la dernière tentative d'avant le 2026-12-01, ou depuis le plancher,
  jusqu'à `MAX_CLOSURES_PER_PASS` (12) — des factures définitives,
  envoyées aussitôt, pour des bons que le staff a pu laisser de côté. La
  borne devient donc
  `latest(last, floor, calendar.closureToInvoice(autoInvoicingSince))` : la
  dernière clôture dont l'émission (23h55 la veille) était déjà passée à
  l'allumage. Ne sont tentées que les clôtures dont l'émission tombe
  **après** l'allumage. Allumé à 23h50 la veille d'une clôture, la clôture
  du lendemain part à 23h55 ; allumé à 23h56, elle reste au bouton.
- Ce qui reste d'avant l'allumage se fait au bouton, comme aujourd'hui ; le
  bouton n'est pas borné.
- Le réglage est relu à chaque passage, jamais mis en mémoire : le cron de
  23h55 (`MONTHLY_INVOICE_CRON`, `55 21,22 * * *`, `container/worker.ts:960`)
  et le passage horaire du lot, qui appelle aussi l'émission
  (`collection-autopilot.controller.ts:51`). Éteindre à 23h50 empêche
  l'émission de 23h55.
- **La variable disparaît en un seul déploiement** : elle n'est posée nulle
  part en production, et son absence vaut déjà « coupé ». Retirés :
  `AppConfig.invoiceAutopilotEnabled()`, son lecteur d'`env-readers.ts`, la
  clé de `container/worker.ts:204` et de `runtime-keys.spec.ts`,
  `ConfigInvoiceAutopilotSwitch`, le port `InvoiceAutopilotSwitch`, la ligne
  de `test/setup-env.ts:236`. Le JSDoc de `RunInvoiceAutopilotHandler` (« Gardé
  par l'interrupteur… ») se réécrit au présent.
- **Les tests.**
  - `run-invoice-autopilot.handler.spec.ts` **se réécrit** : il doublait
    l'interrupteur, il double désormais le lecteur des entités allumées. Cas
    nouveaux : entité éteinte, aucune tentative ; allumée, seules les clôtures
    postérieures à l'allumage ; allumée la veille avant 23h55, la clôture du
    lendemain part.
  - `test/monthly-invoices.e2e-spec.ts` est la seule suite qui passe par
    l'automatisme (vérifié par `vitruve` le 2026-12-07). Elle allume l'entité de
    sa scène par la vraie route, avec un allumage antérieur aux clôtures
    qu'elle attend. Au bâti, relire les scènes partagées
    (`collection-autopilot-scene.ts`) : une suite qui appelle
    `/collection/autopilot` déclenche aussi l'émission, et l'extinction par
    défaut peut changer ce qu'elle voit.
  - Une e2e nouvelle : une entité éteinte ne reçoit aucune facture au passage
    de 23h55 ; allumée, elle reçoit la clôture suivante, pas les anciennes.

### 2.5 Lot A4 — Réglages › Comptabilité

- Une section **« Comptabilité »** dans `EXPLOITATION_VIEWS`, en dernier avant
  « Légal » (à confirmer par Hugo : l'ordre des sections est sa décision du
  2026-10-13), avec une vue **« Facturation automatique »** :
  `/reglages/comptabilite/facturation-automatique`, sous `b2b_accounting:read`.
  Le rail et le lanceur mobile la montrent tous les deux (`WORKSPACES`).
- La page : une `fold-card` par entité émettrice vivante, le nom de
  l'entité, la phrase (« À 23h55 la veille de chaque clôture, les factures de
  la période s'émettent toutes seules, puis partent par e-mail. Éteint : elles
  s'émettent au bouton de la procédure de prélèvement. »), l'état, et
  « Activer » / « Désactiver » sous `b2b_accounting:write` (masqué sans).
  Activer demande une confirmation, qui dit ce qui partira : « Les factures
  des clôtures à venir s'émettront et partiront par e-mail, à partir de la
  prochaine (le … à 23h55). Les clôtures déjà passées restent à émettre au
  bouton. » La date de la prochaine émission vient de la lecture de l'écran.
- La table des droits des écrans (`app.routes.spec.ts`) inscrit la route ;
  la porte `route-access-table` la tient.
- **Question à Hugo** : « Préparer le lot tout seul » (le prélèvement)
  rejoint-il la même vue ? Les deux automatismes de la comptabilité seraient
  alors côte à côte ; la carte de la fiche de l'entité garderait le
  calendrier et le délai. Le plan ne le fait pas sans réponse.

### 2.6 La documentation

- `facture-emise.md` : le bandeau « L'émission automatique est coupée » dit
  le réglage, où il est, qui le bascule ; la section « Le moment » cite le
  réglage au lieu de `INVOICE_AUTOPILOT`.
- `wrangler.jsonc` (commentaire du cron 8) : le réglage, plus la variable.
- `le-bloc-invoicing.md` et le runbook, s'ils citent la variable (à relire au
  bâti).

### 2.7 Ordre et preuves

| Lot | Preuve                                                                                                                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | tests du domaine de `EntityInvoicingSettings` (allumer, rallumer sans bouger l'instant, éteindre, entité absente) ; `schema-drift`    |
| A2  | test du handler (unité de travail, fait seulement si l'état change, entité inconnue) ; e2e de la route, 403 sans le droit             |
| A3  | spec du handler du passage réécrite (éteinte, allumée, borne d'allumage) ; e2e éteinte / allumée / pas de rattrapage ; `runtime-keys` |
| A4  | specs de la page (lire, basculer, confirmation qui dit la prochaine émission) ; build AOT ; `route-access-table`                      |

A1 → A2 → A3, puis A4. A3 ne part qu'avec A2 : sans la route, plus personne
ne pourrait rallumer l'automatisme.

⚠️ La copie de travail porte une modification sans rapport de
`prisma/schema/public/orders.prisma` (alignement d'espaces, d'une autre
session) : le commit du lot A1 se fait par chemins, sans elle.

### 2.8 La relecture

`vitruve`, 2026-12-07. Corrigé dans ce plan : le rattrapage à l'allumage
(BLOQUANT, § 2.4), le verrou partagé avec le prélèvement (BLOQUANT, § 2.2), le
refus qui parlait de prélèvement et la frontière (§ 2.2), la spec du passage à
réécrire et les e2e comptées (§ 2.4), la décision du nom tranchée (une table,
pas un renommage), le droit hérité dit (§ 2.3), le JSDoc listé (§ 2.4).

Non vérifié par la relecture, à regarder au bâti : l'état de
`invoice_autopilot_run` et d'`invoicing_floor` en production (sans effet avec
la borne d'allumage), et ce que l'émission rend sur une clôture déjà émise au
bouton (l'index `invoice_order_invoiced_once` empêche un bon d'être facturé
deux fois).
