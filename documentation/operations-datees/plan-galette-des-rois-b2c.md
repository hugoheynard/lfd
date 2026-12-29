# Plan — la galette des rois, premier test des particuliers

> ✅ **Les trois lots sont en production** (2026-12-25, `be60247378`) ; les réglages du § 4 restent à faire. Demande de Hugo du même jour :
> profiter de la galette des rois pour tester la vente aux particuliers « sur ce
> produit uniquement », masquer tout le reste de la boutique pour eux, et leur
> donner une page opération « qui soit la seule visible ».
>
> S'appuie sur [`architecture-operations-datees.md`](architecture-operations-datees.md)
> et [`ouverture-de-la-boutique.md`](../commandes/passation/ouverture-de-la-boutique.md).
>
> **Contredit par `vitruve` le même jour** : deux objections bloquantes et six
> sérieuses, reprises dans le texte (§ 6).

# Partie 1 — en simple

**L'idée : ne masquer aucun article. On ajoute un choix à l'ouverture de la
boutique aux particuliers.** Aujourd'hui elle est fermée ou ouverte. Demain :

| Choix                   | Ce que voit un particulier           | Ce qu'il peut commander     |
| ----------------------- | ------------------------------------ | --------------------------- |
| **Tout le catalogue**   | la boutique, comme aujourd'hui       | tout, si c'est ouvert       |
| **Une opération seule** | la page de l'opération, rien d'autre | les articles de l'opération |

Les pros, l'équipe, le comptoir et le réassort des boutiques ne voient aucune
différence. L'opération finie, on revient à « tout le catalogue », ou on choisit
l'opération suivante (Saint-Valentin, Pâques) : rien n'est propre à la galette.

```mermaid
flowchart LR
  V["Particulier<br/>connecté ou non"] --> P["Page de l'opération<br/>les galettes"]
  P --> C["Panier, jour et heure de retrait"]
  C --> K["Paiement par carte"]
  K --> Q["E-mail et QR de retrait"]
  X["/bienvenue, /boutique,<br/>lien vers un croissant"] -->|"renvoi"| P
  PRO["Pro connecté, ou visite pro"] --> B["Boutique pro, inchangée"]
```

## Pourquoi ne pas masquer les articles un par un

Le bouton existe (Catalogue publié, masquer aux particuliers), et il casserait
deux choses :

1. **le réassort des boutiques** : il propose ce qui est servi au public. Masquer
   232 articles aux particuliers viderait la commande de réassort ;
2. **le site de l'agence web** : il lit le même catalogue public.

Il faudrait aussi tout remettre à la main après l'Épiphanie.

## Où on en est (lu en production le 2026-12-25)

| Sujet                             | État                                                              |
| --------------------------------- | ----------------------------------------------------------------- |
| Commandes des particuliers        | **fermées**                                                       |
| Catalogue montré aux particuliers | 233 articles, visibles mais pas commandables                      |
| Livraison aux particuliers        | fermée : l'opération est en **retrait seul**                      |
| Créneaux de retrait               | réglés aux deux points (La Folie Bakery, Val Village), dès 6 h 30 |
| Opérations en cours               | aucune                                                            |
| Galettes au catalogue publié      | **aucune** : les fiches sont à créer ou à publier                 |

Commande sans compte, carte, e-mail, QR et créneaux sont bâtis. Ce qui manque
est le choix « une opération seule » et la page.

## Ce que Hugo a à décider

1. ~~**Les dates.**~~ **Décidé (Hugo, 2026-12-25) : premier jour de retrait le 26
   décembre 2026, pas de fin.** La vente en ligne aux particuliers ouvre quand les lots
   sont en production et essayés, donc après ; son premier retrait est alors le
   lendemain de l'ouverture. D'ici là, les pros et la saisie de l'équipe peuvent prendre
   la galette comme un article ordinaire, **sans** la case « vendu seulement pendant une
   opération » : elle la rendrait introuvable tant que l'opération n'existe pas.
