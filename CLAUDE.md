# LaFolieDouce — conventions du monorepo

Monorepo `lfd` (pnpm + turbo), branche de travail **`dev`**.

```
apps/lfd-api/                    NestJS · UN processus, UNE base Postgres, un schéma par bloc  ← ce document
                                   src/pim/ = le référentiel (schéma pim, routes /pim)
apps/lfc-ecommerce-frontend/     Angular 22 zoneless SSR · fold-ng      ─┐ frontends :
apps/lfd-backoffice-frontend/    Angular 22 · back-office staff         ─┘ CLAUDE.md de l'app
                                   src/app/pim/ = le référentiel (greffé)
apps/lfd-route-planner/          le planificateur de tournées (OSRM) — joint par la passerelle seulement
gateway/                         frontière de confiance : SEUL chemin public vers les backends
packages/                        contracts · b2b-ui · endpoints · mailer · storage · …
```

**Ce fichier est la source de vérité pour TOUS les backends du monorepo.** Les
frontends ont leurs propres `CLAUDE.md` (un dossier par composant, fold-ng
d'abord, tokens fold uniquement) — ce document ne les concerne pas, sauf les
sections transverses (documentation, JSDoc, commits, portes).

**Ne pas précharger la documentation.** Ouvrir un doc de `documentation/`
seulement quand la tâche courante le demande ; l'index est
[`documentation/README.md`](documentation/README.md).

---

## 0. 🔴 Le back-office est EN SERVICE depuis le 2026-08-17, EN RELEASE depuis le 2026-12-04

**En release depuis le 2026-12-04 (décidé par Hugo).** L'activité commerciale
est réelle, et ce qui suit est la règle **sans exception par chantier** : un plan
qui s'autorisait une casse « en pré-release » ne le peut plus, et se relit avant
d'être bâti.

Le back-office staff (`lfd-backoffice-frontend` + `/admin/*`) est **ouvert à
l'usage commercial réel** : des comptes clients y sont créés, des accès y sont
ouverts, des e-mails en partent. La base de production a été remise à blanc le
2026-08-16 ; tout ce qui s'y trouve depuis est **de la donnée réelle**.

- **Aucune remise à blanc, aucune suppression de masse.** Le script qui le
  permettait a été supprimé volontairement. Le geste, s'il redevenait
  nécessaire, est décrit — sans outil — dans
  [`documentation/ops/runbook.md`](documentation/ops/runbook.md).
- **Les migrations sont additives et réversibles.** Un déplacement de données se
  fait en trois déploiements : étendre, basculer, resserrer. Pas de
  `migrate reset`, pas de colonne supprimée dans le même passage.
- **Un contrat déjà servi ne se casse pas.** Le champ qu'un front en ligne lit se
  déprécie, il ne disparaît pas dans le même déploiement.
- **Les messages d'erreur sont lus par du personnel qui n'a pas le code sous les
  yeux.** Un refus nomme le cas réel et le geste de sortie (modèle :
  `CompanyAlreadyHasOwnerError`).
- **Un e-mail parti est parti.** Une adresse en rebond dur entre en liste de
  suppression chez Resend et n'en sort qu'à la main ; être accepté par Resend
  n'est pas être arrivé.
- **Merger dans `main` déploie.** Un merge est une mise en production, et le
  contrôle associé est dans le runbook.

**Le réflexe :** avant toute opération sur la production, se demander ce qu'elle
détruit si elle se trompe. Si la réponse n'est pas « rien », proposer le geste et
laisser Hugo décider — ne pas l'exécuter d'autorité.

---

## 1. Les deux backends ne partagent pas leurs données

Bounded contexts distincts, **schémas Postgres séparés dans UNE seule base** :

|                     | PIM                                                 | Commerce (`lafoliecoffee`)   |
| ------------------- | --------------------------------------------------- | ---------------------------- |
| Langage ubiquitaire | catalogue produit, SKU, canaux, fiche réglementaire | commerce, client, commande   |
| Schéma Postgres     | `pim`                                               | `public` (+ `growth`, `ops`) |
| `User` désigne      | le staff                                            | le client (customer)         |

🔴 **Une seule base, un seul client Prisma.** `prisma/schema/datasource.prisma`
déclare tous les schémas (`public`, `growth`, `ops`, `pim` et ceux des blocs —
la liste fait foi). `AppConfig` lit `DATABASE_LFD_URL`, et
`DATABASE_LFD_LISTEN_URL` — l'adresse directe de la même base pour l'écoute des
estampilles, vérifiée par le workflow de déploiement (décidé par Hugo le
2026-12-05). Un seul transport : l'adaptateur `pg`, en prod, en dev et en e2e ;
`AppConfig` refuse au démarrage une URL `prisma+postgres://`.

**La frontière n'est donc pas tenue par la physique.** Une jointure
`lafoliecoffee` → `pim` **marcherait**. Elle reste interdite par **discipline**,
et une discipline se perd là où une impossibilité tient toute seule : écrire que
c'est impossible est la meilleure façon que ça revienne le jour où quelqu'un
constatera que ça marche.

Un bloc **ne lit jamais** les tables d'un autre. La référence croisée se fait
par identifiant opaque + **snapshot** (une `OrderLine` porte le SKU PIM en
`string` avec copie du prix/nom/TVA au moment de la commande) — jamais par
jointure ni par import de modèle Prisma. Trois portes le tiennent :

- `context-boundaries` — les imports suivent la matrice du § 3 ;
  `lafoliecoffee → pim` ne passe que par `pim/channels/b2b-platform/`, le canal
  que le référentiel publie pour le commerce, où tout est classe abstraite ;
- `cross-schema-join` — aucun SQL écrit à la main ne joint deux schémas ; elle
  lit les schémas dans le `datasource`, jamais une liste recopiée ;
- `prisma-model-ownership` — un modèle n'est lu que par le bloc qui l'écrit.
  ⚠️ **Une frontière qu'on ne franchit qu'en SQL est franchie quand même** : le
  graphe d'imports ne voit pas une classe de `platform/` qui interroge les tables
  d'un domaine en Prisma direct (c'est arrivé deux fois). Limite : une table que
  personne n'écrit n'a pas de propriétaire, et la porte se tait.

Le schéma Prisma est un dossier rangé par schéma Postgres (`prisma-schema-layout`
tient qu'un fichier vit sous le schéma qu'il déclare), et il dit ce que les
migrations construisent (`schema-drift`, écarts admis et datés dans
`apps/lfd-api/prisma/schema-drift-admitted.json`).

Corollaire : pas de `packages/shared-types` global qui mélangerait les langages.
Un type partagé n'est légitime que s'il est vraiment transverse (stockage,
utilitaires) — sinon il duplique une frontière au lieu de la tenir.

---

## 2. SOLID — ce que ça veut dire ici

- **SRP** — une raison de changer par fichier. Un contrôleur traduit HTTP ; un
  service applicatif orchestre une intention ; un repository persiste ; une
  entité protège ses invariants. Dès qu'une unité gagne une seconde
  responsabilité, on la coupe.
- **OCP** — on étend par un nouveau handler / driver / projection, pas en
  ajoutant une branche à un `switch` sur un discriminant. Un poste de plus qui
  écoute le fournil (`production/channels/packing/`, `production/channels/delivery/`)
  = un canal de plus, pas un `if` de plus.
- **LSP** — un sous-type est substituable : pas de précondition resserrée, pas
  d'exception qu'un contrat parent ne déclare pas. Les schémas Zod restent
  structurellement compatibles.
- **ISP** — interfaces étroites. Un port de lecture et un port d'écriture sont
  **deux** interfaces (`CatalogueReader` ≠ `ProductRepository`) : un consommateur
  ne dépend que des méthodes qu'il appelle réellement.
- **DIP** — le domaine dépend d'abstractions, l'infra de concrétions. Un service
  applicatif dépend d'un **port** (`domain/ports/product.repository.ts`), jamais
  de `PrismaService` ni d'un type `Prisma.*`. Les ports sont injectés par token
  Nest ; l'implémentation Prisma vit dans `infrastructure/`.

---

## 3. DDD — découpage et couches

Un dossier de `src/` est un **bloc** ; à l'intérieur, un sous-dossier est un
**bounded context** nommé dans le langage métier — `lafoliecoffee/account/`,
`lafoliecoffee/orders/`, `pim/catalogue/`, `production/`. Dans un contexte,
quatre couches et une seule direction de dépendance :

```
src/<bloc>/<contexte>/
├── domain/               ← ne dépend de RIEN (ni Nest, ni Prisma, ni HTTP, ni Zod)
│   ├── entities/         invariants, factories, méthodes de comportement
│   ├── value-objects/    Sku, LocalizedText, NutritionDeclaration… immuables, auto-validés
│   ├── services/         logique pure multi-entités (ex. sku-generator)
│   ├── ports/            interfaces de persistance / d'horloge / d'ID
│   └── errors/           les erreurs propres au contexte
├── application/          orchestre : lit des ports, appelle le domaine, écrit
├── infrastructure/       adaptateurs Prisma / HTTP sortant qui IMPLÉMENTENT les ports
└── http/                 contrôleurs : validation Zod, mapping vers/depuis l'application
```

### Les blocs de `src/`

Un bloc **est** un dossier de premier niveau : la frontière se voit en ouvrant
`src/`. `context-boundaries` transcrit la matrice ci-dessous ; un dossier
qu'elle ne nomme pas n'a pas « pas de règle », il est une faute du document.

