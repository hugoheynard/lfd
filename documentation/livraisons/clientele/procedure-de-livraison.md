# La procédure de livraison d'une adresse

## Partie 1 — l'explication simple

Une adresse de livraison peut porter une **procédure** : une suite d'étapes
numérotées que le livreur suit pour déposer la marchandise (« sonnez au
portail, code 1234 », « laissez sous l'auvent à gauche »). Chaque étape a un
titre, un texte et, au plus, une photo légère.

- **Le client** la tient dans Mon compte (le gestionnaire de la société écrit,
  tout membre lit) ; **l'équipe** la tient depuis la fiche client, dans le menu
  de chaque adresse.
- On **ajoute** une étape en fin de liste, on la **refait** (titre, texte,
  photo remplacée ou retirée), on la **monte** ou la **descend**, on la
  **supprime définitivement**. Vingt étapes au plus.
- **Le livreur** la lit dans « Ma tournée », toujours dans sa dernière version :
  une consigne corrigée par le client lui parvient, même en route.

Décidé par Hugo le 2026-09-15 : « possibilité de supprimer définitivement, si
on se trompe on refait l'étape […] faisable côté client et admin », et « on
devrait créer un aggregat procédure de livraison ».

## Partie 2 — technique

### L'agrégat `DeliveryProcedure`

`apps/lfd-api/src/lafoliecoffee/account/domain/entities/delivery-procedure.ts`.
Une procédure par adresse, racine d'agrégat, ses étapes dessous. Elle refuse :
plus de 20 étapes (`DELIVERY_PROCEDURE_MAX_STEPS`, copie dans
`@lfd/contracts`), une étape inconnue, un ordre qui n'est pas une permutation
exacte (409, qui dit de recharger). Titre et texte sont validés par
`DeliveryStepContent`. La mécanique de liste ordonnée, bornée, permutée
exactement est celle de `lafoliecoffee/shared/photo-cards/` (`PhotoCardList`),
partagée avec les notes du commercial ; la procédure y entre en paramètres
(`STEP_LIST_RULES` : borne, ajout en fin, ses propres refus).

- Tables `delivery_procedures` et `delivery_procedure_steps`
  (`prisma/schema/public/account.prisma`, migration additive
  `20260915160000_procedure_de_livraison`). `address_id` unique,
  `company_id` porté pour le mur.
- **Pas d'index unique sur `(procedure_id, position)`** : un réordonnancement
  réécrit toutes les positions, et un unique non différé ferait échouer
  l'échange de deux lignes. L'agrégat réécrit `0..n-1` à chaque `save`.
- La procédure naît à la première étape ; une adresse sans procédure se lit
  comme une procédure vide. Le numéro affiché est `position + 1`, jamais
  stocké.
- **Le mur** : lectures et écritures de l'adaptateur Prisma portent
  `companyId` dans le `where`, y compris les écritures d'étapes ; un e2e vérifie
  qu'un identifiant d'une autre société ne touche rien.

### La suppression définitive d'une étape

La racine ne se supprime jamais ; une **étape** se supprime physiquement, avec
sa photo. C'est une exception à « pas de DELETE physique » : une consigne
d'accès périmée n'a rien d'opposable, et la garder mettrait sous les yeux du
livreur un code de portail changé. Le JSDoc de `removeStep` le dit.

### La photo

- Une au plus par étape. **Écran** : réduite avant envoi (1600 px de grand
  côté, JPEG 0,8, seconde passe à 0,6 au-delà d'1 Mo), dans `@lfd/b2b-ui`.
- **Serveur** : `DeliveryStepPhoto` (`domain/value-objects/delivery-step-photo.ts`)
  — non vide, 1 Mo au plus, JPEG ou PNG reconnu aux octets, dimensions
  lisibles ; limite multipart dure à 2 Mo.
- **Stockage** : `DocumentStore`, bucket privé du client (une photo de porte
  avec son code n'est pas publique), clé
  `companies/{companyId}/delivery-procedures/{addressId}/{stepId}-{ulid}` ; le
  ulid change à chaque dépôt et sert de révision (`?rev=` côté écran).
- **Ordre des gestes** : valider, ranger, puis charger, muter, sauver en unité
  de travail ; si le `save` échoue, l'objet neuf est supprimé (journalisé).
  Après validation, l'ancienne clé est supprimée ; un échec se journalise sans
  faire échouer la requête.
- **Lecture** : la route sert les octets, `Content-Type` relu dans les octets,
  `nosniff`, `Cache-Control: private, max-age=31536000, immutable`.

### Qui écrit, qui lit

- **Client** : `company-delivery-procedure.controller.ts` — lecture tout
  membre, écriture gestionnaire (`ensureCompanyAdmin`). Une adresse hors du
  carnet ou archivée rend `CompanyAddressNotFoundError` (404).
- **Staff** : `admin-company-delivery-procedure.controller.ts`, sous
  `@AdminSurface("delivery_procedures")`, sa ressource propre ; le même
  contrôleur règle « dépôt autorisé » et la règle de la porte
  ([`../livreur/a-la-porte.md`](../livreur/a-la-porte.md)).
- **Le journal** : chaque geste, client ou staff, publie en transaction
  `company.delivery_procedure_edited`, charge `{ address, action }`, six
  actions : `step_added`, `step_revised`, `step_photo_replaced`,
  `step_photo_removed`, `step_removed`, `reordered`. La charge dit quel geste,
  jamais ce qui a été écrit : un titre peut porter un code de portail.
- **Le livreur** : « Ma tournée » (`delivery_driving`) lit la procédure de
  chaque arrêt **vivante** par `delivery/channels/commerce/delivery-procedures.reader.ts`,
  que le commerce implémente sous le mur `(adresse, société)`, et sert la photo
  par une route murée du livreur
  ([`../livreur/app-coursier-ma-tournee.md`](../livreur/app-coursier-ma-tournee.md), MT-D5 v2).

### Les routes

Client sous `/companies/:companyId`, staff sous `/admin/companies/:companyId`,
chemins identiques ensuite ; contrat `packages/contracts/shared/src/delivery-procedure.ts`.
La vue d'adresse porte `procedureStepCount`.

| Verbe  | Chemin                                                         | Corps                                                      | Réponse                           |
| ------ | -------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------- |
| GET    | `/delivery-addresses/:addressId/procedure`                     | —                                                          | `DeliveryProcedureView`           |
| POST   | `/delivery-addresses/:addressId/procedure/steps`               | multipart `title`, `body`, fichier `photo`?                | 201 `CreatedDeliveryStepResponse` |
| PATCH  | `/delivery-addresses/:addressId/procedure/steps/:stepId`       | multipart `title`, `body`, `removePhoto`, fichier `photo`? | 204                               |
| DELETE | `/delivery-addresses/:addressId/procedure/steps/:stepId`       | —                                                          | 204                               |
| PUT    | `/delivery-addresses/:addressId/procedure/order`               | JSON `DeliveryProcedureOrderPayload`                       | 204                               |
| GET    | `/delivery-addresses/:addressId/procedure/steps/:stepId/photo` | —                                                          | octets de l'image, 404 sans photo |

### Les écrans

- **`@lfd/b2b-ui`** : l'éditeur partagé `lfd-delivery-procedure-editor` parle à
  un port `DeliveryProcedureGateway` que chaque application fournit (les
  routes diffèrent, l'écran non). Monter et descendre par deux boutons, pas de
  glisser-déposer : ils marchent au doigt comme au clavier. « Supprimer »
  confirme en disant « définitivement ». `canEdit` absent : lecture seule.
- **Back-office** : entrée « Procédure de livraison » dans le menu de chaque
  adresse de `lfd-company-addresses-card`, « N étapes » sous l'adresse.
- **Boutique** (`apps/lfc-ecommerce-frontend`, Mon compte) : « Procédure de
  livraison · N étapes » sous chaque adresse, l'éditeur en dialogue
  (`dialogSide()`), copies fr, en, it.

## Reste à faire

- **La vraie vignette.** La liste affiche la photo **pleine taille** (jusqu'à
  1 Mo, une requête authentifiée par étape). Les notes du commercial ont une
  vignette stockée ; la procédure n'en a pas côté API. Il faut d'abord stocker
  une vignette au dépôt et la servir, puis passer l'éditeur en affichage
  vignette — la réduction côté écran (`PhotoReductionPolicy.thumbnail`) existe.