2. **Les galettes** : parfums, tailles, prix TTC, allergènes, photo.
3. ~~**Les pros aussi ?**~~ **Oui (Hugo, 2026-12-25).** La clientèle de l'opération est
   « pros et particuliers » : mêmes dates pour les deux. Les galettes ont donc un prix
   pro et sont validées aussi pour les pros. L'offre du cidre reste aux particuliers.
4. **Combien par jour ?** Rien ne plafonne un nombre de galettes, ni par jour ni
   par créneau. Proposition : pas de plafond pour ce test, le fournil suit les
   commandes, et on ferme les commandes des particuliers s'il sature.
5. **Le site de l'agence** : garde-t-il tout le catalogue ? Proposition : oui. Un
   lien vers un autre article arrive alors sur la page galette.
6. **La date de départ des ventes aux particuliers** (Finance › Récap des
   factures). Sans elle, aucune vente ne s'enregistre en comptabilité. Elle ne peut
   pas être antérieure au jour où on la pose, et la première vente la fige.
7. **Le tarif pro public** : `/pro` et `/boutique#pro` restent ouverts à qui les
   connaît, avec le catalogue pro en hors taxe, sans commande possible.
   Proposition : on les laisse, sinon les pros perdent leur vitrine.

# Partie 2 — technique

Code ouvert le 2026-12-25.

## 1. Ce qui sert tel quel

| Besoin                              | Existant                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| Dates, sélection, clientèle, textes | l'opération datée, écran « Opérations » (`/admin/operations`)                         |
| Vendu seulement pendant l'opération | `operationOnly` sur la fiche ; `operationAccess`, `SaleOperations`, `OrderOperations` |
| Ouvrir aux particuliers             | `order_opening_settings.orders_open_to_b2c`, `OrderIntake`                            |
| Essayer avant l'ouverture           | exemption par adresse e-mail (`order_opening_exemptions`), en production              |
| Commander sans compte               | `POST /shop/orders`, `PlaceShopOrderHandler`, carte toujours                          |
| Dire l'opération à l'écran          | `OperationNotice`, `ShelfGrid`, `PieceSheetHost`                                      |

**`operationOnly` est à cocher sur les galettes.** C'est cette case qui impose les
dates de l'opération : sans elle, le premier jour de retrait n'est ni proposé ni
exigé. L'opération étant sans fin, la case ne bloque jamais l'équipe à une clôture.
Contreparties : les pros ne l'achètent que si l'opération les vise ; et avant
l'ouverture des commandes, ou opération masquée ou archivée, l'équipe non plus ne
peut pas en saisir.

**La précommande** (question de Hugo, 2026-12-25) n'est rien de plus : `orderFrom`
avant `pickupFrom`. Commandes ouvertes le 26, retraits à partir d'un jour plus
tardif. Les jours proposés commencent à `pickupFrom`, la passation refuse avant
(`operationAccess`, `day_outside`), et la carte est débitée à la commande.

**L'opération est créée « Sans fin »** (case de son calendrier, bâtie le
2026-12-25, [`architecture-operations-datees.md`](architecture-operations-datees.md),
D2) : ni clôture, ni décompte de fin. Fin réelle : le geste « Finir » (§ 4).

## 2. Décisions

### G1 — Le choix vit avec l'ouverture

Colonne `order_opening_settings.b2c_operation_key TEXT NULL`. `NULL` = tout le
catalogue, l'état d'aujourd'hui. Migration additive, sans clé étrangère vers
l'opération, sans donnée déplacée. `OrderOpening` la porte (`pose`, `changes`),
le fait `OrderOpeningUpdatedEvent` la journalise, le droit reste
`lfc_order_opening`.

Poser une clé inconnue, archivée, masquée ou réservée aux pros est refusé (409),
avec le geste de sortie.

**Le choix est indépendant d'« ouvert / fermé »** : on montre la page avant
d'ouvrir les commandes.

**Il échoue fermé.** Opération masquée, archivée ou terminée après coup : la page
dit qu'il n'y a rien à commander. Le catalogue entier ne revient jamais seul.

### G2 — Le serveur restreint la vue, sur les routes de la boutique seulement

Une fonction pure `narrowedToOperation(view, key)` garde l'opération et ses
articles et vide les rayons. Elle s'applique dans :

