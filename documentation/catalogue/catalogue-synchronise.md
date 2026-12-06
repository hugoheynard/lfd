# Le catalogue synchronisé — le référentiel publie, la plateforme s'abonne

> 🟡 **Doc d'état, écrite le 2026-10-16 en ouvrant le code.** Chaque
> affirmation porteuse cite son fichier et sa ligne, vérifiés ce jour-là. Elle
> remplace six documents qui décrivaient surtout l'ancien monde — push d'un
> instantané, prix décidé sur la plateforme, publication par canal (liste en
> fin de document).
>
> **Bâti et commité** : lots 1, 2a, 2b, 3, P, S, D du plan qui fait
> foi, [`plan-catalogue-synchronise-par-audience.md`](plan-catalogue-synchronise-par-audience.md).
> 2b4 — l'ouverture en production — fait les 2026-10-16/17 ; les
> interrupteurs sont retirés du code par X1 du plan « sans interrupteurs »
> (fini le 2026-10-17, fondu au §6), puis le
> push, la réception, les versions, la parité, la santé et la surcharge des
> opérations par X2 (2026-10-17, §6), puis les opérations du référentiel, le
> lien au canal par fiche et l'édition de la matrice des canaux par X4
> (2026-10-17, §6), puis les contextes de vente des révisions (`81b192e59`).
> **Relue le 2026-10-17 pour X5** : chaque fichier cité rouvert, les lignes
> recalées ; la validation par ligne et les écritures de lot y sont ajoutées
> (§4). Les tables restées en base sont listées dans
> [`tables-mortes.md`](tables-mortes.md).
> **Pas bâti** : W, 4, et ce qui reste du lot 5 (§9).

## En une phrase

Chaque écriture du catalogue dans le référentiel écrit, **dans sa propre
transaction**, l'instantané complet de la fiche (ou de la famille) dans la
boîte d'envoi ; la plateforme s'y abonne par un `@DurableHandler` et ne
l'applique que s'il est **plus récent** que ce qu'elle tient. Personne ne
pousse plus rien : le push est retiré du code depuis X2 (§6).

## 1. Le flux d'une écriture de fiche

```mermaid
sequenceDiagram
    autonumber
    actor Staff as Staff (fiche)
    participant H as Handler du référentiel
    participant E as CatalogEmitter (canal b2b-platform)
    participant DB as pim.product + séquence
    participant O as Boîte d'envoi (outbox)
    participant R as Relais
    participant S as OnCatalogProductChangedHandler
    participant P as public.catalog_entries / catalog_items

    Staff->>H: enregistrer (identité, prix, allergènes, audience…)
    H->>DB: uow.run — save(agrégat) + journal
    H->>E: emitProducts([id]) — dernière instruction
    E->>DB: SELECT … FOR UPDATE (ids triés)
    E->>DB: relit et projette l'instantané (gaps, audience effective)
    E->>DB: nextval(pim.catalog_publication_seq)
    E->>O: publish(pim.catalog_product_changed, seq)
    Note over H,O: COMMIT — un rollback emporte le fait avec le geste
    R->>S: livraison au moins une fois, après validation
    S->>P: ensureFamily (jamais une mise à jour)
    S->>P: upsert entrée WHERE applied_seq < seq
    alt fait plus ancien ou rejoué
        P-->>S: 0 ligne — rien d'autre ne s'écrit
    else plus récent
        S->>P: met en vente les déclinaisons complètes
        S->>P: retire les autres SKU de la fiche
        S->>P: redescend les limites de commande
    end
    Note over P: servedTo(article, lecteur) décide ce que voit un pro ou un particulier
```

## 2. Le référentiel publie

### Le port et son implémentation

Le catalogue **déclare** `CatalogEmitter` (`apps/lfd-api/src/pim/shared/catalog-emitter.ts:21`) :
il dit « cette fiche a changé », jamais « envoie-la à la plateforme ». Le
canal `pim/channels/b2b-platform/` l'implémente
(`apps/lfd-api/src/pim/channels/b2b-platform/products/catalog-facts.emitter.ts:24`)
et le branche par un module global
(`apps/lfd-api/src/pim/channels/b2b-platform/catalog-facts.module.ts:46-53`) —
global parce que le canal importe le catalogue, jamais l'inverse.

Le contrat (`catalog-emitter.ts:10-17`) :

- appelé en **dernière instruction** du `uow.run` du geste. L'instantané
  n'est pas pris dans l'agrégat en mémoire : il est **relu en base** sous
  verrou, satellites compris (allergènes, rédactionnel, visuels), qui ne
  passent pas par `save` ;
- il est **toujours ouvert** depuis X1 : plus aucun interrupteur ne le
  ferme (`catalog-facts.emitter.ts:19-21`) ;
- il lève hors d'une unité de travail : un fait sans transaction
  survivrait à une écriture annulée (`apps/lfd-api/src/platform/outbox/durable-publisher.ts:12-13`).

Au 2026-10-17, **33 fichiers** (hors tests) du référentiel appellent `emitter.emitProducts`
ou `emitter.emitCategories` — toutes les écritures de fiche et de famille
(par exemple `apps/lfd-api/src/pim/catalogue/product/lifecycle/create-product.ts:172`,
`apps/lfd-api/src/pim/catalogue/product/lifecycle/update-product-identity.ts:102`,
`apps/lfd-api/src/pim/catalogue/product/lifecycle/activate-product.ts:65`).

### Verrou, puis numéro

L'ordre est la garantie (`catalog-facts.emitter.ts:34-50`) :

1. `SELECT id … ORDER BY id FOR UPDATE` sur les fiches visées, triées et sans
   doublon — le seul ordre de verrou du mécanisme
   (`apps/lfd-api/src/pim/channels/b2b-platform/infrastructure/prisma-publication-sequence.ts:19-26`) ;
2. relecture et projection ;
3. un numéro par fait, tiré de `pim.catalog_publication_seq`
   (`prisma-publication-sequence.ts:46-53`, séquence posée par la migration
   `20261015200000_le_numero_de_publication`).

Deux enregistrements simultanés de la même fiche passent l'un après l'autre ;
celui qui porte le plus grand `seq` a été relu **après** l'écriture de
l'autre. Sans séquence, la transaction est annulée avec un message qui dit
d'appliquer les migrations (`prisma-publication-sequence.ts:57-65`).

### Les trois faits