```
src/
├── staff/        ▸ LE SOCLE PARTAGÉ — qui est qui, qui peut quoi
│   ├── directory/      l'annuaire des personnes
│   ├── permissions/    rôles, dérogations, résolution d'accès
│   ├── invitations/    ouverture d'accès, péremption, première entrée
│   └── notifications/  la cloche du back-office
├── pim/          ▸ LE RÉFÉRENTIEL — son schéma, ses canaux, routes sous `/pim`
├── media/        ▸ LA MÉDIATHÈQUE — le fonds d'images, routes sous `/media`.
│                   Les fiches en portent, les familles aussi, la vitrine en
│                   portera — aucun d'eux ne la possède. Deux canaux, un par sens
├── allergens/    ▸ LES ALLERGÈNES — la liste seule : catégories, codes, libellés, verrou
│                   des mentions officielles. Ce qu'un produit contient reste au
│                   référentiel. Cf. pim/plan-les-allergenes-sortent-du-referentiel.md
├── lafoliecoffee/ ▸ L'APPLICATION LA FOLIE COFFEE — account, orders, pricing, catalog…
│                   Nommée ainsi par Hugo le 2026-11-10 : elle vend aussi aux
│                   particuliers. Les valeurs écrites `b2b.…` gardent leur nom
├── production/   ▸ LE FOURNIL — schéma `production`, ses tables, son agrégat ;
│                   channels/commerce/ = la porte que le commerce implémente
├── handover/     ▸ LE RETRAIT — le transfert de garde, comptoir ou livraison ;
│                   sa clé est la COMMANDE, pas la journée
├── delivery/     ▸ LA LIVRAISON — la flotte, le départ des tournées, les tournées ;
│                   schéma `delivery`, canal `channels/commerce/` que le commerce
│                   implémente. Cf. livraisons/architecture/architecture-isolation-livraison.md
├── packing/      ▸ LE COLISAGE — le poste qui met les commandes au bac ; schéma
│                   `packing`, tenu par les faits que le fournil publie
│                   (`production/channels/packing/`). Cf. colisage/colisage.md
├── mail/         ▸ LES E-MAILS — reçoit les demandes, compose, envoie, suit ;
│                   schéma `mail`, sans métier propre, atteint par
│                   `mail/channels/` SEULEMENT. Cf. mail/plan-service-e-mails.md
├── payment/      ▸ L'ENCAISSEMENT — encaisse et rembourse pour un sujet opaque,
│                   sans métier propre. card/, link/, transfer/ (les virements
│                   reçus), channels/. Cf. payment/les-liens-de-paiement.md
├── shop-cart/    ▸ LE PANIER — le panier en cours, schéma `cart`, sans clé
│                   étrangère ; le chiffrage reste au commerce, qui l'atteint
│                   par `shop-cart/channels/` SEULEMENT. Cf. commandes/le-panier.md
├── recurring/    ▸ LES PANIERS RÉCURRENTS — le gabarit et ses échéances, schéma
│                   `recurring`, sans clé étrangère. Il DÉCLARE
│                   `recurring/channels/commerce/` (passer une échéance,
│                   l'acheteur, les articles, les CGV), que le commerce
│                   implémente. Cf. commandes/paniers-recurrents/
├── events/       ▸ LES ÉVÉNEMENTS — l'événement, ses commandes, ses fiches de fonction,
│                   schéma `events`, sans clé étrangère. Transverse : chaque
│                   événement nomme ses applications. N'importe que staff et
│                   platform, IMPLÉMENTE `production/channels/events/`, DÉCLARE
│                   `events/channels/commerce/` (le client, le point), que le
│                   commerce implémente. Cf. evenements/les-evenements.md
├── legal-entities/ ▸ LA SOCIÉTÉ — l'entité émettrice, son compte créancier, le gel
│                   du titulaire ; schéma `legal_entities`, sans clé étrangère.
│                   Cf. comptabilite/facturation/plan-legal-entities.md
├── invoicing/    ▸ LA FACTURE — émet factures et avoirs pour qui le demande, sans
│                   métier propre (préfixe, compteur, PDF, Factur-X).
│                   Cf. comptabilite/facturation/le-bloc-invoicing.md
├── folie-shop/   ▸ LA FOLIE SHOP — la seconde application, textile et goodies ;
│                   schéma `folie_shop`, routes sous `/folie-shop`, aucune clé
│                   étrangère. N'importe que staff, platform et les canaux de
│                   media ; seule la racine l'importe. Cf. folie-shop/le-catalogue.md
├── folie-event/  ▸ FOLIE EVENT — la billetterie événementielle ; schéma
│                   `folie_event`, routes sous `/folie-event`, aucune clé étrangère.
│                   Distincte de `events`. N'importe que staff, platform, les
│                   lectures de legal-entities, media/channels/carriers/,
│                   payment/channels/, mail/channels/ et invoicing/channels/ ;
│                   seule la racine l'importe.
│                   Cf. folie-event/plan-e1.md
├── seating/      ▸ LE PLAN DE TABLE — salles, tables, convives et tablées, pour un
│                   sujet opaque ; schéma `seating`, routes sous `/seating`. Il
│                   DÉCLARE `seating/channels/subjects/`, que chaque application
│                   implémente. Cf. folie-event/plan-de-table.md
├── legal-texts/  ▸ LES TEXTES LÉGAUX — un brouillon et des versions publiées que rien
│                   ne réécrit, pour l'application qui les tient ; schéma `legal_texts`,
│                   sans route ni clé étrangère. N'importe que platform.
│                   Cf. legal/les-textes-legaux.md
├── ops/          ▸ LA CARTE DE SANTÉ — health, sondes, journal, trafic, vitals ;
│                   il OBSERVE et ne possède rien
├── platform/     ▸ TECHNIQUE PURE — zéro connaissance métier
│                   auth, config, database, mailer, bus, http, errors, cache…
├── appBootstrap/ racine de composition : AppModule à la racine ; les bindings de
│                   ports dans wiring/<bloc>/, rangés par le bloc qui DÉCLARE le port
├── dev/          ▸ L'OUTILLAGE — semis de démonstration ; même bloc que la racine
│                   pour la porte : semer demande de faire tourner les VRAIS handlers
└── main.ts
```

| Depuis ↓ vers →      | `staff`          | `pim`               | `media`             | `allergens`         | `lafoliecoffee` | `production`        | `handover`          | `ops` | `delivery`          | `packing`           | `mail`              | `payment`           | `shop-cart`         | `recurring`         | `events`            | `legal-entities`    | `invoicing`         | `folie-shop` | `folie-event` | `legal-texts`       | `seating`           | `platform` |
| -------------------- | ---------------- | ------------------- | ------------------- | ------------------- | --------------- | ------------------- | ------------------- | ----- | ------------------- | ------------------- | ------------------- | ------------------- | ------------------- | ------------------- | ------------------- | ------------------- | ------------------- | ------------ | ------------- | ------------------- | ------------------- | ---------- |
| **`staff`**          | —                | ✗                   | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`pim`**            | ✓ (autorisation) | —                   | **port uniquement** | **port uniquement** | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`media`**          | ✓ (autorisation) | **port uniquement** | —                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`allergens`**      | ✓ (autorisation) | ✗                   | ✗                   | —                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`lafoliecoffee`**  | ✓ (autorisation) | **port uniquement** | ✗                   | ✗                   | —               | **port uniquement** | **port uniquement** | ✗     | **port uniquement** | **port uniquement** | **port uniquement** | **port uniquement** | **port uniquement** | **port uniquement** | **port uniquement** | **port uniquement** | **port uniquement** | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`production`**     | ✓ (autorisation) | ✗                   | ✗                   | ✗                   | **✗**           | —                   | ✗                   | ✗     | ✗                   | **✗**               | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`handover`**       | ✓ (autorisation) | ✗                   | ✗                   | ✗                   | **✗**           | **port uniquement** | —                   | ✗     | **port uniquement** | ✗                   | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`delivery`**       | ✓ (autorisation) | ✗                   | ✗                   | ✗                   | **✗**           | **port uniquement** | ✗                   | ✗     | —                   | **port uniquement** | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`packing`**        | ✓ (autorisation) | ✗                   | ✗                   | ✗                   | ✗               | **port uniquement** | **port uniquement** | ✗     | ✗                   | —                   | **port uniquement** | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`mail`**           | ✓ (autorisation) | ✗                   | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | —                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`payment`**        | ✓ (autorisation) | ✗                   | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | **port uniquement** | —                   | ✗                   | ✗                   | ✗                   | **port uniquement** | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`shop-cart`**      | ✗                | ✗                   | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | ✗                   | —                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`recurring`**      | ✓ (autorisation) | ✗                   | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | **port uniquement** | ✗                   | ✗                   | —                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`events`**         | ✓ (autorisation) | ✗                   | ✗                   | ✗                   | ✗               | **port uniquement** | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | —                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`legal-entities`** | ✓ (autorisation) | ✗                   | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | —                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`invoicing`**      | ✓ (autorisation) | ✗                   | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | **port uniquement** | ✗                   | ✗                   | ✗                   | **port uniquement** | —                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`folie-shop`**     | ✓ (autorisation) | ✗                   | **port uniquement** | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | —            | ✗             | ✗                   | ✗                   | ✓          |
| **`folie-event`**    | ✓ (autorisation) | ✗                   | **port uniquement** | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | **port uniquement** | **port uniquement** | ✗                   | ✗                   | ✗                   | **port uniquement** | **port uniquement** | ✗            | —             | **port uniquement** | **port uniquement** | ✓          |
| **`legal-texts`**    | ✗                | ✗                   | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | —                   | ✗                   | ✓          |
| **`seating`**        | ✓ (autorisation) | ✗                   | ✗                   | **port uniquement** | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | —                   | ✓          |
| **`ops`**            | ✗                | ✗                   | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | —     | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | ✓          |
| **`platform`**       | ✗                | ✗                   | ✗                   | ✗                   | ✗               | ✗                   | ✗                   | ✗     | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗                   | ✗            | ✗             | ✗                   | ✗                   | —          |
| **`appBootstrap`**   | ✓                | ✓                   | ✓                   | ✓                   | ✓               | ✓                   | ✓                   | ✓     | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓            | ✓             | ✓                   | ✓                   | ✓          |
| **`dev`**            | ✓                | ✓                   | ✓                   | ✓                   | ✓               | ✓                   | ✓                   | ✓     | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓                   | ✓            | ✓             | ✓                   | ✓                   | ✓          |

La règle générale : **un bloc qui a besoin d'un autre DÉCLARE un canal** (ce
dont il a besoin, en classes abstraites), **l'autre l'implémente**, et
`appBootstrap` les relie. Celui qui publie un port ne connaît pas ceux qui le
branchent — sans quoi la dépendance revient par l'autre bout, et deux blocs se
tiennent l'un l'autre. Celui qui publie un fait ne sait pas qui écoute. Le
commerce ne relaie pas les faits des autres : il n'est pas un hub.

Plusieurs blocs sont **des deux côtés d'un canal** — c'est la forme normale de
deux contextes qui ont besoin l'un de l'autre sans que l'un possède l'autre :

| Canal                      | Déclaré par    | Implémenté par | Ce qu'il porte                |
| -------------------------- | -------------- | -------------- | ----------------------------- |
| `pim/channels/media/`      | le référentiel | la médiathèque | « décris-moi ces images »     |
| `media/channels/carriers/` | la médiathèque | le référentiel | « qui affiche cette image ? » |

**`ops` a la ligne la plus stricte, et c'est voulu** : il observe, il ne possède
rien, n'a rien à lire chez les autres — et personne ne l'importe. C'est ce qui
rendra son déménagement facile le jour où il deviendra sa propre application.

**`dev` a les droits de la racine parce qu'il EST la racine** pour la porte :
semer un corpus demande de faire tourner les vrais handlers contre la vraie
base, et un seed qui doublerait ce qu'il sème cesserait d'éprouver ce qu'il
prétend préparer. Il en a aussi la contrainte — **personne ne l'importe** : un
contexte métier qui lirait `dev/` ferait de son jeu de démonstration une
dépendance de production.