- `ReadPublicShopCatalogueHandler`, à l'audience `public` seulement ;
- `ReadMyShopCatalogueHandler`, **après** `RecognisedShelf`, pour une lecture
  servie au public. `CatalogViewers` le dit, pas `companyId === null` : une société
  fermée lit aussi le rayon public ;
- les deux lectures de `shop/featured`, à la même condition.

🔴 **Jamais plus bas.** `RecognisedShelf` garde une seule entrée `null` que
partagent l'espace perso et la saisie d'un particulier par l'équipe
(`read-counter-particular-shelf-prices.ts`). `ReadShopCatalogueQuery` sert le site
de l'agence. `servedTo(…, "public")` sert le réassort. Restreindre là toucherait
l'équipe, l'agence ou les boutiques.

Écrire le réglage signale `ALL_SHELVES` (`ShelfChanges`), en plus de la purge des
réglages publics : sinon Workers Cache rend l'ancienne vue. Côté public, la
restriction se calcule **dans** `cacheability.around`.

Les suggestions, la vitrine composée, les options et le devis répondent encore pour
les autres articles à qui appelle l'API. Rien ne s'y commande : assumé.

### G3 — La passation refuse le reste

Masquer n'est pas fermer : un appel direct commanderait un croissant.
`OrderIntake.admit` reçoit les SKU et refuse, pour un particulier, un article hors
de l'opération choisie (409, `orders.outside_public_operation`, article et
opération nommés). `shopSkuOf` est l'identité : les SKU de la commande se comparent
directement à ceux de l'opération.

- La saisie de l'équipe ne passe pas par `OrderIntake` : jamais retenue (règle du
  2026-11-23).
- L'exemption ouvre une boutique fermée ; elle **n'élargit pas** le choix. Un
  essai se fait donc dans les conditions réelles.
- La révision par le client : le même refus sur les lignes **ajoutées**. Les lignes
  déjà commandées ne sont pas rejugées. On juge l'**auteur** (`author.kind`), pas
  `rulesOf` : une demande de modification est chiffrée aux règles de l'équipe et
  laisserait passer un croissant.
- Les dates restent tenues par `OrderOperations`.

### G4 — La page, et les renvois

Route `/operation/:key`, et `/galette-des-rois` pour une clé `galette…`, chargée à la demande : image, nom, chapeau, les
articles, la fiche, le panier, et l'offre du cidre (G6). `GET /order-opening` sert la clé.

**Avant l'ouverture, la page se montre avec un compte à rebours** (demande de Hugo,
2026-12-25). L'opération le permet déjà : entre `announceFrom` et `orderFrom` elle
est « annoncée », ses articles se voient et ne se commandent pas. L'accueil n'affiche
aujourd'hui qu'un décompte en jours (`countdownOf`). La page ajoute jours, heures,
minutes et secondes jusqu'à `orderFrom`, puis relit le catalogue à zéro pour ouvrir
la commande sans rechargement. Le serveur reste juge de l'ouverture ; les lecteurs
d'écran reçoivent la date, pas chaque seconde.

Une garde `publicOperationGuard` sur `/bienvenue` et `/boutique` renvoie un
particulier vers cette page quand une clé est posée. Elle laisse passer :

- un client servi en pro ;
- la visite pro (`/boutique#pro`), lue sur `state.url` : `ProVisit.active()` n'est à
  jour qu'après les gardes ;
- un connecté dont l'espace reste inconnu au bout de l'attente de
  `companyWorkspaceGuard` : on laisse passer, le serveur tient le reste.

La bascule du perso vers une société depuis `/operation/…` ramène à l'accueil de la
société : `routeAfterSwitch` traite cette adresse comme `/bienvenue`.

`/boutique/article/<sku>` ouvre la fiche si l'article est une galette, la page
sinon. **La fonction Pages** `functions/boutique/article/[sku].ts` lit le même
catalogue public : sans changement, tous les liens vers un autre article
répondraient 404 `noindex`, donc une demande de retrait aux moteurs. Clé posée, un
article absent y répond par une redirection **302** vers la page, jamais 404.