| Fait                           | Clé                                       | Porte                                                                                                                                                                   |
| ------------------------------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pim.catalog_product_changed`  | `…:<productId>:<seq>`                     | `status`, `audience` effective, `audienceInherited`, la fiche, ses déclinaisons **complètes**, `gaps` des autres, sa famille ; les traductions (ci-dessous)             |
| `pim.catalog_category_changed` | `…:<categoryId>:<seq>`                    | la famille : nom (et ses traductions), parent, position, taux, `audience`, `archived`                                                                                   |
| `pim.catalog_rules_changed`    | (règles globales, un numéro par émission) | l'échelle entière des limites de commande, relue en base sous verrou consultatif (`apps/lfd-api/src/pim/channels/b2b-platform/products/catalog-rules.emitter.ts:35-45`) |

Formes : `apps/lfd-api/src/pim/channels/b2b-platform/products/catalog-product-changed.fact.ts:25-41`,
`apps/lfd-api/src/pim/channels/b2b-platform/products/catalog-category-changed.fact.ts:20-32`.
Elles reprennent les schémas du fil du push (`@lfd/catalog-sync`) : un article
émis et un article poussé se valident par les mêmes règles. Deux écarts
voulus : zéro déclinaison est admis (une fiche inactive s'émet quand même), et
la fiche porte statut, audience, manques et famille.

**Les traductions** (lot des langues, 2026-10-18 —
[`vitrine.md`](../webhooks/vitrine.md) §5) : le
français reste dans `name` et `note` ; à côté, `nameTranslations` sur chaque
déclinaison et sur la famille, `noteTranslations` sur la fiche, `{ en?, it? }`
(`apps/lfd-api/src/pim/channels/b2b-platform/products/translations.ts:24`).
Un fait émis avant le lot n'en porte pas : le champ se lit `null`, « on ne
sait pas » (`translations.ts:47`), et le fait reste lisible.

Ce qu'un fait **n'est pas** :

- **un diff** — c'est l'instantané complet ; il se rejoue seul, et le plus
  récent gagne (`catalog-product-changed.fact.ts:48-50`) ;
- **une entrée de journal** — le référentiel trace déjà la décision
  (`product.*`) ; le fait en est la conséquence (`:49-50`) ;
- **le porteur des règles globales** — une limite de commande change en une
  ligne ; la recopier sur chaque fiche ferait réémettre tout le catalogue
  pour une décision qui tient en une ligne (`:52-54`). C'est la leçon de la
  v7 du fil : une règle globale recopiée sur N articles était indescriptible
  par un diff qui compare des SKU (« 0 changement » annoncé pour une
  fermeture avancée de deux heures). Les **règles** traversent, la
  plateforme descend l'échelle elle-même avec la même implémentation
  (`@lfd/catalog-sync`).

Les faits vivent **dans le canal**, pas dans le catalogue : un fait qu'un autre
bloc consomme fait partie de la surface publiée, au même titre qu'un port
(`catalog-product-changed.fact.ts:61-65`). `pim → b2b` reste interdit ; la
plateforme écoute un fait du canal.

### La projection : ce qui est complet part, le reste est nommé

`projectProductFact` (`apps/lfd-api/src/pim/channels/b2b-platform/products/catalog-facts.ts:152-189`)
écarte les déclinaisons arrêtées, et range chaque déclinaison incomplète dans
`gaps` avec ce qui lui manque, **au lieu de l'écarter en silence** comme le
push. Les clés de manque (`apps/lfd-api/src/pim/catalogue/product/domain/services/variant-completeness.ts:8-22`) :
`price`, `allergens`, `pro_price`, `vat:<contexte>`. Ce n'est
plus la matrice des canaux qui filtre : c'est l'audience. (`pro_price_rule`,
« rapport pro non réglé », n'est plus calculé depuis le 2026-10-27 — lot R3 de
[`saisir-un-prix.md`](../pricing/saisie/saisir-un-prix.md) ;
l'écran garde son libellé pour les manques publiés avant.)

### La réémission

`CatalogReemission` (`apps/lfd-api/src/pim/shared/catalog-reemission.ts:22`)
réémet plusieurs fiches **hors** de la transaction du geste, une transaction
par fiche : un geste qui change le prix ou le taux de cent fiches ne doit pas
verrouiller le catalogue entier. Elle est appelée **après** le `uow.run`, et
une fiche en échec est journalisée et listée sans faire échouer le geste,
déjà validé (`apps/lfd-api/src/pim/channels/b2b-platform/products/catalog-reemission.service.ts:72-91`).

| Déclencheur                                          | Appel                                                                                                                                                               |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| audience, taux d'une famille                         | `productsOfCategories` (`apps/lfd-api/src/pim/catalogue/category/application/set-category-audience.ts:50`, `set-category-vat.ts:57`)                                |
| modifier, archiver ou restaurer un taux de TVA       | `everything` (`apps/lfd-api/src/pim/reference/vat-rates/application/update-vat-rate.ts:51`, `archive-vat-rate.ts:52`, `restore-vat-rate.ts:41`)                     |
| modifier, archiver ou restaurer un contexte de vente | `everything` (`apps/lfd-api/src/pim/reference/sales-contexts/application/update-sales-context.ts:60`, `archive-sales-context.ts:56`, `restore-sales-context.ts:44`) |
| le référentiel d'allergènes (7 gestes)               | `everything` (par exemple `apps/lfd-api/src/pim/reference/allergens/application/revise-allergen-entry.ts:74`)                                                       |
| `POST /pim/channels/b2b/reemit` — une fiche, ou tout | `apps/lfd-api/src/pim/channels/b2b-platform/http/reemit.controller.ts`                                                                                              |

(La méthode et le rapport du prix pro réémettaient tout ; ils sont retirés le
2026-10-27, lot R3.)

« Tout » émet les familles d'abord, puis les fiches, puis les règles en
dernier : c'est le fait d'une fiche qui apprend à la plateforme l'identifiant
de déclinaison qu'une règle de ce rang vise (`catalog-reemission.service.ts`).
Une famille en échec arrête tout avant la première fiche
(`FamilyReemissionFailedError`) ; les règles en échec arrêtent tout après les
fiches (`RulesReemissionFailedError`).

#### Un travail suivi (2026-10-18)

La réémission demandée par le personnel est un **travail** : `POST` rend
`202` et l'identifiant tout de suite, la réémission tourne en arrière-plan
dans le processus (`BackgroundWork.detach`, hors du contexte de la requête :
l'heure de fin est celle du mur, pas l'instant gelé du lancement), et son
compte rendu s'écrit **fiche par fiche** dans `pim.catalog_reemission_job`
(migration `20261018090000_la_reemission_suivie`).

```mermaid
sequenceDiagram
  participant E as Écran / agent
  participant C as B2bReemitController
  participant S as StartCatalogReemissionHandler
  participant R as CatalogReemissionRunner
  participant T as pim.catalog_reemission_job
  E->>C: POST /reemit { productId? }
  C->>S: StartCatalogReemissionCommand
  S->>T: running (404 fiche inconnue, 409 si un « tout » tourne)
  S-->>E: 202 { id }
  S-)R: detach(run)
  loop chaque fiche
    R->>T: tentées / réussies / échec nommé
  end
  R->>T: done, ou failed + erreur
  E->>C: GET /reemit/:id (toutes les 1,5 s)
  C-->>E: compte rendu