**`platform` ne connaît aucun contexte** : une brique technique qui sait qu'un
annuaire staff existe n'est plus une brique technique. Quand elle a besoin d'un
fait métier — résoudre un principal, un accès staff — elle déclare un **port**,
et `appBootstrap/` le relie. Personne n'importe `appBootstrap`.

#### Les canaux, bloc par bloc

🔴 **`production → lafoliecoffee` est INTERDIT**, et c'est le sens qui compte. Le
fournil DÉCLARE ce dont il a besoin (`production/channels/commerce/`) et le
commerce l'implémente. La production ne connaît une commande que par un
**identifiant opaque + un snapshot** ; elle a son propre schéma, et aucune clé
étrangère ne traverse : une commande annulée ne fait pas disparaître ce qu'on a
fabriqué.

🔴 **`handover`** DÉCLARE `handover/channels/commerce/` — ce que le commerce lui
sert — et IMPLÉMENTE `production/channels/handover/` — ce que le fournil lui
demande. Ce n'est pas un sous-dossier du fournil : sa clé d'identité est la
**commande**, sans journée ni clôture, là où la production est en forme de
**jour**. Il implémente aussi `delivery/channels/handover/` — ce que la
livraison lui demande au départ d'une tournée (« lesquelles sont retenues ? »,
« elles sont parties ») : la garde passe au livreur, et c'est le retrait qui
tient la garde (`documentation/livraisons/livreur/a-la-porte.md`, BQ).

`handover/channels/commerce/` et `delivery/channels/commerce/` portent **les deux
sens** : les lecteurs que le commerce implémente, et un lecteur **déclaré et
implémenté par le bloc lui-même**, que la comptabilité du commerce lit pour le
dossier de facturation (`OrderHandoverHistoryReader`, `OrderDeliveryHistoryReader` —
[`documentation/comptabilite/facturation/simulateur-dossier-de-facturation.md`](documentation/comptabilite/facturation/simulateur-dossier-de-facturation.md)).
Lectures synchrones, par lot ; `handover → lafoliecoffee` et
`delivery → lafoliecoffee` restent interdits. `packing/channels/commerce/` porte
un lecteur de la même forme, `PackedResuppliesReader`, que la réception d'un
réassort lit pour se pré-remplir de la quantité réellement emballée
([`documentation/reassort-boutiques/README.md`](documentation/reassort-boutiques/README.md), R3b) :
d'où `lafoliecoffee → packing : port uniquement` ; `packing → lafoliecoffee`
reste interdit.

🔴 **`delivery` écoute la clôture du fournil par un canal** (décidé par Hugo le
2026-10-04, option B — `documentation/livraisons/tournees/composition-automatique.md`,
§2.2). Une arête **à sens unique, sur un fait**, ne couple pas comme un appel
direct : la livraison s'abonne à `production.day_closed` par
`production/channels/delivery/`, et lit le détail des commandes au commerce.
`production → delivery` reste interdit.

🔴 **`packing` ne lit le fournil que par son canal**
([`documentation/colisage/colisage.md`](documentation/colisage/colisage.md) §2).
Le fournil DÉCLARE et publie `production/channels/packing/` — les faits de la
liste à coliser, de la remise et du retour. Le colisage est le seul poste —
l'ancien poste du fournil, l'ombre et sa route de contrôle sont retirés ;
`production_day.packing_owner` reste en base et nomme `legacy` les journées
colisées avant lui.

🔴 **Le colisage écoute le retrait par un canal** (décidé par Hugo le 2026-11-03,
option b ;
[`documentation/commandes/reliquat/reliquat.md`](documentation/commandes/reliquat/reliquat.md) §8).
Le retrait DÉCLARE `handover/channels/packing/` — le fait `handover.handed_over` —
et le colisage s'y abonne (`@DurableHandler`) pour sortir de sa liste la fiche
d'un envoi remis sans avoir été colisé. `handover → packing` reste interdit.

🔴 **Le fournil lit ce qui attend le four au colisage** (décidé par Hugo le
2026-10-28 ;
[`documentation/fournil/la-fiche-d-atelier.md`](documentation/fournil/la-fiche-d-atelier.md) §3).
La production DÉCLARE `OvenWaitingOrdersReader` dans `production/channels/packing/`
et le colisage l'IMPLÉMENTE (`BoardOvenWaitingOrdersReader`), avec la règle de
la Supervision (`awaitingProduction`) ; `appBootstrap/wiring/production/packing-feed.module.ts` les
relie, comme `PackedOrdersReader`. Le fournil ne lit aucune table du colisage, il
lit une réponse ; `production → packing` reste interdit. Une panne du colisage ne
retient pas la fiche d'atelier : `waitingOrders` vaut `null` et la panne est
journalisée.

🔴 **`delivery` implémente ce que le colisage déclare**
([`documentation/colisage/colisage.md`](documentation/colisage/colisage.md) §2, §4.2).
Le colisage tient le CONTENU des contenants ; la livraison garde le BAC (code
court, QR, chargement, « Partir »). Le colisage déclare
`packing/channels/delivery/` — `BinDesk` (déclarer, annuler, partager un bac,
proposer, « ces bacs sont-ils vivants ? »), que la livraison implémente dans la
transaction de l'appelant, et `ContainerManagedOrders`, qu'il implémente
lui-même et que les anciennes routes des bacs lisent pour refuser une commande
gérée au colisage. `packing → delivery` reste interdit : « Proposer » ne fait
donc pas de cycle.

🔴 **`allergens` tient la liste, pas ce qui la cite** (décidé par Hugo le 2026-12-22 ;
[`documentation/pim/plan-les-allergenes-sortent-du-referentiel.md`](documentation/pim/plan-les-allergenes-sortent-du-referentiel.md)).
Elle a deux usages, les fiches produit et le plan de table. Le bloc déclare et tient
`allergens/channels/choices/` (la liste, code → identifiant), et déclare
`allergens/channels/followers/` : « la liste a changé », que le référentiel implémente
en réémettant ses fiches. `allergens → pim` reste interdit. Ses tables sont encore dans
le schéma `pim`, et ses routes gardent leur adresse, `/pim/allergens`.

🔴 **`mail` est consommé par TOUS les blocs métier, par son canal seulement**
(décidé par Hugo le 2026-11-06 ;
[`documentation/mail/plan-service-e-mails.md`](documentation/mail/plan-service-e-mails.md),
C1–C2). Le bloc reçoit des demandes (« l'e-mail _commande passée_, à cette
personne, avec ces données »), compose, envoie et garde le suivi. Il DÉCLARE et
IMPLÉMENTE lui-même `mail/channels/requests/` (`Mail`, typée par modèle) : c'est
la seule surface qu'un autre bloc atteint — `staff`, `production` et `payment`
compris. N'importer que ce canal ne couple à rien d'autre, et une porte déclarée
dans `platform/` aurait perdu le typage par modèle. `mail` n'importe que
`platform` et `staff` (l'autorisation de l'éditeur) ; `staff ↔ mail` se lisent
donc dans les deux sens, par des fichiers distincts. `mail → <bloc métier>` reste
interdit ; `ops` ne l'atteint pas.

🔴 **`payment` encaisse et rembourse pour un sujet opaque** (décidé par Hugo le
2026-11-09 ;
[`documentation/payment/le-bloc-payment.md`](documentation/payment/le-bloc-payment.md),
§ 1 ; bloc `payment` décidé par Hugo le 2026-11-22,
[`documentation/payment/les-liens-de-paiement.md`](documentation/payment/les-liens-de-paiement.md)).
Agnostique de l'application et du moyen : il ne connaît que
`(subject_type, subject_id)`, et range un sous-dossier par moyen ; le
prélèvement y viendra le jour où sa mécanique bancaire sortira de la
facturation. Les blocs métier ne l'atteignent que par `payment/channels/`
(`lafoliecoffee` et `folie-event`, qui y encaisse ses commandes de billets —
`folie-event/plan-e4.md` § 7 ; la matrice l'ouvre aussi à `invoicing`). Il DÉCLARE
`payment/channels/subjects/`, que chaque bloc sujet implémente et
qu'`appBootstrap` relie. `payment` n'importe que `staff`, `platform`,
`mail/channels/` — l'avis à la comptabilité d'un paiement par lien encaissé est
un besoin de toutes les applications qui encaissent, donc du bloc qui encaisse
(§ 5 de la même doc) —, et `legal-entities/channels/readings/` : rattacher un
compte de carte à une société en service, dire si elle encaisse par virement
(décidé par Hugo le 2026-12-19, `folie-event/plan-e4.md` § 3 bis). Ses faits gardent leur nom `card_payment.*` : ce sont des
valeurs écrites, elles ne se renomment pas.

🔴 **`legal-entities` est la société qui vend et encaisse**
([`documentation/comptabilite/facturation/plan-legal-entities.md`](documentation/comptabilite/facturation/plan-legal-entities.md),
§ 2.1). L'entité émettrice, son compte créancier et le gel du titulaire
(`first_mandate_issued_at`) sont une règle de la société, pas d'un métier : le
bloc est au bas des flèches de la facturation. Il n'importe que `staff` (qui
propose, qui confirme un compte) et `platform` ; `lafoliecoffee`, `invoicing` et
`payment` l'atteignent par `legal-entities/channels/` seulement. Aucune clé étrangère ne vise sa table : une
société ne se supprime pas (un déclencheur `BEFORE DELETE` le refuse), et le
geste qui écrit un identifiant de société le relit par le canal.

🔴 **`invoicing` émet la facture pour qui la demande**
([`documentation/comptabilite/facturation/le-bloc-invoicing.md`](documentation/comptabilite/facturation/le-bloc-invoicing.md)).
Une seule suite de numéros par société émettrice, quelle que soit l'application
qui vend. Il n'importe que `staff`, `platform`, et les canaux de
`legal-entities` (l'identité imprimable) et de `payment` (le règlement du sujet
`invoice`) ; il n'envoie aucun e-mail. L'application lui demande une facture ou
un avoir (`channels/requests/`, une seule classe **par application** l'injecte :
`OrderInvoiceRequests` pour La Folie Coffee, `EventInvoiceRequests` pour Folie
Event, chacune tenue par son test de porte), lit ce qu'il sait répondre (`channels/readings/`) et
écoute ses faits (`channels/facts/`). Les clés étrangères déclarées qui
traversent un propriétaire sont tenues par `prisma-model-ownership` (liste admise
et datée dans `prisma-model-ownership-debt.json`).