**Le panier n'est pas élagué** tant qu'une clé est posée. `ClientCart` retire
aujourd'hui tout article absent de la vue, et l'écrit au serveur pour un connecté :
poser la clé effacerait des paniers sans retour. Ces lignes restent gardées, ni
montrées, ni comptées, ni envoyées à la commande.

Restent joignables : règlement, confirmation, annulation, « Mes
commandes », profil, connexion, inscription, CGV, `/pro`.

⚠️ **Un pro non connecté est un visiteur.** À la racine, il ne verra que la
galette, et l'en-tête de cette page ne lui propose pas de se connecter (décidé par
Hugo le 2026-12-28) : sa porte est `/pro`. La page d'une autre opération garde
« Vous êtes professionnel ? Se connecter ».

Les suggestions (panier, fiche, ajout, accueil) ne se montent pas dans ce mode :
elles proposeraient des articles refusés. Les liens « Boutique » du menu mènent à
la page.

Réglage illisible : l'ancien accueil s'affiche, mais la vue du serveur ne porte
que les galettes et la passation refuse le reste.

### G5 — L'écran de l'équipe

Dans Réglages › Commandes › Qui commande, carte « Ouverture », ligne
Particuliers : « Ce qu'ils voient : tout le catalogue / une opération », avec la
liste des opérations qui visent les particuliers. La confirmation dit l'effet.

### G6 — Une bouteille de cidre offerte aux 500 premières commandes

Décidé par Hugo le 2026-12-25 : comptée **à la commande**, jamais sur un stock, et
bâtie comme un outil réutilisable. Son plan :
[`plan-cadeaux-de-commande.md`](../promotions/plan-cadeaux-de-commande.md).

## 3. Lots

| Lot | Contenu                                                                    | Dépend de |
| --- | -------------------------------------------------------------------------- | --------- |
| 1   | ✅ API : migration, G1, G2, G3, contrats, e2e (2026-12-25)                 | —         |
| 2   | Boutique : page, garde, renvois, suggestions, textes en trois langues (G4) | 1         |
| 3   | Back-office : le choix dans « Qui commande » (G5)                          | 1         |

Les trois partent ensemble. Déployer ne change rien tant que la clé est `NULL`.

**Preuves attendues.** Clé posée : le rayon public et `/mine` en perso ne portent
que les galettes ; le rayon pro, le réassort, la saisie d'un particulier par
l'équipe et la vue de l'agence sont **identiques** à avant. Un croissant commandé
par un invité ou un connecté est refusé, à la passation comme en demande de
modification, et accepté par l'équipe. Un lien vers un autre article redirige, et un
panier commencé avant la clé est intact après. Clé `NULL` : les
suites existantes passent sans modification.

## 4. La mise en route

**État en production (2026-12-25)** : l'opération `galette-2027`, l'offre du cidre et le
choix « une opération seule » sont posés ; les commandes des particuliers sont encore
fermées. Restent la date de départ comptable, les deux commandes d'essai et l'ouverture.

- La page annonce l'ouverture d'après l'opération (26 décembre, 9 h), **pas** d'après
  l'interrupteur des particuliers : fermé à cette heure, le décompte arrive à zéro sans
  que rien ne se commande.
- Le cidre est rangé dans « Boissons » : la page reconnaît un à-côté à son rayon, et le
  montrerait comme une taille de galette dans le rayon des galettes.
- La bouteille offerte est « Équipe seulement » **et** d'audience pro, avec un prix pro :
  d'audience publique, l'offre ne la trouve pas.

🔴 **Dans cet ordre** : l'API et les deux fronts en ligne d'abord, l'opération sans fin
et l'offre cadeau ensuite. Un ancien écran ne sait lire ni l'une ni l'autre.

**Les fiches du cidre et des prix** (Hugo, 2026-12-25) : galettes à 29 € (4 personnes)
et 39 € (6 personnes), sans réduction, donc exclues de la promotion des clients
connectés. Le cidre a **deux déclinaisons** : la bouteille vendue, dans la sélection de
l'opération, et la bouteille offerte, masquée aux particuliers, que l'offre désigne.
L'accroche et le nom affichés (« La Royale Folie », « Une famille, une fève, zéro
pitié. ») sont ceux de l'opération, en trois langues.