```

- **Lectures** : `GET /pim/channels/b2b/reemit/latest` (`{ job: null }` s'il
  n'y en a jamais eu) et `GET /pim/channels/b2b/reemit/:id` (404 inconnu),
  sous `pim_channels:read`.
- **Un seul « tout » à la fois** : refus `catalogue.reemission.already_running`
  (409), tenu par la garde du lanceur **et** par l'index partiel
  `catalog_reemission_job_one_running_all` pour deux clics simultanés. Une
  fiche seule part même pendant un « tout ».
- **Le compte rendu** : `done` = chaque fiche a été tentée, les échecs sont
  nommés (`failures` : identifiant, nom source, raison) ; `failed` = arrêté
  en route, `error` dit pourquoi, les comptes gardent ce qui est parti.
- **Au démarrage**, un travail resté `running` passe `failed` avec la raison
  « Interrompu par un redémarrage du serveur avant la fin… »
  (`ReemissionRecoveryOnBoot`) : rien ne le finira, et il bloquerait le
  prochain « tout ».
- `started_by` est l'id de la fiche staff, au registre RGPD.

**Les écrans** : « Tout réémettre » sur la **Vue d'ensemble** du référentiel
(`/pim/catalogue`) depuis le 2026-10-28 — la page « Intégrations », qui ne
portait plus qu'un canal interne et ce panneau, est retirée, et ses anciennes
adresses (`/pim/integration`, « Publication ») y mènent ; « Réémettre » dans le
rail « Publication » de **la fiche**. Les deux suivent le travail jusqu'à son
issue et affichent tentées, réussies, échecs nommés (chacun mène à sa fiche).
Visibles seulement avec `pim_channels:write`
(`apps/lfd-backoffice-frontend/src/app/pim/catalogue-overview/reemission/`). C'est
le **filet** : un fait perdu laisse une fiche en retard, « Catalogue publié »
le montre, la réémission le répare.

Les **déclencheurs automatiques** du tableau ci-dessus (taux, contextes,
allergènes, prix pro) appellent toujours `CatalogReemission` directement,
après leur geste : ils ne créent pas de travail suivi.

## 3. Le transport durable

Les faits passent par la boîte d'envoi (`apps/lfd-api/src/platform/outbox/`,
plan [`../journalisation/plan-boite-d-envoi.md`](../journalisation/plan-boite-d-envoi.md)) :
écrits dans la transaction ambiante par `DurablePublisher`
(`apps/lfd-api/src/platform/outbox/durable-publisher.ts:15`), livrés par le
relais **après** la validation, au moins une fois, à chaque abonné déclaré par
`@DurableHandler` (`apps/lfd-api/src/platform/outbox/durable-handler.ts:32`).
La garde du relais fait qu'un abonné n'agit qu'une fois par fait, et il tourne
dans l'unité de travail qu'elle ouvre (`durable-handler.ts:17-19`).

C'est le transport qu'impose la matrice entre deux blocs
(`lint:durable-cross-block`) : un abonné sur le bus en mémoire perdrait un
fait au redémarrage, et les deux blocs divergeraient sans que personne le sache.

Un fait illisible **lève** : la livraison se rejoue, puis passe en lettre
morte, visible sur la carte de santé (`apps/lfd-api/src/pim/channels/b2b-platform/products/catalog-category-changed.fact.ts:79-95`).
L'avaler ferait enregistrer comme appliqué un fait qui ne l'a pas été.

## 4. La plateforme s'abonne

Trois abonnés, dans `apps/lfd-api/src/lafoliecoffee/catalog/application/handlers/` :

| Abonné (nom stable)                | Fait                           | Fichier                                     |
| ---------------------------------- | ------------------------------ | ------------------------------------------- |
| `catalog.project-catalog-product`  | `pim.catalog_product_changed`  | `on-catalog-product-changed.handler.ts:54`  |
| `catalog.project-catalog-category` | `pim.catalog_category_changed` | `on-catalog-category-changed.handler.ts:35` |
| (règles)                           | `pim.catalog_rules_changed`    | `on-catalog-rules-changed.handler.ts:32`    |

### Une fiche reçue

`OnCatalogProductChangedHandler.handle`
(`apps/lfd-api/src/lafoliecoffee/catalog/application/handlers/on-catalog-product-changed.handler.ts:61-78`),
dans la transaction de la livraison :

1. **la famille** est créée si la plateforme ne la connaît pas —
   `ON CONFLICT DO NOTHING`, jamais une mise à jour : la fiche peut arriver
   avant le fait de sa famille, et seul celui-ci la met à jour sous son
   numéro (`apps/lfd-api/src/lafoliecoffee/catalog/infrastructure/prisma-catalog-product-facts.projection.ts:76-96`) ;
2. **l'entrée** `catalog_entries` s'écrit par un `INSERT … ON CONFLICT DO
UPDATE … WHERE applied_seq < EXCLUDED.applied_seq`
   (`prisma-catalog-product-facts.projection.ts:48-74`). La ligne est
   verrouillée par l'`ON CONFLICT` : deux livraisons de la même fiche passent
   l'une après l'autre. **Zéro ligne écrite, et rien d'autre ne s'écrit** — un
   fait ancien rejoué, ou livré deux fois, est inerte ;
3. les déclinaisons complètes d'une fiche active sont **mises en vente**
   (`catalog_items`, upsert par SKU). Une ligne **neuve** naît « à valider »
   pour chaque audience qu'elle sert ; une ligne existante n'y repasse jamais,
   ni sur une modification ni sur un élargissement d'audience
   (`putOnSale`, `prisma-catalog-product-facts.projection.ts:98-135`). **Un
   seul upsert pour toutes les déclinaisons** de la fiche, en SQL
   (`apps/lfd-api/src/lafoliecoffee/catalog/infrastructure/catalog-item-upsert.ts`) :
   une instruction par article allongeait la transaction de la livraison
   avec la taille de la fiche (P2028, `ee8ba0e75`, 2026-10-17) ;
4. **tout autre SKU de la fiche** encore en vente est retiré — fiche inactive
   ou archivée, déclinaison devenue incomplète, SKU renommé — par un
   `updateMany` conditionné sur `STILL_SOLD` (`withdrawOthers`, `:137-146`). Retiré, pas
   supprimé : la ligne reste ;
5. les limites de commande des articles de la fiche sont redescendues de
   l'échelle reçue.

Le prix reçu est tracé dans `catalog_price_history` par la règle partagée —
le prix du référentiel seul, en une écriture par lot (`tracePrices`, `:149-168`).

🔴 **Le récepteur n'écrit jamais `catalog_item_overrides`**
(`prisma-catalog-product-facts.projection.ts:25-28`) et ne passe pas par
`saveMany`, qui supprimerait une décision quand l'agrégat n'en porte plus. Un
fait réécrit les colonnes reçues du référentiel, rien d'autre. C'est la
décision de structure la plus ancienne du catalogue, et elle tient toujours :
**le reçu et le décidé ne partagent pas leurs colonnes.** Si le reçu écrasait
une décision, le fait suivant n'aurait que deux issues, toutes deux fausses —
écraser le travail du commerce, ou refuser de s'appliquer.

### Une famille reçue

`OnCatalogCategoryChangedHandler` (`on-catalog-category-changed.handler.ts:42-51`)
applique sous `catalog_categories.applied_seq`. Une famille archivée au
référentiel n'est jamais supprimée : elle pose `withdrawn_at` ; ses articles
sortent de la vente par les faits de leurs fiches. Appliquée, elle fait
redescendre les limites de **tous** les articles — un déplacement de famille
change la lignée de ses descendantes.

### Le rayon est la famille

Il n'y a pas de table de rayons dans le code : **une famille livrée est un
rayon**, sans déploiement. `CatalogFamily`
(`lafoliecoffee/catalog/domain/catalog-family.ts`) prend son `id`, son `name`
et sa `position` dans `catalog_categories`. Une portée « famille » (règle de
prix, limite, palier, engagement, heure limite) porte l'**id PIM** de la
famille et suit son **chemin** (`path`, de la plus proche à la plus
lointaine, la même lignée que `categoryPathOf`) : une décision posée sur une
famille vaut pour ses sous-familles, et la plus proche l'emporte.

Les anciens codes de rayon (`viennoiserie`…) ne se lisent plus que pour le
passé immuable — sujets du journal tarifaire, traces figées des lignes de
commande — par `legacy-shelf-codes.ts`, leur seul lecteur, qui ne grandit
plus. `lint:no-shelf-literals` (`dev-toolbox/gates/no-shelf-literals.mjs`)
refuse le retour d'un code de rayon écrit dans le commerce. Une famille
inconnue ne met plus le catalogue en erreur
(`apps/lfd-api/test/catalog-unknown-family.e2e-spec.ts`).

### Les langues reçues, et la vue publique (2026-10-18)

Le récepteur range les traductions dans trois colonnes `jsonb` nullables —
`catalog_items.name_translations`, `note_translations`,
`catalog_categories.name_translations` (migration additive
`20261018220000_les_langues_du_catalogue`) —, réécrites à chaque fait
(`prisma-catalog-product-facts.projection.ts:84`, `:115-116` ;
`prisma-catalog-family-facts.projection.ts:26`). `NULL` = pas encore reçues :
une ligne d'avant le lot sert le français jusqu'à une réémission.

`GET /shop/catalogue?lang=fr|en|it` (`fr` par défaut, autre valeur refusée
en 400) rend `name`, `note` et le nom des rayons dans la langue demandée, en
français texte par texte quand rien n'est traduit
(`apps/lfd-api/src/lafoliecoffee/catalog/domain/catalog-translations.ts:33-52`,
`application/shop-catalogue-view.ts:98`). La forme de la vue ne change pas
avec la langue ; les opérations portent déjà leurs trois langues. La route
reconnue (`/shop/catalogue/mine`) sert le français.

Chaque article de la vue porte aussi son **audience**
(`ShopItemView.audience`, `packages/contracts/shared/src/shop-catalogue.ts:194`) :
`public` ou `both` sur la route publique, `pro` possible sur la route
reconnue.

### `servedTo` — la règle unique de ce qui est servi

`servedTo(item, viewer)` (`apps/lfd-api/src/lafoliecoffee/catalog/domain/served-to.ts:46-54`)
exige deux choses : l'audience de l'article contient celle du lecteur
(décision de **gamme**, prise au référentiel), **et** la plateforme ne l'a ni
masqué pour lui ni laissé en attente de validation (décision **locale**). Le
masquage ne fait donc que retirer : montrer aux pros un article que le
référentiel dit `public` est impossible depuis la plateforme. Une audience
`null` (jamais reçue par un fait) se lit `both` — ce que faisait tout article
avant l'audience.

Elle remplace quatre lectures directes du masquage — le rayon, la fiche et le
lot de SKU (donc la commande), l'éditeur de vitrine, l'export
(`served-to.ts:41-44`). Une seule écriture, sans quoi un jour l'un des quatre
vendrait ce que les autres cachent.

### Ce que la plateforme décide encore, et ce qu'elle ne décide plus

| Décide encore                                                                                                                                                                                                                                                     | Route                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **masquer** un article pour une audience, ou l'y remettre — refusé hors de l'audience du référentiel (`MaskingOutsideAudienceError`, `apps/lfd-api/src/lafoliecoffee/catalog/domain/entities/catalog-item.ts:605-611`)                                            | `PUT admin/catalog/:sku/masking` (`apps/lfd-api/src/lafoliecoffee/catalog/http/admin-catalog.controller.ts:155`) |
| **mettre en avant** un article **pour une audience** (2026-10-18) — refusé hors de l'audience du référentiel (`FeaturingOutsideAudienceError`) et sur un article masqué pour elle (`CannotFeatureHiddenItemError`) ; masquer une audience éteint sa mise en avant | `PUT admin/catalog/:sku/featured`, `{ audience, featured }` (`admin-catalog.controller.ts:167`)                  |
| **valider une arrivée**, par article et par audience, tout ou rien, journalisé                                                                                                                                                                                    | `POST admin/catalog/review/approve` (`admin-catalog.controller.ts:139`)                                          |

**Valider une arrivée** se fait **sous sa ligne**, dans la table du
« Catalogue publié » (`4c55f02db`, 2026-10-17 ; la note de ligne
`apps/lfd-backoffice-frontend/src/app/b2b/catalogue/review-row-note/review-row-note.ts`) :
un bouton par audience attendue, « Valider » pour les deux d'un geste. L'encart
de tête ne liste plus les articles ; il garde le compte, le filtre « En
attente » et « Tout valider ». Côté serveur, la validation d'un lot coûte
**un nombre de requêtes qui ne croît pas avec le lot** — une lecture
(`loadManyOrFail`), les écritures d'attente groupées (`saveReviewStates`), le
journal en une écriture (`publishTracedAll`)
(`apps/lfd-api/src/lafoliecoffee/catalog/application/commands/approve-review.handler.ts:33-36`,
`565ec8dd1`) : 64 SKU × 2 audiences traités un par un avaient fait expirer la
transaction en production (P2028). L'écriture d'un lot d'articles par
l'agrégat (`saveMany`, `apps/lfd-api/src/lafoliecoffee/catalog/infrastructure/prisma-catalog-item.repository.ts:115`)
suit la même règle depuis `ee8ba0e75` : un upsert de faits et une écriture de
décisions pour tout le lot (`catalog-item-upsert.ts`, `catalog-decision-writes.ts`),
qui ne réécrivent jamais les deux colonnes de prix décidé.

**La mise en avant est une décision par audience** depuis le 2026-10-18
(Hugo : « on peut mettre en avant public et pro » ; la boutique l'appelle
« les incontournables »). Deux colonnes, `is_featured_pro` et
`is_featured_public` ; la migration `20261018190000_la_mise_en_avant_par_audience`
y a recopié l'ancien `is_featured` pour chaque audience que l'article servait
et où il n'était pas masqué, et `is_featured` reste en base, ni lu ni écrit.
Le lecteur de vente rend `isFeatured` **pour l'audience du lecteur**
(`prisma-catalog.reader.ts`, `featuredFor`) : la boutique publique et
`/shop/catalogue/mine` d'un pro ne marquent pas les mêmes articles. Les faits
sont un par audience (`catalog_item.featured_pro`, `unfeatured_pro`,
`featured_public`, `unfeatured_public`) ; `catalog_item.featured` /
`unfeatured` sont retirés, lisibles pour le journal passé. Le libellé de la
pastille est la clé `product.bestSeller` des textes de la boutique
(« Incontournable » / « Must-have » / « Imperdibile » par défaut),
redéfinissable dans Textes de la boutique.

La route de masquage est **unique** depuis le 2026-10-15 (Hugo : « une seule
route qui définisse le masquage ») : les deux routes d'avant, une par
audience (`:sku/visibility`, `:sku/public-visibility`), sont retirées
(`admin-catalog.controller.ts:149-154`).

**Le prix ne se décide plus sur la plateforme** (lot D). Le remplacement d'un
prix existait parce que le référentiel ne savait que dériver le prix pro par
un rapport ; depuis le lot P, il porte un prix pro saisi qui prime toujours,
et un prix décidé sur la plateforme masquerait en silence une correction
arrivée par les faits. `catalog_item_overrides` garde ses colonnes de prix en
base, ni lues ni écrites (`apps/lfd-api/prisma/schema/public/catalog.prisma:503-510`) ;
le prix servi est celui du référentiel. Les mercuriales et paliers
s'appliquent toujours **par-dessus** ce prix reçu (`../pricing/`).

## 5. L'audience, l'activation, le prix

### L'audience — `pro`, `public`, `both`, par héritage

La famille porte une audience obligatoire, la fiche une audience
**nullable** : `null` hérite de la famille (`effectiveAudience`,
`apps/lfd-api/src/pim/catalogue/shared/domain/value-objects/audience.ts:35-40`).
Le fait porte l'audience **effective** et dit si elle est héritée
(`catalog-facts.ts:154`, `:171`). Changer l'audience d'une famille émet la
famille dans la transaction, puis réémet ses fiches
(`set-category-audience.ts:41-51`). Changer celle d'une fiche ne refuse rien,
même sur une fiche active : l'audience se juge à l'activation.

### « Activer » — l'ancien « Publier »

Une fiche existe sur la plateforme **dès sa création**, inactive : chaque
enregistrement l'y renvoie. « Activer » ne pousse rien ; il dit « vends-la à
son audience » (`apps/lfd-backoffice-frontend/src/app/pim/catalogue/product-form/publish-rail/publish-rail.html:100-107`).
Les routes `/publish` et `/unpublish` et la valeur de journal
`product.published` n'ont pas changé de nom.

Le refus appartient à l'agrégat (`Product.activate`,
`apps/lfd-api/src/pim/catalogue/product/domain/entities/product.ts:327-341`) :

- une fiche **archivée** se restaure d'abord ;
- il faut **au moins une déclinaison non arrêtée complète**
  (`apps/lfd-api/src/pim/catalogue/product/domain/services/activation-gaps.ts:33-55`) :
  prix public, allergènes déclarés (`[]` est une réponse), un prix pro que
  `proPriceOf` résout, un taux pour chaque contexte de vente en service.
  Sinon `ProductNotActivatableError` nomme, par SKU, ce qui manque — les
  mêmes clés que les `gaps` du fait, par la même fonction (`variantGaps`).

Les valeurs nutritionnelles n'y entrent pas : le règlement (UE) n° 1169/2011
les exempte dans les deux cas de vente (`product.ts:315-318`). Le handler
montre à l'agrégat ce qu'il ne voit pas — taux résolus, contextes en service
(la règle du prix pro en faisait partie jusqu'au lot R3, 2026-10-27).

### Le prix — public TTC, pro HT saisi

Le référentiel pose le prix public TTC et, par déclinaison, le **prix pro
HT saisi** — sa **seule source** depuis le 2026-10-27 (lot R3 de
[`saisir-un-prix.md`](../pricing/saisie/saisir-un-prix.md)).
Une seule porte le résout, `proPriceOf` (`packages/pim-contracts/src/pro-price.ts`),
appelée par le fil (`catalog-facts.ts`) et la fiche (`product-form-store.ts`) ;
la complétude juge directement la saisie (vérifié le 2026-10-27) :

- sans saisie : `null` — la déclinaison est incomplète (`pro_price`), jamais
  vendue aux pros, et « Activer » la refuse en le nommant ;
- sans taux d'article : `null` — inventer un taux facturerait un montant que
  personne n'a décidé ;
- sinon : le HT saisi, au millicentime, et le TTC qui n'en est que l'affichage.

**Retiré le 2026-10-27** : le rapport prix pro / prix public, ses deux
méthodes (`ratio_ttc`, `entered`), la suggestion de la fiche (R1), le
pré-remplissage (R2), l'écran du rapport et « Passer au prix saisi » (R3), et
les routes `/pim/accounting-rules/*`. La table `pim.accounting_rules` reste en
base, plus lue ; la migration `20261027110000_le_prix_pro_est_toujours_saisi`
resserre sa méthode à `entered` et refuse de passer sur une ligne encore en
`ratio_ttc` (runbook, « Avant de déployer « le prix pro est toujours saisi » »).
Les faits passés du rapport et de la méthode restent lisibles au journal, et
l'en-tête des révisions garde ses deux champs, figés à `entered` sans rapport.

### Le prix public — ce qui fait foi (décisions du 2026-09-21, encore vraies)

Reprises du plan « un seul canal, deux prix », retiré le 2026-10-16 ; elles
expliquent des garde-fous encore en place (vérifié ce jour-là) :

- **D6 — le hors taxe fait foi.** La dérive d'un centime entre l'étiquette et
  le TTC encaissé est bornée, orientée et acceptée — tranchée sur mesure
  ([`arrondi-ttc-vs-ht.mjs`](../../dev-toolbox/analyses/arrondi-ttc-vs-ht.mjs),
  qui a renversé la recommandation qu'on allait faire). La déduction du hors
  taxe vit à un seul endroit, `packages/money/src/tax.ts`.
- **D12 — un prix posé est une ENTRÉE, pas un affichage** : ce qui se montre
  est le TTC **encaissé**, par `ttcCentsOf` (`packages/money/src/vat.ts:241`)
  — mesuré par [`ancrage-du-ttc-pose.mjs`](../../dev-toolbox/analyses/ancrage-du-ttc-pose.mjs).
- **D13 — le rayon d'un particulier est en TTC, celui d'un pro en hors
  taxe.** Le panier public dit le TTC de la vignette au même centime (e2e
  « dit la pièce au MÊME centime que le rayon »,
  `apps/lfd-api/test/shop-quote.e2e-spec.ts:167`), et le bon de commande
  bascule ses colonnes en « PU TTC » quand toutes ses lignes portent un TTC
  (`sheetShowsTtc`, `apps/lfd-api/src/lafoliecoffee/orders/domain/services/order-sheet.ts:193`).
- 🔴 **Les lignes TTC ne s'additionnent pas en le total.** `ventilateVat`
  arrondit une fois par taux sur l'assiette entière ; le pied reste un
  décompte hors taxe puis TVA. Un test fixe la propriété
  (`packages/money/src/__tests__/vat.spec.ts:206`) pour que personne ne
  « répare » le panier en sommant ses lignes. C'est le point à regarder si un
  client se plaint.
- **D7** — la boutique publique expose `takeaway`, et rien d'autre
  (`PUBLIC_SALES_CONTEXT`, `apps/lfd-api/src/lafoliecoffee/catalog/domain/public-context.ts:30`).
- **D9** — pas de facture pour le public : un bon de commande chiffré.
- **D10 — on ouvre sur ce qui est déclaré**, décision de ne rien bâtir :
  `Product.activate` refuse déjà une fiche sans allergènes déclarés (ci-dessus).
  L'ordre de saisie des déclarations manquantes est une décision commerciale.

## 6. Plus d'interrupteur

`PIM_PUBLICATION_ENABLED`, `CATALOG_FACTS_ENABLED` et `OPERATIONS_AT_COMMERCE`
ont été ouverts en production les 2026-10-16/17, puis **retirés du code** le
2026-10-17 (lot X1 du plan « sans interrupteurs », fini et fondu ici) :
le code suit toujours le chemin ouvert. L'émetteur, la réémission et la
bascule d'audience émettent toujours ; plus aucun geste ne répond
`catalogue.publication.closed` ni `catalogue.facts.closed`. Le retour arrière
n'est plus un réglage : c'est un revert et un redéploiement.

**Un seul écrivain.** Les faits sont le seul chemin par lequel une fiche,
une famille ou une règle entre sur la plateforme ; les opérations datées
s'écrivent au commerce (`/admin/operations`).

### Ce qui a été retiré, et pourquoi

Le plan « sans interrupteurs » (2026-10-16/17, lots X0 à X5, tous en
production) a retiré l'ancien chemin une fois la bascule constatée. Ses
décisions, qui expliquent l'état actuel :

- **La commande ne fige plus de version** (Q2, Hugo, 2026-10-17). Faits
  ouverts, plus aucune version ne se crée : lire la dernière posée aurait
  cité une livraison que les lignes n'ont pas vue. Les lignes portent leur
  snapshot (prix, nom, TVA) ; `catalogVersionId` est écrit `null`
  (`lafoliecoffee/orders/application/services/order-drafting.service.ts`), la colonne
  reste, les commandes passées gardent la leur.
- **Un prix s'explique par la trace des lignes**, pas par une version :
  `catalog_price_history`, écrite à la réception de chaque fait (§4).
- **Les trois interrupteurs partent, `PIM_PUBLICATION_ENABLED` compris**
  (Q1, Hugo : « moins on a de variables mieux c'est ») ; avec eux
  `B2B_DELIVERY_INBOX`, parti avec la réception.
- **La parité et la santé du catalogue partent** (R4, Hugo, 2026-10-17) :
  elles vérifiaient que le push n'avait pas dérivé ; les faits s'appliquent
  fiche par fiche, dans l'ordre. Un fait perdu se voit sur « Catalogue
  publié » et se répare par la réémission.
- **La surcharge des opérations reçues part** (Q5, Hugo, 2026-10-17) : les
  opérations s'écrivent au commerce, il n'y a plus rien à surcharger.
- **« Depuis la dernière publication », la frise d'une fiche et l'espace
  « E-commerce LFC » partent** (Hugo, 2026-10-17) : ils décrivaient le push.
- **Les révisions ne photographient plus les contextes de vente** (option a,
  Hugo, 2026-10-17) : la matrice n'avait plus d'écrivain, la garder l'aurait
  figée dans chaque empreinte.
- **La réémission s'est lancée par l'API seulement** de X4 au 2026-10-18 :
  sa carte était partie avec la page qui la portait. Elle a retrouvé un
  geste le 2026-10-18 (Hugo), sous la forme d'un travail suivi (§2).
- **Aucune table supprimée** : la liste attend un ordre de Hugo
  ([`tables-mortes.md`](tables-mortes.md)).

### Ce que X2 a retiré (2026-10-17)

Le **push** (la route `POST /pim/channels/b2b/push`, sa commande, son service,
le port `B2bCatalogDriver` et son implémentation en processus), l'écran
« Publication » et le bouton « Publier vers les canaux » ; la **réception**
(l'arrivée en attente, sa validation, `GET /admin/catalog/delivery`, l'écran
« Réception » et son bandeau, la variable `B2B_DELIVERY_INBOX`) ; les
**versions du catalogue** (plus aucune n'est posée ni lue — X0 avait déjà
retiré l'estampille des commandes neuves) ; la **parité**
(`GET /admin/catalog/parity`), la **santé** (`GET /admin/catalog/health`,
`GET /admin/ops/catalog-health`, le workflow qui l'interrogeait) et l'aperçu
avant push ; la **surcharge des opérations reçues**
(`/admin/catalog/operations`, sa section et son panneau). Leurs routes
répondent 404, comme toute route inconnue.

**Restent en base** les tables de ce chemin, sans lecteur ni écrivain —
`catalog_delivery`, `catalog_versions`, `catalog_operation_overrides`,
`pim.catalog_revision_publication`, `pim.b2b_channel_binding`,
`pim.operations`, `pim.operation_items` — et `orders.catalog_version_id`,
écrite `NULL` à chaque commande neuve et jamais relue. Leur liste prouvée, leurs
clés étrangères et l'ordre proposé pour les supprimer :
[`tables-mortes.md`](tables-mortes.md) (X5, pour un ordre de Hugo).

**Ce qui reste du push, et pourquoi** :

- **Les révisions du référentiel** (poser, lister, nommer, comparer deux
  ancres) restent. Aucun retour en arrière ne republiait par le push — il n'en
  existe pas. Le repère « Depuis la dernière publication » (le compteur de
  l'état du catalogue, la page `/pim/revisions/en-attente` et sa lecture
  `GET /pim/catalogue/revisions/since-last`) est **retiré le 2026-10-17**
  (Hugo) : il comptait ce que le push n'avait pas encore envoyé, et tout part
  désormais à l'enregistrement. Plus rien ne lit ni n'écrit
  `catalog_revision_publications`.
- **La frise d'une fiche** (`GET /pim/channels/b2b/products/:id/delivery`, son
  écran et son port de retour vers le miroir) est **retirée le 2026-10-17** :
  la route répond 404.
- **`projectCatalog`** (la projection d'un instantané entier) est **retirée
  en X4** ; `projectVariant`, que les faits emploient, reste avec sa suite.

### Ce que X4 a retiré (2026-10-17)

- **Les opérations au référentiel** : `pim/operations/**` (agrégat, gestes,
  routes `/pim/operations`, dépôts, refus permanent posé par X1), la
  projection des opérations du push, le fait `pim.operation_image_changed` et
  son abonné inerte côté commerce, le port qui exposait les opérations du
  référentiel au commerce, la **reprise** (`GET`/`POST
/admin/operations/migration`, ses lecteurs, sa combinaison de la
  surcharge, sa carte sur l'écran « Opérations ») et l'agrégat
  `CatalogOperation` (recevoir, rafraîchir, retirer) qui n'avait plus
  d'écrivain. Une copie reçue jamais reprise reste en lecture seule (409
  `operations.awaiting_migration`, message réécrit).
- **Le lien au canal par fiche** : `GET`/`PUT /pim/channels/b2b/products`,
  `B2bMembershipService`, la colonne « Boutique B2B » et le menu « Vendre sur
  la boutique B2B » de la liste des produits, l'encart « Diffusion par canal »
  (`integrations-form`) de la fiche, et la **bascule vers l'audience**
  (`/pim/channels/b2b/audience-switch(-preview)` et sa carte sur la page
  Intégrations), qui comparait ce lien à la matrice — elle était faite.
- **L'édition de la matrice des canaux** : `PUT /pim/catalogue/categories/:id/channels`
  et `PUT /pim/catalogue/products/:id/channels`, leurs gestes, la garde
  « ce point de vente offre-t-il ce contexte ? », l'éditeur (`ChannelMatrix`),
  la redéfinition par fiche, les colonnes « Canaux » des listes, « Vendue
  depuis » et « Au moins un canal » du rail d'une famille, l'avertissement
  « vendue dans aucun contexte » du rail d'une fiche.

**Les révisions ne photographient plus les contextes de vente** (`81b192e59`,
Hugo, 2026-10-17, option a) : `soldContexts` est sorti de la source des
révisions, `effectiveChannels` du lecteur du catalogue, et la matrice des
agrégats, de leurs dépôts et des vues `@lfd/pim-contracts`. Comparer une
révision d'avant à une d'après montre « Contextes de vente » sorti, une fois.
Le point de vente a quitté le référentiel (`63bb374a8`, L3 de
[`../sites/sites.md`](../sites/sites.md) §6 bis).

**Plus rien en base** depuis L4 du plan du sur place (2026-10-17) : la
matrice (`category_channel`, `product_channel`, `product_channel_override`) et
le point de vente (`point_of_sale*`) sont supprimés par la migration
`20261017120000_retrait_du_point_de_vente_et_de_la_matrice`, avec les comptes
« vendu par » et « offert par » de la liste des contextes de vente. Ce qui
retient un contexte se réduit à ses taux, dont les clés étrangères sont
repassées en `RESTRICT` dans la même migration. **Les contextes de vente et
la TVA par contexte ne bougent pas.**

## 7. Les écrans

| Écran                                   | Où                                                                                     | Ce qu'il fait                                                                                                                                                                                                                                                               |
| --------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **La fiche** (référentiel)              | `apps/lfd-backoffice-frontend/src/app/pim/catalogue/product-form/`                     | audience (héritée ou propre), prix pro HT saisi et sa suggestion, « Activer » et ce qui manque                                                                                                                                                                              |
| **Catalogue publié** (Gestion Boutique) | `/catalogue-publie` (`apps/lfd-backoffice-frontend/src/app/app.routes.ts:115-119`)     | une ligne par article, une colonne par audience ; masquer, valider, relire. `/b2b/catalogue` et `/b2b/reception` y redirigent                                                                                                                                               |
| **Mise en avant** (Gestion Boutique)    | `/mise-en-avant` (`apps/lfd-backoffice-frontend/src/app/mise-en-avant/featured-page/`) | une ligne par article, une case par audience (« Pros », « Particuliers »), fermée avec sa raison quand l'audience n'est pas servie ou que l'article y est masqué ; en tête, le libellé de la pastille et le lien vers sa clé dans Textes de la boutique. Sous `lfc_catalog` |
| **Règles comptables** (référentiel)     | `regles-comptables` → redirigée vers `/pim/produits`                                   | retirée le 2026-10-27 : page, route et entrée de menu (plus rien à régler depuis le lot R3)                                                                                                                                                                                 |

L'**espace « E-commerce LFC »** du back-office est supprimé le 2026-10-17
(Hugo) : il n'avait plus de vue. Ses anciennes adresses `/b2b/…` redirigent
vers les nouvelles places (`apps/lfd-backoffice-frontend/src/app/b2b/b2b.routes.ts`),
hors de toute coquille ; seule la boîte des demandes clients y vit encore,
à `/b2b/demandes`, en attendant que sa place soit décidée.

Dans « Catalogue publié », chaque cellule d'audience a un état parmi
`inactif`, `en_vente`, `masque`, `pas_vendu`, `en_attente_validation`,
`incomplet` (`apps/lfd-api/src/lafoliecoffee/catalog/domain/published-catalog-cells.ts:9-10`) ;
un seul est un geste — en vente ↔ masqué. « Pas vendu » est une lecture : on
change l'audience dans la fiche du référentiel. L'écran est au premier niveau
depuis le 2026-10-15 parce qu'il répond à une question de **boutique** — « que
voit un particulier aujourd'hui ? » —, pas de réglage.

## 8. Les garde-fous

| Porte                      | Ce qu'elle tient ici                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| `lint:context-boundaries`  | la plateforme n'atteint le référentiel que par `pim/channels/b2b-platform/`                  |
| `lint:durable-cross-block` | entre deux blocs, l'abonné est un `@DurableHandler`, jamais le bus en mémoire                |
| `lint:withdrawn-filter`    | aucune lecture de `catalog_items` sans `STILL_SOLD` — un oubli remettrait un retiré en vente |
| `lint:sku-never-recycled`  | un SKU n'est jamais réattribué : c'est ce qui rend le retrait non destructif sûr             |
| `lint:events-tracked`      | les `@DurableHandler` sont portés par le relais                                              |

Ce qu'aucune ne voit : une lecture Prisma directe d'une table de l'autre bloc,
ou un port qui ferait remonter une décision de la plateforme au référentiel.
Ce mur-là repose sur la revue, et les JSDoc des deux côtés le disent.

## 9. Ce qui n'est pas bâti

Tous décrits dans [`plan-catalogue-synchronise-par-audience.md`](plan-catalogue-synchronise-par-audience.md) :

- **lot W** — le webhook de la vitrine : notifier un tiers qu'un contenu a
  changé, puis le laisser relire `GET /shop/catalogue`. Rien n'existe ;
- **lot 4** — émissions en lot (TVA, limites) et révisions automatiques.
  Les opérations ne passent pas en faits : elles passent au commerce ;
- **lot 5** — le ménage : le push et la réception sont partis (X2), le lien
  au canal et l'édition de la matrice (X4), la matrice des révisions
  (`81b192e59`), le point de vente (L3 de
  [`../sites/sites.md`](../sites/sites.md) §6 bis).
  Restent la matrice figée, lue par le seul compte d'usage des contextes
  (§6, jusqu'à L4), et les tables en base, listées pour décision dans
  [`tables-mortes.md`](tables-mortes.md) — aucune n'est supprimée.

## 10. Ce qui n'est pas vérifié

- **Rien n'a été mesuré en production** ; les comptes du plan viennent de la
  base de dev.
- Plus rien ne compare le miroir à sa source depuis X2 (décision de Hugo,
  2026-10-17) : un fait perdu se voit sur « Catalogue publié », et se répare
  par la réémission (§2).
- La séquence du diagramme du §1 regroupe la relecture et la projection en
  une étape : le détail est dans `catalog-facts.source.ts`, non relu ligne à
  ligne.
- La réémission suivie (§2) tient son travail **dans le processus** : la
  reprise au démarrage suppose une seule instance de l'API. Avec deux, le
  démarrage de l'une clorait en échec le travail que l'autre tient encore
  (non vérifié : le nombre d'instances en production n'a pas été relu).
- La liste des 33 fichiers émetteurs est un compte par recherche, pas une
  revue de chaque geste.

## Documents retirés le 2026-10-16

Remplacés par celui-ci ; ce qui avait encore de la valeur y est repris, leur
texte est dans l'historique git :

| Document retiré                                       | Repris ici                                                                |
| ----------------------------------------------------- | ------------------------------------------------------------------------- |
| « Le catalogue synchronisé — le PIM pousse »          | reçu ≠ décidé (§4), la v7 et les règles qui traversent (§2)               |
| « Le push catalogue, de bout en bout »                | rien — le push est parti en X2 (§6)                                       |
| « Du catalogue à la vente — la chaîne complète »      | rien — la réception est partie en X2 (§6)                                 |
| « L'écran Catalogue B2B »                             | l'écran devenu « Catalogue publié » (§7)                                  |
| Plan « l'audience par héritage »                      | D1, D3, D7 : héritage (§5), `servedTo` (§4), route unique et vue (§4, §7) |
| Plan « la publication par faits versionnés »          | absorbé par le plan qui fait foi ; faits et séquence (§2)                 |
| Plan « deux méthodes de remise professionnelle »      | rien depuis le 2026-10-27 — `ratio_ttc` est retirée (lot R3)              |
| « Audit catalogue boutique / B2B »                    | rien — photo du 2026-08-04, toute périmée                                 |
| Plan « un seul canal, deux prix »                     | D6, D7, D9, D10, D12, D13 (§5) ; ses restes ouverts au plan qui fait foi  |
| « Le cycle du catalogue — du référentiel à la vente » | rien — le chemin faits fermés est parti en X2 (§6)                        |