🔴 **`src/lafoliecoffee/shared/` partage une RÈGLE, pas du code semblable**
(`shared/photo-cards/` —
[`documentation/comptes-client/notes-du-commercial.md`](documentation/comptes-client/notes-du-commercial.md)).
Une liste ordonnée de cartes à photo, bornée, permutée exactement : les étapes de
livraison et les notes du commercial obéissent à la même mécanique. Ce qui
diverge — borne, côté d'ajout, longueurs, mots des refus, identité, verrou, clé
de stockage, trace — y entre en **paramètre**, et chaque contexte garde son
vocabulaire public (`DeliveryProcedure.addStep` délègue, il ne disparaît pas).
Du code seulement semblable n'y a pas sa place : deux usages qui divergeront se
dupliquent. `lafoliecoffee/shared` n'est importé
que par `lafoliecoffee/`, et n'importe que `platform/`.

### 🔴 Le propriétaire parle de ce qui est à lui

Décidé par Hugo le 2026-11-15. Celui qui écrit une table est le seul à savoir ce
qu'elle veut dire — qu'une journée « arrêtée » se lit sur telle colonne, qu'une
ligne retirée ne compte plus. Donc :

- **Il publie ses lectures.** Un autre métier ne lit pas ses tables : il
  appelle une lecture nommée que le propriétaire déclare (un port étroit par
  capacité, ISP — jamais une classe `XReadings` fourre-tout) et implémente
  avec **la même requête** qu'aurait écrite l'appelant, jamais « tout charger
  puis filtrer ». Le propriétaire change alors ses tables sans prévenir
  personne, tant que ses réponses restent les mêmes.
- **Il émet ses faits.** Un fait dit ce que le propriétaire a fait ou décidé,
  dans ses mots, écrit dans la boîte d'envoi dans la même transaction que
  l'état. Un geste réellement partagé avec un voisin (la remise d'une fournée
  au colisage, une demande de retour et sa réponse) peut nommer ce voisin :
  c'est le propriétaire qui le décide. Ce qui ne passe pas, c'est un mot qui
  ne dit plus rien de vrai (un « ancien poste » retiré, une « ombre »
  disparue).
- **Le catalogue se lit dans la porte.** L'`index.ts` (ou le canal) range ces
  lectures et ces faits sous un titre — « ce que la journée sait répondre » —
  pour qu'un nouveau métier voie d'un coup d'œil ce qu'il peut demander.

Ce que la règle n'exige pas : un port **à l'intérieur** d'un métier (son
adaptateur lit ses propres tables), ni une jointure entre domaines pour un
tableau de bord — une vue lourde se bâtit sur les lectures publiées ou sur une
projection tenue par les faits. Référence :
`apps/lfd-api/src/production/day/index.ts` et
[`documentation/fournil/architecture-contexte-production.md`](documentation/fournil/architecture-contexte-production.md)
(« Le propriétaire parle de ce qui est à lui »), [`plan-faits-agnostiques.md`](documentation/fournil/plan-faits-agnostiques.md) § 1.

Un abonné qui écoute un fait d'un autre bloc est un `@DurableHandler`, jamais un
`@EventsHandler` sur le bus en mémoire : un redémarrage laisserait les deux blocs
en désaccord sans que personne le sache (`durable-cross-block`).

### Règles non négociables

- **La validation vit dans le domaine.** L'entité ou le value object refuse une
  donnée invalide dans son constructeur / sa factory. Le contrôleur valide la
  **forme** du payload (Zod), pas la règle métier ; il ne revalide pas ce que
  l'entité garantit déjà.
- **Aucun type Prisma ne franchit `infrastructure/`.** Les mappers convertissent
  ligne ↔ entité dans l'adaptateur. Un `Prisma.ProductGetPayload` dans
  `application/` ou `http/` casse la frontière.
- **Effets de bord par un port explicite** : temps (`Clock`), identifiants
  (`IdGenerator`), aléa, réseau. Le domaine reste pur et déterministe — c'est ce
  qui le rend testable sans Nest. Aucun appel réseau dans une transaction
  (`network-outside-transaction`).
- **Argent en centimes**, entiers. Jamais de flottant.
- **Pas de DELETE physique** sur les agrégats métier : archivage / statut.
- **Erreurs par catégorie** — `DomainError` (400) / `BusinessError` (409) /
  `ResourceNotFoundError` (404) / `TechnicalError` (500), définies dans
  `src/platform/shared/errors/app-error.ts`. Jamais de `throw new Error(...)` brut
  depuis le domaine ou l'application, jamais d'`HttpException` en dehors de
  `http/`. Traduire en statut HTTP est le travail du seul `AppErrorFilter`.
  Jamais d'erreur avalée en silence.
- **Le mur tenant est dans la requête, pas dans le service.** Toute
  lecture/écriture d'une collection murée porte `company_id` (issu du
  `Principal`, résolu **en base** — le token n'atteste que le `sub`) dans le
  `where`, y compris les agrégats et les `count`. Un `where` sans le mur est un
  bug de sécurité, pas un oubli de filtre.
- **Une migration ajoute une ressource, jamais un droit à un rôle.** Elle peut
  ajouter une valeur à `StaffResource` ; elle n'écrit **jamais** dans
  `staff_role_definitions` ni dans `staff_permission_overrides`. Qui a quel
  droit se règle à l'écran (`/admin/staff-roles`) ; une ressource neuve
  s'accorde à l'admin **à l'écran** tant que l'admin n'est pas calculé.
  `ROLE_GRANTS` n'est qu'une graine (base vierge, dev, e2e) : le runtime ne la
  lit pas. Seule exception, datée : la bascule des droits par geste
  (`20261001130200`,
  [`documentation/livraisons/droits/droits-par-geste.md`](documentation/livraisons/droits/droits-par-geste.md)).
- **L'environnement se lit uniquement via `AppConfig`** (`src/platform/config/`) —
  interdiction ESLint de `process.env` partout ailleurs, allowlist explicite.

### 3.1 Agrégats — porter les invariants, pas les contourner

Un agrégat n'est pas un sac de données : c'est le **gardien d'un invariant**. Dès
qu'un contexte a un **état et des transitions** (un abonnement actif/en
pause/annulé, une commande en attente→payée→livrée, une société non-validée→
active), l'invariant se code **dans l'agrégat**, et le cycle de vie est **toujours**
le même :

```
charger l'agrégat (repo.load → toDomain)
   → muter par une MÉTHODE MÉTIER (aggregate.pause(), order.markPaid(), …)
        cette méthode REFUSE la transition illégale (lève une DomainError/BusinessError)
   → repo.save(aggregate)   (l'adaptateur lit toPersistence())
```

**Interdit — le smell « transaction script » :**

- Une méthode de repo qui **écrit une colonne à partir de primitives** :
  `repo.setStatus(id, status)`, `repo.updateIdentity(id, {...})`,
  `repo.upsertOccurrence({...})`, `repo.markActive(id)`. Le repo devient un CRUD,
  et l'invariant (« peut-on annuler un abonnement déjà annulé ? ») se retrouve
  **dans le handler**, donc invisible au prochain handler qui touche le même
  agrégat.
- Un invariant vérifié **sur une `*.View`** (un modèle de **lecture**) puis suivi
  d'une écriture nue. Une vue n'a pas de comportement : elle ne peut rien garantir.
- Recalculer prix / TVA / total **dans le handler** au lieu d'une méthode de
  l'agrégat ou d'un service de domaine appelé par lui.

**Obligatoire :**

- Le **port d'écriture prend et rend l'agrégat** : `save(aggregate)` /
  `load(id): Promise<Aggregate | null>`, jamais une dizaine d'écritures ciblées.
- L'adaptateur Prisma porte **les deux mappers** : `toDomain(row)` (rehydrate
  l'agrégat, ses value-objects revalident) et `toPersistence()` (getters de
  l'agrégat → ligne).
- Les **value-objects** portent la validation de forme métier (`Siret` = 14
  chiffres, `EmailAddress`, `Money` en centimes) : immuables, auto-validés au
  constructeur, jamais une string nue qui circule.
- La **factory nomme l'intention** (`Company.declare()`, pas `new Company()`) et
  refuse un état initial invalide.

**Référence à suivre :** `src/lafoliecoffee/account/` — `Company.declare()`, ~11
value objects, et `create-company.handler` qui construit l'agrégat et le passe au
port.

**Le geste à copier : rendre la règle structurelle plutôt qu'appliquée.**
`DeliveryAddressBook` porte un `defaultId` unique (l'adresse par défaut ne peut
pas être double) ; un `KbisDeposit` neuf n'a pas de champ de certification à
remettre à zéro. C'est mieux qu'une simple bascule vers `load`/`save`.

**Les écritures nues qui restent sont justifiées, et leur justification est
écrite au-dessus d'elles.** `OrderRepository.markPaid` / `markPaymentFailed` sont
des projections d'événement Stripe, idempotentes et conditionnées en base ;
`markHandedOver` ferme une course entre deux comptoirs. Une load→save y perdrait
l'atomicité pour zéro invariant de plus. Ne pas les « corriger » : les lire.

**Où NE PAS mettre d'agrégat :** un contexte de **config sans transition ni
invariant** (`platform-settings`, `pickup-addresses`, `delivery-zones`,
`staff-users`) reste un CRUD honnête sur `Payload`↔`View`. Forcer un agrégat là
serait de la cérémonie. La question de tri : _« existe-t-il une règle qui peut
refuser cette écriture ? »_ — si oui, agrégat ; sinon, CRUD.

### 3.2 Contexte de requête : temps, identifiants, traçabilité

Les effets « ambiants » (temps, aléa, ids, corrélation) passent par **un contexte
de requête unique**, jamais lus au leaf. Ce sont des primitives transverses,
valables pour **tous** les backends.

- **Un `RequestContext` par requête** — `{ now, traceId, actor }`, posé par un
  **middleware d'ingress** dans un **AsyncLocalStorage** (CLS). Pas de provider
  Nest `request-scoped` (coût DI). **Un seul `now` par requête**, gelé : deux
  `new Date()` dans un même handler dériveraient de quelques ms.
- 🔴 **Port `Clock`** (`now(): Instant`, lit le contexte) — le domaine et
  l'application dépendent de l'**abstraction** (DIP). **`new Date()` /
  `Date.now()` / `Math.random()` interdits hors de leur adaptateur** ;
  `FixedClock` en test rend la logique temporelle déterministe. `clock-port` le
  tient ; ses dérogations (adaptateur, ingress, sondes de latence, log, cache de
  jeton) portent chacune leur raison écrite.
- **Port `IdGenerator` (ULID)** — triable par le temps. **`Math.random()` /
  `Date.now()` interdits pour fabriquer un identifiant** (non-déterministe **et**
  risque de collision).