**Les droits** : accorder « Cadeaux de commande » à l'écran des rôles, avec la lecture
du catalogue et des opérations.

**Dès maintenant, sans attendre le code** — l'équipe :

1. créer les galettes au référentiel : audience, prix TTC, TVA, allergènes, photo,
   limite de commande, « vendu seulement pendant une opération » **cochée** ;
2. publier et valider pour les particuliers (Catalogue publié) ;
3. préparer l'opération `galette-2027` : textes, image, sélection, clientèle
   **pros et particuliers**, annonce, ouverture des commandes le 26, premier jour de retrait, **Sans fin** ;
4. répartir les bouteilles entre les points.

**Après le déploiement** — Hugo, dans l'ordre :

1. poser la **date de départ** des ventes aux particuliers (Finance › Récap des
   factures), avant toute commande d'essai ;
2. choisir « Une opération : Galette des rois » pour les particuliers ; commandes
   toujours fermées ;
3. ouvrir `lafoliecoffee.info` déconnecté : la page galette, rien d'autre ; se
   connecter en pro : rien n'a changé ; ouvrir un réassort : tous les articles ;
4. mettre l'ouverture des commandes et le premier jour de retrait aux dates de l'essai
   (l'exemption ne les lève pas), ajouter une adresse à soi aux exemptions et passer **deux vraies commandes** par
   carte :
   - la première, **annulée aussitôt** : constater l'e-mail et le remboursement
     (contrôle encore ouvert dans
     [`todo-controles-en-production.md`](../payment/todo-controles-en-production.md), § 1) ;
   - la seconde, **gardée** : fiche du fournil, QR, retrait au comptoir, puis la vente dans le Récap des factures ;
5. retirer l'exemption et remettre les vraies dates (pendant l'essai, l'opération
   vise les particuliers seuls, sinon elle ouvrirait aux pros) ;
6. ouvrir les commandes aux particuliers.

**Freiner ou arrêter en urgence** : refermer les commandes aux particuliers. La page
reste, plus aucune **nouvelle** commande de particulier ne passe, les commandes
passées gardent leur QR. Continuent : les adresses exemptées, les pros, et un client
qui modifie sa commande.

**Finir** : rien ne se ferme seul. Refermer les commandes, puis
revenir à « tout le catalogue ». 🔴 **Dans cet ordre** : l'inverse ouvre les 233
articles à la commande.

## 5. Risques

- **Le calendrier.** Si le code n'est pas en ligne à temps, ne pas ouvrir les
  particuliers : sans le lot 1, ouvrir vend tout le catalogue.
- **Un afflux au même créneau** : les créneaux ne comptent pas les réservations
  ([`les-creneaux-de-retrait-public.md`](../commandes/passation/les-creneaux-de-retrait-public.md)).
- **Retour arrière du code** : l'ancien code ignore la colonne et sert tout.
  Refermer les commandes aux particuliers **avant** de revenir en arrière.

## 6. Ce que la contradiction a changé

| Objection                                                     | Réponse                                                   |
| ------------------------------------------------------------- | --------------------------------------------------------- |
| B1 — essai impossible avant le premier retrait                | § 4 : premier retrait avancé pour l'essai, deux commandes |
| B2 — 404 `noindex` sur les liens des autres articles          | G4 : redirection 302                                      |
| S1 — date de départ comptable oubliée                         | question 6, § 4 étape 1                                   |
| S2 — `operationOnly` tient aussi l'équipe                     | une opération sans fin n'a pas de clôture                 |
| S3 — « plus rien ne se commande » était faux                  | § 4, « Freiner ou arrêter »                               |
| S4 — un pro bloqué sur la page galette                        | G4 : `state.url`, bascule, attente                        |
| S5 — paniers effacés                                          | G4 : pas d'élagage                                        |
| S6 — une demande de modification laissait passer un croissant | G3 : juger l'auteur                                       |

**Non vérifié** : l'ouverture des deux points les dimanches 3 et 10 janvier, si la
date de départ comptable est déjà posée, et le sens de dépendance entre
`order-opening` et `operations` pour valider la clé (port à déclarer au lot 1).