- **Temps métier = autorité du `Clock` backend.** Un temps **propagé** (gateway
  `x-lfc-request-time`) ne sert **qu'à l'observabilité** (latence) — **jamais** à
  écrire du métier (dérive d'horloges + spoof). Un jour se convertit en instant à
  l'heure de Paris, jamais en UTC (`business-day`).
- **Traçabilité = W3C `traceparent`** (OpenTelemetry-ready), généré/propagé par la
  **gateway** (même mécanisme que `x-lfc-client-ip`). Le `traceId` du contexte
  s'injecte dans les **logs structurés**, l'**enveloppe d'erreur**
  (`AppErrorFilter` → `requestId` renvoyé au client) et, le cas échéant, le
  **journal d'événements**.

Ces primitives sont un **socle**, pas une option : la logique temporelle
(expirations, fenêtres, cohortes) est intestable sans `Clock`, et
l'observabilité inexistante sans `traceId`. L'endroit où se tromper coûte le plus
est la **tarification**.

---

## 4. CQRS

**Les écritures mutent, les lectures ne mutent jamais.** Une commande retourne
`void` ou un identifiant — **jamais** un modèle de lecture ; le client relit
ensuite. Une requête de lecture n'écrit rien, pas même un compteur. Pas d'appel
croisé entre un handler d'écriture et un handler de lecture : ils se partagent le
domaine ou les ports, pas leurs services.

**Tous les blocs utilisent le bus `@nestjs/cqrs`.** Seule **l'organisation des
fichiers diverge** entre le commerce et le PIM — divergence assumée, notée ici
pour qu'elle ne soit pas « corrigée » par mégarde. Dans les deux, **un seul
handler par fichier** (`handler-per-file`).

### 🔴 Un contrôleur n'injecte QUE des bus

`CommandBus` et `QueryBus`, rien d'autre. Ni service applicatif, ni dépôt, **ni
port de lecture** — un `*Reader` est un contournement au même titre qu'un
`*Repository`.

Ce qui compte n'est pas la nature du port, c'est que **la lecture ait un nom et
un handler**. Une route qui appelle `repo.list()` en direct n'a pas de cas
d'usage nommé : elle ne se teste qu'à travers HTTP, elle ne se réutilise pas,
elle ne se journalise pas si elle devient une écriture, et le prochain qui aura
besoin de la même lecture la réécrira. `controller-buses` la tient, sans dette.

⚠️ La règle vise les **contrôleurs**. Un service applicatif injecte des ports :
c'est son travail.

### Un filtre de route a un schéma

Tout `@Query` passe par `ZodQuery` : on décrit les filtres de la route d'un bloc,
avec les briques de `src/platform/shared/http/query-filters.ts`
(`z.strictObject({ companyId: idFilter.optional() })`). Strict : un nom de filtre
inconnu, un identifiant vide ou une valeur non prévue se refusent en 400, en
citant ce qui est admis. Un filtre ignoré rend la liste entière, et l'appelant —
un agent surtout — la prend pour le résultat filtré. Deux tolérances : les
lectures de diagnostic (`ops`, les journaux), qui ramènent une valeur illisible à
leur défaut, et les routes publiques (`ZodPublicQuery`), dont les adresses sont
enregistrées ailleurs et où un paramètre en trop s'ignore. `query-schema` le tient.

### Une lecture refuse un sujet inconnu

Une lecture qui désigne un sujet par son identifiant dans l'adresse
(`/admin/companies/:companyId/members`) répond **404** quand il n'existe pas.
Une réponse vide — `[]`, `null`, `false` — veut dire « il existe et n'a rien » :
sans ce refus, un identifiant mal recopié se lit comme une réponse. L'existence
ne se cherche que si la réponse est vide ; pour un client, c'est
`requireKnownClient` (`lafoliecoffee/shared/company-snapshot/`), servi de la
mémoire. `test/unknown-subject-reads.e2e-spec.ts` parcourt l'annuaire de l'agent
et le tient, dette nommée ; la dette se vide, elle ne s'allonge pas.

### Commerce (`lafoliecoffee`) — fichiers command/handler séparés

Une intention = une classe `Command`/`Query` + **un** handler dédié. Les
contrôleurs n'appellent que les bus, en `execute<Command, Result>()` typé.

```
src/lafoliecoffee/account/application/
├── commands/
│   ├── create-company.command.ts
│   ├── create-company.handler.ts
│   └── __tests__/create-company.handler.spec.ts
├── queries/
│   ├── get-my-account.query.ts
│   └── get-my-account.handler.ts
└── __tests__/
```

- Un handler fait **une** chose. S'il grossit, on extrait un service de domaine
  ou un helper pur — on n'y ajoute pas de branche.
- Le handler dépend de ports, jamais de `PrismaService`.

**`src/lafoliecoffee/account/` est le contexte de référence** : il montre les
quatre couches, le bus, les ports côté domaine avec leurs adaptateurs Prisma, les
erreurs par catégorie et les tests aux trois niveaux. Le lire avant d'ouvrir un
nouveau contexte.

### PIM — command + handler **colocalisés par cas**

Le PIM utilise le **même bus**, mais **un fichier par cas** qui colocalise la
classe `Command`/`Query` **et** son handler :

```
src/pim/catalogue/product/lifecycle/
├── create-product.ts           # CreateProductCommand + CreateProductHandler
├── update-product-identity.ts  # …Command + …Handler
├── list-products.ts            # ListProductsQuery + ListProductsHandler
└── __tests__/create-product.spec.ts
src/pim/catalogue/category/application/category-support.ts   # gardes/helpers PARTAGÉS
```

- **Un cas = un fichier = command (ou query) + son handler.** La logique commune à
  plusieurs cas (gardes d'existence, dérivations pures) va dans un `*-support.ts`,
  jamais dupliquée.
- Un handler fait **une** chose ; s'il grossit, on extrait un helper pur, pas une
  branche. Il dépend de ports (jamais de `PrismaService`) ; l'id est assigné par la
  commande (R1), pas par la base.
- **On ne migre pas le commerce** vers le style colocalisé, et on n'introduit pas
  les fichiers séparés dans le PIM. Contexte de référence : `pim/catalogue/`.

---

## 5. Tests — colocalisés, complets, anti-régression

### Emplacement

Les tests vivent dans un dossier `__tests__/` **au même niveau que le code
testé** — pas de dossier `test/` central, pas de `*.spec.ts` à côté du source.

```
src/pim/catalogue/product/domain/value-objects/sku.value-object.ts
src/pim/catalogue/product/domain/value-objects/__tests__/sku.value-object.spec.ts

src/lafoliecoffee/orders/application/commands/place-order.handler.ts
src/lafoliecoffee/orders/application/commands/__tests__/place-order.handler.spec.ts
```

Seule exception : les e2e HTTP, qui traversent l'app entière et n'appartiennent à
aucun module — ils restent dans `test/*.e2e-spec.ts` à la racine de l'app.

`pnpm gate tests-colocated` le tient, sur `apps/lfd-api/src` **et lui seul** :
les frontends prescrivent l'inverse (« un spec par NOUVEAU composant,
colocalisé »), et un dossier par composant y rend déjà visible ce qui est testé.
La raison est la même des deux côtés : on doit voir en ouvrant `src/` **ce qui
est éprouvé et ce qui ne l'est pas**.

Les specs ont leur propre tsconfig, qu'un `tsc --noEmit` ordinaire ne lit pas :
`spec-types` les type-check.

### Les trois niveaux, tous obligatoires

1. **Unitaire domaine** — value objects, entités, services purs. Aucun Nest,
   aucun mock : on instancie et on assert, y compris les cas de refus (invariant
   violé, donnée mal formée).
2. **Unitaire application** — handlers / services avec **ports doublés** (des
   objets qui implémentent l'interface, pas `jest.mock` d'un module). On teste
   l'orchestration : ce qui est appelé, dans quel ordre, ce qui est refusé.
3. **E2E HTTP** — `supertest` sur le module Nest complet contre un **Postgres
   local jetable** (`pnpm dev:infra`, conteneur `lfd-dev-postgres` port 5433),
   migrations Prisma appliquées, base **remise à zéro par suite**. Les e2e
   traversent le vrai SQL : contraintes, transactions, et surtout **le mur
   tenant** (un client d'une company ne voit rien de l'autre — ça ne se teste
   qu'ici). `--runInBand` obligatoire, chaque suite est indépendante et rejouable.

Interdit : un e2e avec `PrismaService` stubbé — il ne prouve rien sur le schéma.

### Lancer les tests depuis l'IDE

Un clic droit « Run » sur un fichier de test ne passe **pas** par le script npm.
Deux réglages lui manquent, et leurs pannes ne ressemblent pas à leur cause :

| Manque                      | Symptôme                                                                                                                                                                                                                                 |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--experimental-vm-modules` | `SyntaxError: Unexpected token 'export'` dans `jose` — la suite meurt avant le premier test                                                                                                                                              |
| suites en parallèle         | des dizaines d'échecs, quelques rescapés : les suites partagent la base jetable et se tronquent mutuellement, donc un staff semé par l'une n'existe plus quand l'autre l'interroge, et le mur refuse (403 légitime, utilisateur disparu) |

Les deux sont réglés dans le dépôt, à l'endroit qui couvre TOUS les runners :
`maxWorkers: 1` dans `apps/lfd-api/jest.config.cjs`, et le drapeau ESM dans le
gabarit `.run/_template Jest.run.xml` dont hérite toute configuration créée par
clic droit. Rien à faire côté poste — sauf supprimer les configurations Jest
créées avant ce gabarit, qui ne l'ont pas hérité.

### Le harnais e2e

```bash
pnpm dev:infra                                          # racine : Postgres de dev
pnpm --filter lfd-api db:test:setup     # crée + migre lfc_b2b_test
pnpm --filter lfd-api test
```

`test/e2e-harness.ts` boote l'`AppModule` entier (guard global + filtre
d'erreurs de `main.ts`) devant la base jetable, avec le **vrai** client (le même
adaptateur `pg` qu'en production), les vraies migrations et les vraies
contraintes.

- La **seule** frontière doublée est la vérification de signature Auth0 (tenant
  distant + clés privées, et ce n'est pas ce qu'un e2e éprouve). Le double est
  trivial : **le jeton porteur EST le `sub`**, et un jeton préfixé `invalid`
  simule une signature refusée. Tout le reste du cycle d'accès se joue en base.
- `ctx.reset()` tronque les tables **lues dans le catalogue Postgres**, pas une
  liste écrite en dur : un modèle ajouté au schéma est nettoyé automatiquement.
- Si la base manque ou n'est pas migrée, `bootstrapE2e()` échoue **tôt** avec les
  deux commandes à lancer — un e2e ne peut pas passer sans base réelle.
- `test/factories.ts` écrit encore une partie de ses données par Prisma ; son
  en-tête dit lesquelles, et elles basculent sur les factories du domaine dès
  que les entités existent.

**Le PIM a le même harnais** : 34 fichiers `test/pim-*.e2e-spec.ts` (compté le
2026-12-05), sur le vrai Postgres jetable — cycle de vie d'une fiche, allergènes,
révisions, matrice de canaux, atomicité du journal, mur d'accès, localisation,
taux, contextes de vente. Trois autres e2e le traversent depuis le commerce
(`catalog-ingest`, `catalog-parity`, `admin-catalog`).

### Anti-régression

Tout bug corrigé ship avec **un test qui échouait avant le correctif**, nommé
d'après le symptôme et commenté d'une ligne rappelant le bug d'origine. Un
correctif sans test de non-régression n'est pas un correctif.

```ts
/**
 * Régression : le mur `company_id` manquait sur le `count` de la pagination,
 * qui remontait donc le total de TOUTES les companies (fix 2026-07-xx).
 */
it("ne compte que les commandes de la company du demandeur", async () => { … });
```

### Données de test

Construites par les **factories / constructeurs du domaine**, jamais par un
`INSERT` brut ni un `prisma.x.create` qui contournerait les invariants. Une
donnée de test impossible à produire par le domaine est une donnée que la prod ne
verra jamais — le test ne prouve alors rien.

Ne jamais committer de test qui échoue, ni de test `skip` sans TODO daté.

#### 🔴 Aucune date absolue dans une fixture

Une date écrite en dur (`"2026-08-15T09:00:00.000Z"`) dans une donnée de test
est une **bombe à retardement** : le test est vert jusqu'au jour où le calendrier
franchit un seuil, puis rouge sans qu'une ligne de code ait bougé — et on cherche
le bug dans le produit. Le 2026-08-29, `cockpit` et `recompute` sont passées au
rouge d'elles-mêmes : elles semaient une commande au 2026-08-15 et attendaient le
coup `lock_in` ; la fenêtre de momentum (14 jours glissants) l'a laissée sortir
pendant la nuit, et le coup attendu est devenu `win_back`.

**La règle** : une fixture dit une INTENTION relative à maintenant, jamais un
jour du calendrier. Le harnais e2e expose `daysAgo(n)` pour ça.

```ts
// ❌ « le 15 août » — vrai pendant deux semaines, faux ensuite
await seed("order.placed", "u_hot", "2026-08-15T09:00:00.000Z", { … });

// ✅ « il a commandé récemment » — vrai tous les jours
const HOT_LAST_ORDER = daysAgo(5);
await seed("order.placed", "u_hot", HOT_LAST_ORDER, { … });
expect(view).toMatchObject({ lastOrderAt: HOT_LAST_ORDER });
```

Une assertion sur la date vise **la même constante** que la fixture : les deux ne
peuvent alors plus diverger.

**La seule exception**, et elle est étroite : quand les dates sont le SUJET du
test et ne sont comparées qu'**entre elles** — un chevauchement de deux fenêtres
de validité tarifaire, un tri chronologique. Le critère : _le code testé
compare-t-il cette date à l'horloge ?_ Si oui, elle doit être relative. ⚠️ Une
fenêtre de validité écrite en absolu redevient la même bombe dès que le test
vérifie aussi qu'elle est **active maintenant**.

---

## 6. Qualité de code

- **Zéro `any`, zéro `as unknown as T`, zéro `@ts-ignore`, zéro
  `eslint-disable`.** `any` est refusé par ESLint (`no-explicit-any`,
  `no-floating-promises`, `no-unsafe-argument` en `error` dans les backends) ; les
  trois autres par `pnpm gate no-type-escapes`. Directives : zéro, partout.
  `as unknown as` : une dette de deux fichiers de test, comptée et affichée ; un
  fichier hors liste qui en gagne un échoue, un fichier nettoyé qui reste inscrit
  échoue aussi. Un cast compte **plus** dans un test que dans du code de
  production : c'est lui qui laisse un double dériver du port qu'il prétend
  jouer, sans que rien ne rougisse. Si les types résistent, le modèle est faux —
  on corrige le modèle. La dette de départ de ces règles ESLint est nulle ; une
  dette qui apparaît s'inventorie dans
  `documentation/todos/` ; on ne l'étend jamais, et un fichier touché est un
  fichier nettoyé.
- **Petites unités** : fonctions ≲40 lignes, fichiers ≲300 lignes.
- **`readonly` par défaut** sur les champs et les propriétés d'interface ;
  `exactOptionalPropertyTypes` est actif dans tout le monorepo (`{a?: T}` n'est
  pas `{a: T | undefined}` — écrire `?: T | undefined` quand les deux sont voulus).
- **Imports relatifs avec l'extension `.js`** (NodeNext / ESM). Les backends sont
  en `"type": "module"`.
- **Une recherche passe par le moteur commun**, `@lfd/contracts/text-search` : sans
  casse, sans accents, à une faute près, côté écrans comme côté API (demandé par
  Hugo le 2026-12-31). `pnpm gate tolerant-search` refuse toute recherche neuve
  écrite à la main ; l'existant est une dette comptée, qu'on vide en y passant.
- **Pas de nombre magique**, pas de chaîne de statut en dur : constante nommée ou
  enum du domaine.
- Signaler tout code existant qui viole ces règles : le corriger dans le scope ou
  ouvrir une entrée TODO — **jamais prolonger la violation**.

Quand il y a un doute : la solution ennuyeuse, explicite et bien typée gagne
contre la solution astucieuse.

### Versions partagées — le catalogue pnpm, et rien d'autre

Toute dépendance que **plusieurs** paquets utilisent, ou dont un décalage se
paierait au démarrage plutôt qu'à la compilation, vit dans le `catalog:` de
`pnpm-workspace.yaml`. Les `package.json` écrivent `"catalog:"` — jamais une
plage. Un bump se fait alors sur une ligne, une fois, pour tout le dépôt.
`pnpm gate catalog-shared-deps` échoue dès qu'un paquet déclaré par deux
manifestes porte une plage. Pin **exact** dans le catalogue : on adopte une
version, on ne la subit pas.

Deux exceptions, toutes deux volontaires :

- **Les `peerDependencies` restent des plages.** Un pair annonce une
  compatibilité aux consommateurs ; l'épingler exact la transformerait en
  exigence. Les libs (`@lfd/b2b-ui`, `@lfd/catalog-ui`) gardent donc
  `^22.0.0` en pair — mais prennent la version du catalogue en
  `devDependencies`, pour se compiler contre ce que les apps exécutent.
- **Un paquet à consommateur unique n'y va pas** (`helmet`, `stripe`, `jose`,
  `pg`, `@capacitor/*`…). Une entrée pour un seul lecteur n'aligne rien.

Un paquet que `apps/lfd-api/src` importe est dans ses `dependencies`, jamais ses
`devDependencies` : l'image de production ne contient que les premières, et l'API
n'y démarrerait pas (`prod-dependencies`).

**TypeScript reste en 6.x, délibérément.** 7.0 est le port Go et ne ship
aucune API programmatique (annoncée pour 7.1) : `nest build`, ts-jest et les
règles ESLint type-aware appellent tous `createProgram()` et ne tournent pas
dessus. 6.0 est la dernière version JavaScript ; elle refuse déjà ce que 7.0
supprimera (`baseUrl`, `moduleResolution: node10`, `target: es5`,
`downlevelIteration`) et son défaut `types: []` oblige à déclarer les
globales — c'est voulu, pas à contourner avec `ignoreDeprecations`.

---

## 7. Déploiement — contrat minimal

- **Tout backend déployé expose un `GET /health` public** (`@Public()`, sans
  jeton). C'est une **liveness** : elle signale seulement que le process a booté
  et route. Elle sert aux **probes** de l'orchestrateur (Cloudflare Containers) et
  au **canary** de déploiement. Un backend sans `/health` n'est pas déployable.
- La **readiness** (disponibilité DB, dépendances) est un endpoint **distinct**,
  volontairement découplé : un hoquet Postgres ne doit **pas** faire tuer le
  container via la liveness.

Le reste du contrat de déploiement (origine stable, backends sans état,
passerelle et son routage) vit dans
[`documentation/ci-cd/architecture-deploiement.md`](documentation/ci-cd/architecture-deploiement.md).

---

## 8. Documentation et JSDoc — en français

**Tout ce qui s'écrit en prose s'écrit en français** : JSDoc, commentaires,
documentation, messages d'erreur destinés à l'utilisateur, messages de commit.
Le code (identifiants, types, noms de fichiers) reste en anglais.

### Le lexique

Les mots à employer (audit et plan de sortie des noms mixtes dans
[`documentation/langue-du-code.md`](documentation/langue-du-code.md)) — pas
d'`emplacement`, de `tva`, de `palier`, ni de type mixte du genre
`BoutiqueChannels { emporter, surPlace }` :

| Français    | Anglais    | Français        | Anglais     |
| ----------- | ---------- | --------------- | ----------- |
| emplacement | `location` | gabarit         | `template`  |
| taux de TVA | `vatRate`  | conditionnement | `packaging` |
| tarif       | `pricing`  | boutique        | `shop`      |
| palier      | `tier`     | à emporter      | `takeaway`  |
| remise      | `discount` | sur place       | `eatIn`     |
| retrait     | `pickup`   | livraison       | `delivery`  |

🔴 **« Remise » ne désigne QUE la réduction de prix** (décidé le 2026-09-12). Le
geste de tendre la marchandise s'appelle **retrait**, et `handover` en anglais.
Ce mot se paie d'une ambiguïté, **assumée plutôt que subie** :

| Français               | Anglais    | Ce que c'est                                                                    |
| ---------------------- | ---------- | ------------------------------------------------------------------------------- |
| retrait (le **mode**)  | `pickup`   | le client vient chercher, par opposition à la livraison                         |
| retrait (le **geste**) | `handover` | l'instant où la marchandise change de mains — au comptoir **ou** chez le client |

**Du français vers l'anglais, on choisit**, et le contexte tranche sans effort
(un mode d'acheminement n'est pas un instant). De l'anglais vers le français, les
deux se disent « retrait » et personne ne s'y trompe. Un troisième mot français
pour le geste aurait coûté plus cher : il aurait fallu l'apprendre, alors que
« retrait » est déjà ce que dit l'équipe au comptoir. Les dossiers de migration
`*_remise_en_livraison` / `*_remise_au_fournil` ne se renomment pas (voir les
valeurs ci-dessous).

**Les exceptions, écrites plutôt que tues** — une exception nommée ne dérive
pas, une exception tacite si :

- **`mercuriale` reste en français.** Ce n'est ni un `priceList`, ni un
  `catalog`, ni un `quote` : le traduire par approximation ferait perdre ce que
  le mot dit, et le DDD demande de garder la langue du métier quand elle est
  précise.
- **Le front reste en français** dans ses LIBELLÉS : ils s'adressent à des
  humains francophones. Ses identifiants, eux, suivent la règle.
- **Une VALEUR de donnée n'est pas un nom.** Les faits passés `tax_regime.*`
  portent encore leur `tag` (`"tva-5-5"`, cf.
  `packages/contracts/backoffice/src/journal-facts/tax-regime-retired.ts`) : le champ a
  quitté le domaine, la valeur reste celle qui a été écrite. Même règle pour les
  clés d'un `jsonb`, les valeurs d'enum Postgres et les noms de dossiers de
  migration. Les renommer est une **migration**, pas un renommage — et elle se
  fait en trois déploiements (`documentation/ci-cd/pipelines.md`).
- **Les valeurs du journal font exception à l'exception.** Un fait mal nommé ne
  vieillit pas bien : plutôt que d'apprendre deux orthographes à chaque lecteur
  pour toujours, on le renomme par migration de données (ainsi
  `category.tva_changed` → `product_category.vat_changed`, `tax_rate.*` →
  `vat_rate.*`). Réécrire une graphie n'altère ni le fait, ni le sujet, ni la
  charge — c'est une traduction, pas une falsification.

`pnpm gate code-language` tient la ligne : les dossiers drainés échouent au
premier mot français, le reste est compté et affiché à chaque exécution.

### JSDoc

JSDoc obligatoire sur toute **frontière** : classe exportée, méthode publique,
port, value object, type exporté, endpoint, migration non triviale. Le JSDoc
explique **pourquoi**, jamais **quoi** — s'il paraphrase la signature, on
l'enlève. Pas de JSDoc sur les fonctions privées évidentes ; un commentaire de
ligne suffit quand il désamorce une surprise (un port décalé, un contournement,
un ordre d'appel qui compte).

```ts
/**
 * Résout le client local à partir du `sub` Auth0 et construit son `Principal`.
 *
 * La base est **autoritaire** : le token n'atteste que l'identité du sujet, tandis
 * que `company_id`, rôle et statut sont relus en base à chaque requête. Un compte
 * désactivé est donc bloqué immédiatement, sans attendre l'expiration du token,
 * et aucun claim forgé ne peut élargir la portée.
 *
 * @throws {UnknownAccountError} le `sub` n'est rattaché à aucun client.
 * @throws {InactiveAccountError} le compte existe mais n'est pas actif.
 */
```

#### 🔴 Une justification qui parle d'AILLEURS porte sa date

Un commentaire qui affirme un fait sur **du code voisin** — « la fonction X
refuse Y », « aucun appelant ne fait Z », « il y en a trois » — est une
justification, pas une description. Il porte la date à laquelle ce fait a été
**ouvert et vérifié** :

```ts
// `ladderAsRule` n'est appelé par AUCUN lecteur : les quatre appelants
// convertissent chacun (vérifié le 2026-09-08).
```

**C'est le seul commentaire dangereux.** Une phrase fausse qui _décrit_ la
fonction qu'elle surplombe se démasque en la lisant. Une phrase fausse qui
_justifie_ un mécanisme par l'état d'un autre fichier ne se démasque jamais :
elle fait **garder ce mécanisme pour une raison qui n'existe pas**. Exemple : un
JSDoc affirmait qu'une mercuriale « peut être posée en `alter` » pour justifier
un détour par `resolvePrice` ; c'était faux depuis le premier commit, et
personne ne pouvait le voir sans ouvrir un second fichier. La date ne rend pas
la phrase vraie : elle dit **jusqu'où on a regardé**, et donne au lecteur
suivant le droit de ne pas la croire.

⚠️ Réservé aux affirmations **porteuses** — celles qui justifient de garder,
d'écarter ou de dupliquer quelque chose. Dater une description rendrait le
signal illisible.

#### 🔴 Un commentaire dit la règle au présent ; l'histoire est dans git

Décidé par Hugo le 2026-11-10. Un commentaire décrit **ce qui est vrai
aujourd'hui** et **pourquoi**, pas le chemin qui y a mené. « Jusqu'au
2026-09-12 c'était X, corrigé le Y parce que Z » se lit une fois, puis
s'accumule : le code devient un journal de bord, et le lecteur doit trier ce
qui tient encore de ce qui ne tient plus. La même règle vaut pour la
documentation : un plan fini devient une doc d'état au présent.

- **Écrire** : la règle, sa raison, et ce qu'elle empêche. Une décision de
  Hugo se cite par sa date (« décidé par Hugo le 2026-11-10 ») : c'est une
  source, pas une histoire.
- **Ne pas écrire** : l'ancien comportement, la date d'une correction, le
  numéro du lot qui l'a apportée, « ce commentaire disait le contraire ». Le
  message du commit et `git log -p` les gardent.
- **Une exception étroite** : un bug corrigé garde **une ligne** qui nomme le
  symptôme d'origine sur son test de régression (§ 5, « Anti-régression ») — et
  là seulement. Dans le code testé, le commentaire dit la règle.
- **Un renvoi** pointe une doc d'état (`modifier-une-commande.md`, § 2.3),
  jamais un plan, qui disparaîtra ; mieux, le commentaire dit la règle
  lui-même et le renvoi n'est qu'un complément. Plus de deux cent trente
  commentaires ont dû être repointés le jour où des plans finis ont été retirés.
- **La justification datée** (ci-dessus) reste : elle n'est pas une histoire.
- **Un fichier touché est un fichier nettoyé** : un commentaire historique
  qu'on croise en modifiant le code se réécrit au présent dans le même
  commit. Pas de grand ménage d'un bloc : il se fait au fil des chantiers.

### Documentation

- **L'index fait foi** : [`documentation/README.md`](documentation/README.md) liste
  tous les docs, par projet, avec leur **état réel** (implémenté / partiel /
  doc-first). Un doc créé sans sa ligne d'index est un doc que personne ne
  retrouvera ; `doc-orphans` refuse une doc qu'aucune autre ne cite.
- Docs d'architecture et décisions → `documentation/<projet>/` (`b2b/`, `pim/`,
  `pricing/`, `commandes/`, `ops/`, `ci-cd/`…). La racine ne porte que l'index et
  les plans transverses.
- TODO / roadmaps / inventaires de dette → `documentation/todos/`.
  **Exception : un sujet qui a son dossier y garde ses TODO** (`todo-*.md`) —
  `comptabilite/`, et `commandes/` (décidé par Hugo le 2026-09-17), plans
  compris, même quand ils touchent la boutique ; l'annulation y a son
  sous-dossier `annulation/`.
- Un doc technique **ship dans le même commit que le code** qu'il décrit, ou dans
  un commit `docs:` immédiatement suivant. Jamais de doc obsolète : si un
  changement invalide une phrase, on corrige la phrase.
- Diagramme **Mermaid** pour tout flux non trivial (séquence d'auth,
  commande → production, cycle d'onboarding).
- Un doc décrit l'**état réel** du code. Ce qui est décidé mais pas implémenté est
  marqué explicitement comme tel.

---

## 9. Commits

- **Atomiques et conventionnels** : `feat(scope)`, `fix(scope)`, `refactor(scope)`,
  `test(scope)`, `docs(scope)`, `build(scope)`. Un seul sujet par commit — on ne
  regroupe pas des changements sans rapport.
- Le message dit **pourquoi**, en français. Le diff dit déjà quoi.
- **Pousser `dev` est permis sans demander** ; **pousser `main` se demande à
  Hugo à chaque fois**, parce que `main` déploie (décidé par Hugo le
  2026-12-05). Avant de pousser `dev` : le pre-push juge les portes, les
  typechecks et les tests que le diff touche. Un push qui embarque les commits
  d'une autre session en cours se signale à Hugo avant de partir.
- **Un hotfix se reprend dans `dev`** (décidé par Hugo le 2026-12-26) :
  `pnpm tool hotfix` déploie sans CI, puis la promotion de `dev` est refusée tant
  qu'un commit portant `Hotfix-Repris: <sujet>` et un test n'y est pas. Il ne
  bloque jamais un autre hotfix ([`documentation/ops/hotfix.md`](documentation/ops/hotfix.md)).
- Lint sur les fichiers modifiés **avant** de committer.

---

## 9 bis. Les sous-agents — quand les invoquer SANS qu'on le demande

Ils vivent dans `.claude/agents/`. **Rien ne les déclenche tout seul** : un
agent est invoqué par l'assistant, jamais par un hook ni par un événement. Cette
section est donc l'automatisation — la règle qui fait qu'on n'a pas à les
réclamer.

| Agent                            | Déclencheur — invoquer d'office                                                                                                                                        | Ne PAS invoquer                                                                                                                                                               |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`cerberus-le-portier`**        | avant tout commit d'une tranche de travail, et **toujours** avant un push. En tâche de fond, pendant qu'on continue.                                                   | pour une correction d'une ligne dont la porte concernée vient de passer                                                                                                       |
| **`lecteur-de-migrations`**      | dès qu'une migration Prisma est ajoutée, **et** avant toute promotion vers `main`                                                                                      | quand `git diff origin/main -- apps/lfd-api/prisma/migrations` est vide                                                                                                       |
| **`auditeur-de-justifications`** | après une bascule qui change une UNITÉ, un nommage ou une frontière (un champ renommé, un paquet déplacé, un filtre de déploiement touché)                             | sur un diff qui n'ajoute que du code neuf — il n'y a pas encore de justification à périmer                                                                                    |
| **`Explore`**                    | quand la question est « où ça vit » et qu'on ne le sait pas déjà                                                                                                       | quand on connaît le fichier : lire coûte moins qu'un agent                                                                                                                    |
| **`brutus-tester`**              | après une fonctionnalité, **un module par instance et plusieurs en parallèle**                                                                                         | sur du code qui ne porte encore aucun invariant écrit — il n'y aurait rien à éprouver                                                                                         |
| **`sonic-unit-tester`**          | sur du code **feuille** que rien ne traverse — fonction pure, value object, mapper, garde. **Un fichier par instance, par dizaines.**                                  | dès qu'il faudrait un double pour tester : c'est `brutus-tester` qu'il faut                                                                                                   |
| **`batisseur`**                  | une tranche de **backend** dont la conception est déjà tranchée dans un document — un lot par instance                                                                 | tant que le plan n'existe pas : il bâtit, il ne conçoit pas                                                                                                                   |
| **`pablo`**                      | la même chose côté **Angular** — fold-ng d'abord, et il sait que `tsc` ne voit pas les gabarits                                                                        | pour du backend : les conventions n'ont rien à voir                                                                                                                           |
| **`vitruve`**                    | un plan qui touche **l'argent**, une **migration de données**, une **frontière de sécurité**, ou qui finira dans un **runbook** — AVANT Hugo, voir la règle ci-dessous | sur les autres plans : on vérifie soi-même ses affirmations, c'est moins cher. Ni sur un plan d'une tranche déjà bâtie : il contredit une conception, il n'audite pas du code |

Le dixième, `lfd-worker`, est le seul qui commite.

### La règle qui rend `cerberus-le-portier` non négociable

**Ne jamais écrire « c'est vert » sur la foi d'une partie des vérifications.**
Avant de conclure : les suites ciblées des modules touchés — **`packages/**`
compris quand un paquet bouge**, car les tests d'une app ne les couvrent pas
(le 2026-08-31, une fixture de `@lfd/b2b-ui` portait un prix en centimes dans un
champ devenu millicentimes : la CI l'a vu, les trois déploiements se sont
arrêtés) —, les e2e ciblées, une chaîne à la fois, `pnpm lint:gates` et les
typechecks.

**Jamais `pnpm test` à la racine** (décidé par Hugo le 2026-11-30) : il lance
toutes les e2e, prend très longtemps et partage les bases e2e avec les autres
sessions. La CI passe la batterie complète.

Corollaire : un succès **mis en cache par turbo** ne prouve rien. Chercher
`cache miss, executing` sur le paquet touché avant de conclure.

### Un échec de CI demande une porte

À chaque échec de CI, la question est **« quelle porte, ou quel test au
pre-push, l'aurait vu avant le push ? »**, et la réponse se bâtit dans le même
chantier quand elle existe. `pnpm tool ci:failures [N]` rend les N derniers
échecs avec le job, l'étape et les lignes qui disent l'erreur. Une règle qu'une
spec tient seule ne se découvre qu'en CI ; une porte la montre à l'écriture (le
relevé du 2026-12-05 a donné quatre portes pour une quinzaine de runs sur
trente).

### Paralléliser, et pourquoi ça décharge

Un sous-agent travaille dans **son propre contexte** : ce qu'il lit ne coûte
rien à l'orchestrateur, qui ne paie que le rapport final. Donc :

- **la taille du rapport est le seul levier** — d'où le format court imposé à
  chacun, et l'interdiction de recracher les fichiers lus ;
- **plusieurs instances se lancent dans UN SEUL message**, pas l'une après
  l'autre. `brutus-tester` est fait pour ça : un module par instance, et deux
  instances n'écrivent jamais dans les mêmes fichiers.

Aucun ne commite, sauf `lfd-worker` : des agents parallèles se disputeraient
l'index git — ils écrivent, quelqu'un d'autre commite.

### Quand `vitruve` est obligatoire, et quand il coûte plus qu'il ne rend

**Un plan ne se soumet pas à Hugo avant d'avoir été contredit — quand se
tromper coûte cher.** Un contradicteur coûte quelques minutes et un aller-retour
de lecture à chaque document ; sur un plan court qui décrit un mécanisme qu'on
vient d'écrire, il rend les objections qu'on aurait trouvées en vérifiant ses
propres affirmations. Le prix se paie tous les jours ; le gain est concentré sur
quelques documents.

**`vitruve` d'office** dès qu'une des quatre est vraie :

- le plan touche à **l'argent** — prix, TVA, prélèvement, facturation ;
- il porte une **migration de données** — une bascule, un renommage de valeur,
  une colonne resserrée ;
- il déplace une **frontière de sécurité** — le mur tenant, la résolution
  d'accès, un périmètre de permissions ;
- une de ses phrases finira dans un **runbook**, c'est-à-dire à l'endroit qu'on
  lit sous pression.

**Sinon, la vérification remplace la contradiction.** Avant de soumettre, on
rouvre chaque affirmation que le plan fait de l'existant — un compte, un nom de
fichier, une convention supposée tenue — et on la confronte au dépôt. Le
2026-08-31, le plan du « référentiel allergènes » portait en une journée un
compte faux recopié d'un commentaire périmé (29 codes au lieu de 30), du SQL qui
ne compilait pas (`$` au lieu de `$$`), un verrou troué par la sémantique de
`NULL` (`<>` sur une colonne nullable), une promesse d'immuabilité que son
propre mécanisme ne tenait pas (`archived_at`), et une justification d'ordre de
démontage fausse. **Cinq des six se voyaient en ouvrant un fichier** ; trouvées
après validation humaine, chacune a coûté un aller-retour, et deux ont failli
être écrites dans un runbook. L'artefact le plus faible d'un chantier est le
plan, qui tire son autorité d'une description de l'existant faite de mémoire :
c'est la mémoire qu'il faut supprimer, pas nécessairement le contradicteur.

Quand `vitruve` tourne, ce qu'il rend n'est pas à masquer : ses objections
`BLOQUANT` et `SÉRIEUX` se remontent à Hugo **avec** le plan — corrigées, ou
assumées et dites.

⚠️ Le critère n'est pas « le plan est court » ni « je le sens bien ». C'est la
liste des quatre. Un plan d'une page sur le prélèvement y passe ; un plan de dix
pages sur un écran de configuration n'y passe pas.

### Ce que `cerberus-le-portier` ne remplace pas

Le hook `.githooks/pre-push` tourne de toute façon, et il est plus rapide que
lui sur ce qu'il couvre : les portes, les typechecks et les tests que le diff
touche. Le Cerbère ajoute ce que le hook laisse **volontairement** à la CI — les
suites complètes, l'ESLint type-aware, le build AOT — parce que les mettre au
push ferait ce que le `pre-commit` refuse : un geste trop lent finit contourné.
Les deux se complètent : le hook interdit, Cerbère informe.

---

## 10. Commandes utiles

**Les portes.** Une porte est un script qui lit le dépôt et refuse ce qu'une
règle interdit ; c'est elle qui rend une règle de ce document opposable. Le
catalogue est `lint/lint-backend.json` (la règle, la doc qui la fonde, ce
qu'elle lit) ; `pnpm gate --list` le montre, et
[`documentation/outillage/les-portes.md`](documentation/outillage/les-portes.md)
les range par famille et dit pourquoi chacune existe. Elles tournent après
chaque écriture de Claude (hook `lint/claude-hook.mjs`, en arrière-plan, celles
qui lisent le fichier écrit : une porte rouge réveille Claude, et le hook `Stop`
l'empêche de conclure tant que la dernière passe est rouge), au `pre-push`
(toutes, avec les typechecks et les tests que le diff touche) et en CI. Une porte neuve s'ajoute au catalogue et au compte
ci-dessous : le lanceur `lint/run.mjs` refuse de tourner si ce compte ne dit
plus la liste.

**Poste neuf — les prérequis, à installer une fois avant `pnpm install` :**
Node et pnpm (versions du `package.json` racine), Docker (Postgres de dev,
`pnpm dev:infra`), et **uv** (installe graphify et son Python, § 10 bis) :

```bash
brew install uv          # ou : curl -LsSf https://astral.sh/uv/install.sh | sh
```

Pas besoin d'installer Python : uv télécharge celui que graphify demande.
Sans uv, `pnpm install` réussit quand même et dit la commande à lancer.
Facultatif : Obsidian (`brew install --cask obsidian`), puis `pnpm docs`
ouvre la documentation comme coffre.

```bash
pnpm dev:infra          # Postgres de dev (localhost:5433) — requis pour les e2e
pnpm dev:infra:down     # arrêt, données conservées
pnpm tool dev:infra:nuke  # arrêt + destruction du volume
pnpm tool dev:map:refresh # refabrique graphe OSRM + tuiles (dev:infra les fait une fois)

pnpm --filter lfd-api dev        # Nest en watch
pnpm --filter lfd-api lint
pnpm --filter lfd-api test
pnpm --filter lfd-api exec tsc --noEmit
pnpm --filter lfd-api dev:typecheck  # les SPECS, en watch — nest ne les compile pas
pnpm --filter lfd-api db:migrate  # / db:deploy, db:seed, db:studio
pnpm --filter lfd-api db:test:setup  # base jetable des e2e
pnpm --filter lfd-api seed:pim       # catalogue rejoué PAR LE BUS (cible locale only)
                                     #   SEED_PIM_SYNTHETIC_SHEETS=1 → allergènes INVENTÉS
                                     #   SEED_PIM_PUBLISH_ALL=1      → tout ce qui est publiable

pnpm lint               # turbo, toutes les apps
pnpm test
pnpm build
pnpm lint:gates         # les 105 portes du dépôt, toutes, et un résumé à la fin
pnpm gate <nom>         # une porte (pnpm gate --list : la liste, avec ce qu'elle tient)
pnpm lint:watch         # relance les portes dont un fichier lu change
pnpm tool               # les outils occasionnels (digests, carte, axe…) ; pnpm tool <nom>
```

Configurations WebStorm en un clic : `.run/`.

---

## 10 bis. Le graphe du dépôt — graphify

**Installé tout seul** : le `prepare` de `pnpm install` lance
`dev-toolbox/graphify/install-graphify.mjs`, qui installe `graphifyy` à la
version épinglée (`dev-toolbox/graphify/graphify-version.mjs`, `uv tool`,
hors du dépôt) et construit le premier graphe. Les hooks `post-commit`,
`post-merge`, `post-checkout` le rafraîchissent, détachés : un geste git
n'attend jamais. Rien en CI ; `LFD_SKIP_GRAPHIFY=1` pour s'en passer. Le
graphe vit dans `graphify-out/`, local, jamais commité. Doc :
[`documentation/outillage/graphify.md`](documentation/outillage/graphify.md).

**Quand s'en servir — d'office, avant `Explore` et avant un grep large :**

```bash
graphify explain "CollectionBatch"         # D'ABORD : un symbole, qui l'appelle, qui le teste, quelle doc le cite
graphify path "OrderCollection" "Invoice"  # le chemin entre deux symboles
graphify query "…"                          # EN DERNIER : recherche par mots, faible ici
```

**Par un NOM de symbole, pas par une question.** `explain "missedClosures"` rend
en ~4 s le fichier, sa ligne, son appelant, ses tests et les sections de plan
qui le citent ; `query` sur la même question en français part de mots et rate le
fichier — le code est en anglais, la prose en français. Chaque appel coûte ~4 s
(le graphe pèse ~100 Mo) : pour un nom exact déjà connu, un grep reste plus
rapide. Le rapport `GRAPH_REPORT` de `graphify-out/` montre les nœuds centraux et
les liens inattendus entre groupes — un lien qui traverse deux blocs est
exactement le couplage que la matrice du § 3 interdit.

🔴 **Le graphe ORIENTE, il ne PROUVE pas.** Il ne voit que le code au dernier
rafraîchissement, et pas le sens d'un commentaire. Une affirmation sur le code se
vérifie en **ouvrant le fichier** : un graphe en retard d'un commit dit
« absent » avec aplomb, comme un grep vide. Une absence dans le graphe n'est
jamais une absence dans le dépôt.
