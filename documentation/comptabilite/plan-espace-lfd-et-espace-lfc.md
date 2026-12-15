# Plan — deux espaces au back-office : Finance (la société), et La Folie Coffee

> 🟡 **Bâti et en production le 2026-12-10** (L0 à L5). `company_finance`
> accordé aux rôles par Hugo le 2026-12-10 ; **resserré** le même jour : les
> contrôleurs Finance seuls n'acceptent plus que `company_finance`. Le récap
> et la fiche des factures, l'émetteur, le logo et la déclaration restent sous
> `b2b_accounting` (routes partagées avec La Folie Coffee). Ce plan devient
> une doc d'état.

> ✅ **Un troisième espace, Analytics, en production depuis le 2026-12-11** (demandé par
> Hugo) : voir § 2.11.

## Partie 1 — l'idée, simplement

Aujourd'hui le back-office est **une seule application** : tout ce qu'on voit
est « La Folie Coffee », y compris la comptabilité. Or une partie de la
comptabilité n'appartient pas à La Folie Coffee : **la société** (ses entités
juridiques, sa suite de factures, son compte en banque) restera la même le jour
où une autre application vendra.

On coupe donc le back-office en **deux espaces**, choisis par un sélecteur en
haut du menu :

```mermaid
flowchart TB
  S{{"Sélecteur en tête du menu"}}
  S -->|"La Folie Coffee"| LFC
  S -->|"Finance — la société"| FIN

  subgraph LFC["Espace La Folie Coffee (le menu d'aujourd'hui)"]
    direction TB
    C1["Commercial · Commandes · Reliquats"]
    C2["Production · Livraison · Colisage · Comptoir"]
    C3["Catalogue · Gestion boutique · Réglages"]
    C4["Comptabilité LFC<br/>prélèvement, virements en retard,<br/>pointage, surtaxe, dossier de facturation"]
  end

  subgraph FIN["Espace Finance (neuf)"]
    direction TB
    D1["Entités juridiques<br/>identité, logo, compte créancier"]
    D2["Factures et avoirs<br/>récap, téléchargement, export VE3, Chorus Pro"]
    D3["Encaissement<br/>liens de paiement et leur essai"]
    D4["Admin<br/>staff, rôles, journal"]
  end
```

Trois règles simples :

1. **Le critère de tri** : une vue va dans Finance si elle aurait le **même sens
   pour une autre application qui vend**. Une facture oui ; le blocage du
   prélèvement d'un client au crédit mensuel LFC non. ⚠️ Le prélèvement
   lui-même passerait le critère, mais sa mécanique vit encore dans le commerce
   (`lafoliecoffee/accounting`) : il reste LFC **tant que son code y reste**, et
   rejoindra Finance avec lui. Le critère dit où va une vue ; le code dit quand.
2. **Les vues de la société prennent une adresse `/finance/…`**, et l'ancienne
   adresse `/comptabilite/…` redirige pour toujours : un lien déjà parti (une
   notification de la cloche, un favori) continue de marcher. Le sélecteur se
   règle tout seul d'après l'adresse ouverte.
3. **Qui n'a accès qu'à un côté ne voit pas de sélecteur.** Le commercial
   travaille dans La Folie Coffee et lit ses chiffres dans Analytics (§ 2.11) ;
   la comptable vit surtout dans Finance.

### Ce que la vérification a appris (et qui limite le premier pas)

Le front range bien les vues ; **le backend, lui, ne les sert pas encore depuis
les blocs transverses**. Sur les routes `admin/accounting/*` relevées le
2026-12-10, la grande majorité est servie par `lafoliecoffee/accounting` — y
compris le récap des factures, l'export VE3 et sept contrôleurs montés sous
`admin/accounting/legal-entities`. Seuls l'identité, le logo, le compte
créancier, l'émetteur, le téléchargement des pièces, Chorus et l'essai de lien
de paiement viennent de `legal-entities`, `invoicing` ou `payment`.

```mermaid
flowchart LR
  subgraph Front["Back-office : espace visé"]
    FL["Espace Finance"]
    FC["Espace LFC"]
  end
  subgraph Back["API : bloc qui sert la route aujourd'hui"]
    T["legal-entities · invoicing · payment<br/>(transverses)"]
    A["lafoliecoffee/accounting<br/>(application)"]
  end
  FL -->|"identité, créancier, pièces, Chorus"| T
  FL -.->|"récap factures, export VE3<br/>à convertir plus tard"| A
  FC --> A
```

**Conséquence assumée** : ce chantier est un **rangement d'écrans**, pas un
déménagement de code. Une vue Finance peut, un temps, lire une route servie par le
commerce (flèche pointillée) ; la conversion de ces routes vers `invoicing` est
le point ouvert « conversion invoicing sur ordre », hors de ce plan. Le
rangement ne la précipite pas, et ne la bloque pas.

## Partie 2 — technique, vérifiée dans le code

### 2.1 L'existant (ouvert le 2026-12-10)

- Le menu principal est **écrit à la main** dans
  `apps/lfd-backoffice-frontend/src/app/app.html` (`fold-menu railPrimary`,
  une entrée `fold-menu-item` par destination, la marque `rail-brand` dans le
  créneau `header`), et **une deuxième fois** dans les tuiles
  `fold-nav-launcher` du mobile (dette connue, CLAUDE.md du back-office).
- Les vues des espaces sont des **tables** dans
  `shared/workspace-rail/workspaces.ts` (`WORKSPACES`, `COMPTABILITE_VIEWS`,
  `ADMIN_VIEWS`…), lues par le rail secondaire et le lanceur mobile.
- L'espace Comptabilité : `comptabilite/comptabilite.routes.ts`, garde
  `b2b_accounting:read` à l'entrée ; quinze entrées dans `COMPTABILITE_VIEWS`,
  davantage de routes (fiches, redirections).
- fold-ng offre `fold-view-toggle` (choix unique segmenté) ; reste à vérifier
  son rendu dans le rail **replié** du `fold-menu`.

### 2.2 Le tri vue par vue

Bloc = celui qui sert la route principale de la vue aujourd'hui.

| Vue (`/comptabilite/…`)                                  | Bloc qui la sert                                                      | Espace                  | Note                                                                                                                             |
| -------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `entites-juridiques` (liste)                             | `lafoliecoffee/accounting` (`admin-legal-entities`)                   | **Finance**             | liste et déclaration ; à convertir vers `legal-entities` plus tard                                                               |
| `entites-juridiques/:id` (fiche)                         | mixte                                                                 | **coupée en deux**      | voir § 2.3                                                                                                                       |
| `recap-des-factures`, `factures/:id`                     | `lafoliecoffee/accounting` + `invoicing` (téléchargement)             | **Finance**             | une seule suite par société                                                                                                      |
| export VE3 (bouton du récap)                             | `lafoliecoffee/accounting` (`admin-ledger-export`)                    | **Finance**             | suit le récap                                                                                                                    |
| `chorus-pro`                                             | `invoicing/transmission`                                              | **Finance**             |                                                                                                                                  |
| `liens-de-paiement`                                      | `lafoliecoffee/payments`, `lafoliecoffee/orders`                      | **Finance**             | décidé par Hugo le 2026-12-10 (Q4) : un lien recevra une destination au choix ; servi par le commerce tant que ce n'est pas bâti |
| `lien-de-paiement-d-essai`                               | `payment/link/test`                                                   | **Finance**             | essai du moyen, sans commande                                                                                                    |
| `prelevement-d-essai`, `nos-etablissements`              | `lafoliecoffee/accounting` (`collection-tests`, `own-establishments`) | **LFC**                 | le prélèvement vit dans le commerce tant que sa mécanique n'est pas sortie (CLAUDE.md, `payment`)                                |
| `procedure-de-prelevement` (+ `:id`, `entite/:entityId`) | `lafoliecoffee/accounting`                                            | **LFC**                 |                                                                                                                                  |
| `blocages-prelevement`                                   | `lafoliecoffee/account`                                               | **LFC**                 | crédit mensuel des clients                                                                                                       |
| `virements-en-retard`                                    | `lafoliecoffee/accounting` (`transfer-invoices/unpaid`)               | **LFC**                 | conditions de paiement LFC                                                                                                       |
| `pointage`, `pointage/restaurants`, `rattrapages`        | `lafoliecoffee/accounting/adjustments`                                | **LFC**                 |                                                                                                                                  |
| `surtaxe-de-retard`                                      | commerce (`b2b_late_fee`)                                             | **LFC**                 |                                                                                                                                  |
| `dossier-de-facturation`, `arretes-de-facturation/:id`   | `lafoliecoffee/accounting`                                            | **LFC**                 | bons, retraits, livraisons LFC                                                                                                   |
| `planche-des-documents`                                  | sept blocs (`admin/document-specimens`)                               | **LFC**                 | bons LFC surtout ; la facture Factur-X y figure aussi                                                                            |
| `tableau-de-bord`                                        | `lafoliecoffee/accounting`                                            | **LFC**, puis à scinder | un tableau de bord Finance naîtra avec l'espace, sur des lectures déjà publiées                                                  |
| Réglages › facturation automatique                       | `lafoliecoffee/accounting` (`monthly-invoices/autopilot`)             | **LFC**                 | reste dans Réglages                                                                                                              |
| Admin (staff, rôles, journal…)                           | `staff`                                                               | **Admin**               | son propre espace depuis le 2026-12-11 (§ 2.12) ; adresses `/admin/…` inchangées                                                 |

**Le tri du 2026-12-15 (décidé par Hugo, en production le même jour)** remplace les lignes concernées du
tableau ci-dessus :

| Vue                                                | Où elle est                                                                 |
| -------------------------------------------------- | --------------------------------------------------------------------------- |
| `virements-en-retard`                              | Finance, `/finance/virements-en-retard`                                     |
| `prelevement-d-essai`                              | Finance, `/finance/prelevement-d-essai`                                     |
| `nos-etablissements`                               | Finance, sans entrée de menu, ouverte depuis l'essai                        |
| `surtaxe-de-retard`                                | Réglages › Commandes, `/reglages/commandes/surtaxe-de-retard`, même droit   |
| `planche-des-documents`                            | Réglages › Comptabilité, `/reglages/comptabilite/documents`                 |
| `dossier-de-facturation`                           | LFC, sans entrée de menu : depuis la facture et l'aperçu de la procédure    |
| `tableau-de-bord`                                  | retiré ; son calendrier des rythmes ouvre la procédure de prélèvement       |
| `pointage`                                         | [Commandes › À clore](../commandes/back-office/plan-validation-finale.md)   |
| `procedure-de-prelevement`, `blocages-prelevement` | LFC, une seule page à trois onglets (avec `clotures`), sans menu secondaire |

Chaque ancienne adresse redirige. Les exports CSV du tableau de bord sont dans
Comptes clients et dans le Catalogue publié.

### 2.3 La fiche d'une entité, coupée en deux

⚠️ **La fiche se charge aujourd'hui par une seule route du commerce**
(`detail/legal-entity-detail-page.ts:177`, `this.api.one(id)` →
`lafoliecoffee/accounting`, `admin-legal-entities`), et cet objet nourrit
toutes les cartes ; déclarer, corriger et archiver passent par la même. Couper
l'écran sans couper ce chargement laisserait la fiche Finance dépendre du commerce
pour s'afficher. D'où **L3a** : `legal-entities` publie la lecture de la fiche
(identité, statut, archivage) et ses gestes, servis par lui ; **L3b** seulement
coupe l'écran. Tant que L3a n'est pas bâti, la fiche reste entière, sous
`/finance/…`, avec ses cartes LFC.

**L3a bâti le 2026-12-10** : `GET admin/legal-entities` et
`GET admin/legal-entities/:id`, servis par `legal-entities`, rendent
`LegalEntityRecordView` (la société seule, mêmes noms de champs que
`LegalEntityView`, qui ne change pas). **La déclaration reste au commerce**
(décision de conception du 2026-12-10) : son handler enchaîne, dans une seule
transaction, la déclaration de la société, l'ouverture de l'émetteur au bloc
`invoicing` et les réglages de prélèvement du commerce ; `legal-entities` ne
peut importer ni l'un ni l'autre. Le bouton « Déclarer une entité » de Finance
appelle donc toujours `POST admin/accounting/legal-entities`. Le jour où une
seconde application vendra, cette déclaration deviendra un canal déclaré par
`legal-entities` que chaque application implémente.

**L3b bâti le 2026-12-10** : la fiche Finance
(`/finance/entites-juridiques/:id`) lit `admin/legal-entities/:id` et porte
identité, TVA, ICS, compte créancier et sa revue, archivage ; la fiche LFC
(`/comptabilite/entites/:id/prelevement`) lit l'ancienne route et porte le
mandat, les modes de facturation, le calendrier, le prélèvement automatique,
l'échéance du virement. Les conditions imprimées, le préfixe des factures
et le logo sont sur la fiche Finance : `invoicing` sert
`GET admin/accounting/legal-entities/:id/invoice-issuer` (`InvoiceIssuerView`,
dont `missingToInvoice`, phrasé par `invoicing` lui-même), et le logo a sa
carte. Ces trois cartes exigent `b2b_accounting` : leurs contrôleurs servent
aussi l'échéance du virement et le prélèvement, côté LFC.

Sur `entites-juridiques/:id`, deux familles de routes cohabitent :

- **la société** — identité, logo, compte créancier et sa revue, émetteur de
  factures, conditions imprimées de la facture (`invoice-terms-card`)
  (`legal-entities/entity`, `legal-entities/creditor`, `invoicing/issuer`)
  → **fiche Finance** ;
- **le prélèvement LFC sur ce créancier** — défauts du mandat, schéma,
  pré-notification, calendrier, plafonds de la banque, prélèvement automatique,
  exports RIB et mandats, modes de facturation, moyens des payeurs
  , virements reçus et échéance du virement (`transfer-due-card`, route
  `…/bank-transfers`) (`lafoliecoffee/accounting`) → **onglet de la Comptabilité LFC**, ouvert par
  entité (`/comptabilite/procedure-de-prelevement/entite/:entityId` existe
  déjà comme porte d'entrée par entité).

La fiche Finance porte un lien « Prélèvement La Folie Coffee sur cette entité »
quand l'utilisateur a le droit ; la fiche LFC rappelle l'entité par son nom et
renvoie à la fiche Finance.

### 2.4 Le sélecteur

```mermaid
sequenceDiagram
  participant U as Staff
  participant R as Routeur
  participant S as AppSpaceStore
  participant M as Menu principal
  U->>R: ouvre /comptabilite/entites-juridiques/E1 (notification de la cloche)
  R->>R: redirige vers /finance/entites-juridiques/E1
  R->>S: l'URL appartient à l'espace Finance
  S->>M: affiche les entrées de Finance
  U->>S: choisit La Folie Coffee
  S->>R: navigue vers l'atterrissage LFC
  S->>M: affiche les entrées de LFC
```

- **L'espace actif se déduit de l'URL**, jamais d'un état mémorisé : une table
  `APP_SPACES` dit, pour chaque espace, ses préfixes d'URL et ses entrées de
  menu. La préférence enregistrée ne sert qu'à l'atterrissage sur `/`.
- **Les droits ne se recopient pas.** Une entrée de `APP_SPACES` porte le
  `needs` de la vue qu'elle ouvre — le même que le `permissionGuard` de sa
  route, comme `WorkspaceView` le fait déjà — et un spec vérifie que chaque
  entrée et sa route disent le même droit. Un espace n'apparaît au sélecteur
  que si l'une de ses entrées est ouverte : quelqu'un qui n'a que l'Admin ne
  voit pas l'espace Finance.
- **Une seule table pour le rail ET le lanceur mobile.** Décrire le menu par une
  table, comme `WORKSPACES`, solde au passage la dette « deux arbres de
  navigation » pour ce qui bouge ici.
- **Emplacement : le créneau `header` du menu principal**, à la place de la
  marque (`app.html`, `<a header class="rail-brand">`) — décidé avec Hugo le
  2026-12-10. La marque **devient** le sélecteur : sa pastille dit l'espace
  ouvert (« LFC », « FIN »), le nom de l'espace la suit quand le menu est
  déployé, et un clic ouvre un `fold-dropdown` qui liste les espaces ouverts à
  l'utilisateur. Replié, il ne reste que la pastille : le sélecteur tient dans
  la largeur du rail, ce qu'un `fold-view-toggle` à deux segments ne ferait pas
  — et un troisième espace n'ajoute qu'une ligne au menu déroulant.
- **Le retour à l'accueil** que portait la marque passe dans le menu déroulant
  (chaque espace y mène à son atterrissage).
- **Mobile** : le même sélecteur en tête du lanceur `fold-nav-launcher`.
- **L0, lu dans `fold-ng` 0.39.1 le 2026-12-10 : aucun chantier fold n'est
  nécessaire.**
  - `fold-menu` projette `[header]` : un `<fold-dropdown header>` y prend la
    place de `<a header class="rail-brand">`.
  - Le panneau de `fold-dropdown` est un `fold-popover` rendu dans la **top
    layer** (attribut `popover`) : il sort du rail replié sans être coupé par
    son `overflow`, et se replace seul s'il manque de place.
  - Le déclencheur doit être un vrai contrôle focalisable portant
    `foldPopoverTrigger="menu"` : un `<button>` qui contient la pastille et,
    menu déployé, le nom de l'espace. Clavier (↑/↓, `Échap`), focus rendu au
    déclencheur et `role="menu"` sont fournis par fold.
  - `fold-dropdown-item` émet `(selected)` et ne connaît pas de lien : le choix
    d'un espace fait `router.navigate` vers son atterrissage.
  - **Une limite** : `fold-dropdown-item` n'a ni `checked` ni `aria-current`.
    L'espace ouvert se marque par son icône (`check`) et par un libellé
    accessible (« Finance, espace ouvert »). Un état `checked`
    (`menuitemradio`) serait plus juste : petit chantier fold **facultatif**,
    qui ne bloque pas L1.
  - Non éprouvé à l'écran : rien n'est bâti tant que L1 n'a pas commencé.
- **Visibilité** : le sélecteur ne s'affiche que si l'utilisateur ouvre au moins
  une entrée de chaque espace.

### 2.5 Adresses (en release : rien ne casse)

- L'espace Finance prend le préfixe **`/finance/…`** : `/finance/entites-juridiques`,
  `/finance/factures`, `/finance/chorus-pro`, `/finance/lien-de-paiement-d-essai`.
- Chaque ancienne adresse `/comptabilite/<vue Finance>` **redirige**, sur le modèle
  de `legacyAdjustmentsRedirect`. Les liens déjà partis par e-mail (factures,
  avis) continuent de marcher.
- Les vues LFC gardent `/comptabilite/…` : rien ne bouge pour elles.
- **Aucune route d'API ne change.** Deux constantes de l'API, en revanche,
  écrivent une adresse du back-office dans une notification persistée, et
  passent à `/finance/…` dans L2 (les notifications déjà écrites passent par la
  redirection) :
  `legal-entities/creditor/application/handlers/ring-creditor-account-review.handler.ts`
  et `payment/link/test/domain/pay-link-test-subject.ts`. Aucune adresse du
  back-office n'a été trouvée dans `mail/templates/` (2026-12-10).

### 2.6 Les droits

- Aujourd'hui tout est sous `b2b_accounting:read`, plus `b2b_accounting_adjustments`,
  `collection_test`, `pay_link_test` et `b2b_late_fee`.
- **Une ressource `company_finance`** (décidé par Hugo le 2026-12-10, Q3),
  ajoutée à `StaffResource` par une migration additive, **accordée à l'écran**
  (`/admin/staff-roles`), jamais par la migration. Trois déploiements :
  1. **étendre** — la ressource existe ; les routes des vues Finance acceptent
     `company_finance` **ou** leur droit actuel ;
  2. **basculer** — Hugo accorde `company_finance` aux rôles à l'écran ; les
     gardes du front lisent `company_finance` ;
  3. **resserrer** — les routes n'acceptent plus que `company_finance`.
- Les droits propres restent : `pay_link_test` sur l'essai, `staff_access` et
  consorts sur l'Admin. `company_finance` ouvre l'espace, il ne remplace pas
  les murs plus étroits.
- Le sélecteur et les redirections, eux, ne changent pas qui voit quoi.

### 2.7 Lots

| Lot | Contenu                                                                                                                       | Rayon                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| L0  | fold : `fold-dropdown` ancré dans le `header` d'un `fold-menu` replié ; sinon créneau fold                                    | fold-ng                                                                                     |
| L1  | `APP_SPACES` + `AppSpaceStore` (espace déduit de l'URL), menu et lanceur lus de la table                                      | `app.html` entier (~1 500 lignes de gabarit, rail et lanceur), `shared/` — le plus gros lot |
| L2  | espace Finance : routes `/finance/…`, `FINANCE_VIEWS`, redirections permanentes, les deux constantes de notification de l'API | `comptabilite/`, routes, 2 fichiers API                                                     |
| L3a | `legal-entities` publie la lecture et les gestes de la fiche                                                                  | API `legal-entities`                                                                        |
| L3b | fiche entité coupée en deux (§ 2.3)                                                                                           | `entites-juridiques/`                                                                       |
| L4  | tableau de bord Finance (factures du mois, Chorus en attente, comptes créanciers à revoir)                                    | neuf                                                                                        |
| L5  | ressource `company_finance` en trois déploiements (§ 2.6) — `vitruve` à nouveau avant de bâtir                                | API + migration + écrans                                                                    |

Tests : un spec par composant neuf ; un spec de la table (chaque préfixe
d'URL appartient à un seul espace, chaque ancienne adresse a sa redirection) ;
les e2e existants des écrans déplacés restent verts sans modification.

### 2.8 Décisions de Hugo (2026-12-10)

- **Q1 — le nom** : **Finance**. Préfixe d'adresse `/finance/…`.
- **Q2 — l'Admin** (staff, rôles, journal) : rangée d'abord dans Finance, elle
  a son propre espace depuis le 2026-12-11 (§ 2.12). Ses adresses `/admin/…`
  restent ; seul le menu change.
- **Q3 — un droit propre** : **`company_finance`** (§ 2.6, L5).
- **Q4 — les liens de paiement** : **Finance**, puisqu'un lien recevra une
  destination au choix. La destination n'est pas bâtie : la vue déménage,
  ses routes restent servies par le commerce jusque-là.
- **Q5 — le Catalogue** : **La Folie Coffee** pour le moment, seule application
  qui a un catalogue.

### 2.9 Conception arrêtée pour L1 + L2 (2026-12-10)

Bâtis ensemble : un sélecteur sans espace Finance n'aurait rien à proposer.

- **Rayon réduit** (décision de conception, 2026-12-10) : le menu écrit à la
  main dans `app.html` **reste écrit à la main**. Le réécrire en table
  (~1 500 lignes, rail et lanceur) toucherait chaque entrée qui marche pour un
  gain qui n'est pas celui du chantier ; c'est la dette « deux arbres de
  navigation », qui reste ouverte. L1 **range** les entrées existantes sous
  deux blocs `@if (space() === …)`.
- **`apps/lfd-backoffice-frontend/src/app/shared/app-spaces/app-spaces.ts`** : la table `APP_SPACES` —
  `{ key: 'lfc' | 'finance', label, mark, landing, prefixes }` — et
  `spaceOfUrl(url)`, le plus long préfixe gagne, `lfc` par défaut.
  Finance : `/finance`, `/admin`. Un spec : chaque préfixe n'appartient qu'à
  un espace, et chaque ancienne adresse Finance redirige.
- **`AppSpaceStore`** : l'espace actif, **dérivé de l'URL** du routeur
  (jamais mémorisé) ; la liste des espaces ouverts à l'utilisateur (Finance si
  une vue Finance ou l'Admin est ouverte ; LFC si une entrée LFC l'est).
- **Le sélecteur** (`shared/app-space-switcher/`) remplace
  `<a header class="rail-brand">` quand deux espaces sont ouverts ; sinon la
  marque reste telle quelle. `fold-dropdown` + bouton `foldPopoverTrigger="menu"`
  (§ 2.4). Même composant en tête du lanceur mobile.
- **Menu Finance** : « Comptabilité » → `/finance` (rail secondaire
  `FINANCE_VIEWS`), « Admin » → `/admin`. **Menu LFC** : tout le reste, dont
  « Comptabilité » → `/comptabilite`, réduit aux vues LFC.
- **Routes** `apps/lfd-backoffice-frontend/src/app/finance/finance.routes.ts` : `entites-juridiques` (+ `:id`),
  `recap-des-factures`, `factures/:id`, `chorus-pro`, `liens-de-paiement`,
  `lien-de-paiement-d-essai` — **mêmes composants, mêmes gardes** qu'aujourd'hui
  (`b2b_accounting:read` à l'entrée, `pay_link_test:read` sur l'essai).
  `/finance` mène aux entités juridiques jusqu'à L4. Les anciennes adresses
  `/comptabilite/<vue>` redirigent, paramètres et requête compris.
- Les `routerLink` internes vers ces vues passent à `/finance/…` ; les deux
  constantes de notification de l'API aussi (§ 2.5).

### 2.10 Conception de L5 — le droit `company_finance` (2026-12-10, à contredire)

**Ce que le droit ouvre** : les écrans de l'espace Finance — entités
juridiques, récap et fiche des factures, export VE3, Chorus Pro, liens de
paiement. Pas l'Admin, qui garde ses droits (`staff_access` et voisins) ; pas
l'essai de lien, qui garde `pay_link_test`.

**Ce qui existe pour le faire** (lu le 2026-12-10) :

- `StaffResource` est une enum Postgres
  (`apps/lfd-api/prisma/schema/public/staff.prisma`) ; une valeur s'y ajoute
  par migration additive, sans écrire dans `staff_role_definitions` ni dans
  `staff_permission_overrides` (CLAUDE.md, § 3).
- `@AdminSurface(resource)` pose UNE ressource par contrôleur, l'action se
  déduisant du verbe ; `RequireAnyPermission(a, …)` accepte l'une OU l'autre
  sur une méthode
  (`apps/lfd-api/src/platform/auth/admin-surface.decorator.ts`).

**Le problème qui fixe la forme** : plusieurs routes lues par un écran Finance
sont aussi lues par un écran LFC (la fiche entité côté commerce est lue par la
procédure de prélèvement ; le téléchargement des pièces par la fiche client).
Une route partagée ne peut donc pas passer à `company_finance` seul : elle
accepte **l'un ou l'autre**, durablement. Seules les routes que **seul** un
écran Finance lit se resserrent.

**Contredit par `vitruve` le 2026-12-10 — la forme « une permission par
méthode » est abandonnée.** Une permission explicite REMPLACE l'action déduite
du verbe (`staff-access.guard.ts:63-65`, `explicit ?? resourcePermission`) :
poser `RequireAnyPermission` à la main sur 149 méthodes ouvrirait un `POST` en
`:read` à la première faute, sans porte pour le voir, et écraserait les
exigences déjà posées par méthode (`RequirePermission("b2b_accounting:write")`
sur les exports, `RequireAnyPermission` sur les arrêtés).

**Forme retenue (à bâtir seulement après accord de Hugo)**

- **Le mur reste au contrôleur, l'action reste au verbe.** `@AdminSurface`
  accepte une **liste** de ressources : `@AdminSurface("company_finance",
"b2b_accounting")` exige `<l'une>:<action du verbe>`. Fail-closed comme
  aujourd'hui. Les méthodes qui portent une permission explicite la gardent ;
  pour elles, la liste explicite s'écrit en entier, et une porte vérifie
  qu'aucune méthode d'un contrôleur multi-ressource ne demande `:read` sur un
  verbe d'écriture.
- **Seuls les contrôleurs que SEULS des écrans Finance lisent** passent à la
  liste. Un contrôleur partagé avec un écran LFC **ne bouge pas** : pas d'« un
  ou l'autre » durable, donc pas de droit qui ne serait plus qu'un affichage.
  Conséquence assumée : tant qu'un écran Finance lit une route partagée, il
  exige encore `b2b_accounting`, et `company_finance` seul ne suffit pas à y
  travailler. Le resserrement suit la conversion des routes (L3a en est le
  modèle : une route servie par son propriétaire, lue par Finance seul).
- **Migration isolée** : seule dans son dossier,
  `ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS
'company_finance';` sur le modèle de `20261204100000_…`.
- **Ce qu'une ressource neuve touche** : `STAFF_RESOURCES` et ses libellés
  (`packages/contracts/backoffice/src/staff-access.ts`), les portées
  (`staff-resource-scopes.ts`), la graine admin (un test exige qu'elle couvre
  tout), `route-access-table`. L'admin n'est pas calculé : en production, le
  droit s'accorde à l'écran.
- **Le front** : `AppSpaceStore` ouvre Finance sur `company_finance` OU
  `b2b_accounting` ; chaque vue garde le droit exact de la route qu'elle lit.

**Les trois déploiements**, inchangés dans leur principe : étendre (ressource

- contrôleurs Finance-seuls en liste), basculer (à l'écran), resserrer (les
  contrôleurs Finance-seuls n'acceptent plus que `company_finance`).

**Retour arrière** : la valeur d'enum reste, inerte ; les contrôleurs
reprennent leur ressource unique. Aucune donnée n'est déplacée.

#### Contrôleurs Finance seuls (vérifié le 2026-12-10)

Chaque route cherchée dans tout `lfd-backoffice-frontend/src` et
`lfc-ecommerce-frontend/src` (specs exclues), appelant par appelant.

**Retenus** — `@AdminSurface("company_finance", "b2b_accounting")`, aucun n'a de
permission explicite par méthode :

| Contrôleur                                           | Routes                                     | Seul appelant                                                       |
| ---------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------- |
| `legal-entities/…/admin-legal-entity-records`        | `GET admin/legal-entities`, `/:id`         | `legal-entity-records.service` (entités juridiques, liste et fiche) |
| `invoicing/…/admin-chorus-deposits`                  | `admin/accounting/chorus/invoices/*`       | `chorus-deposits.service` (Chorus Pro)                              |
| `lafoliecoffee/payments/…/admin-payment-links`       | `admin/accounting/payment-links`           | `payment-links.service` (liens de paiement)                         |
| `lafoliecoffee/orders/…/admin-order-payment-links`   | `admin/accounting/payment-links/orders`    | idem                                                                |
| `lafoliecoffee/payments/…/admin-accounting-settings` | `GET`/`PUT admin/accounting/settings`      | idem (`free-links`, le plafond d'un lien)                           |
| `lafoliecoffee/accounting/…/admin-ledger-export`     | `GET admin/accounting/ledger-export` (VE3) | `ledger-export-bar` (récap des factures)                            |

**Écartés** — lus aussi par un écran LFC :

| Contrôleur                                                                                                                                                          | Appelant LFC                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `admin-issued-invoices` (récap, fiche facture, renvoi de l'avis)                                                                                                    | `GET admin/companies/:id/invoices` : `fiche-client/issued-invoices-card`, `fiche-client/facturation`, `agent/customer-agent-tools`                                                               |
| `admin-issued-pieces` (PDF, téléchargements, déclarations de paiement)                                                                                              | `GET …/invoices/:id/pdf` : `fiche-client/issued-invoices-card`, `commandes/order-invoices-card`                                                                                                  |
| `admin-card-invoices` (`orders/:id/invoices`)                                                                                                                       | `commandes/order-invoices-card`, `procedure-de-prelevement/card-invoice-signals`                                                                                                                 |
| les contrôleurs `admin/accounting/legal-entities` (identité, logo, compte créancier, banque, exports, émetteur, modes de facturation, pièces, moyen d'encaissement) | `legal-entities.service` et les exports : `procedure-de-prelevement`, `tableau-de-bord`, `rattrapages/closures-tab`, `fiche-client/payer-billing-mode-*`, `fiche-client/collection-means-choice` |

La porte `admin-surface-write-not-read` refuse, sur un contrôleur à plusieurs
ressources, une écriture dont la permission explicite demande `:read`.

### 2.11 L'espace Analytics (2026-12-11)

Les chiffres sortent du menu de La Folie Coffee et prennent leur espace au
sélecteur (tuile violette, préfixe `/analytics`).

- **Le sélecteur** montre, pour chaque espace, une tuile colorée à son icône,
  son nom et ce qu'on y trouve (`description`, `icon`, `tint` dans
  `APP_SPACES`) ; ils remplacent les pastilles de trois lettres du § 2.4.
- **Le menu principal porte une entrée par application** dont on lit les
  chiffres : « La Folie Coffee » seule aujourd'hui. Ses vues — Chiffre
  d'affaires, Croissance, Audiences, Sur mesure, À régler en boutique — sont au **rail secondaire**
  (`ANALYTICS_VIEWS`), et aux tuiles du lanceur mobile, lues de la même table.
- **Routes** : `apps/lfd-backoffice-frontend/src/app/analytics/analytics.routes.ts`,
  une coquille gardée par `b2b_growth:read`, dont les vues héritent. `/analytics`
  mène au chiffre d'affaires
  ([`le-chiffre-d-affaires.md`](../commandes/le-chiffre-d-affaires.md)) ; la
  croissance est à `/analytics/croissance`, les autres adresses n'ont pas changé.
- **Droit inchangé** : qui a `b2b_growth:read` ouvre l'espace, et voit donc le
  sélecteur — le commercial compris.
- **« Export des ventes » reste dans La Folie Coffee** : on y règle des clés de
  lecture, sous son propre droit (`exports`).

### 2.12 Les espaces Médiathèque, Ops et Admin (2026-12-11)

Décidé par Hugo le 2026-12-11 : trois entrées quittent les menus de La Folie
Coffee et de Finance, et prennent chacune leur espace au sélecteur.

| Espace      | Tuile   | Préfixe        | Atterrissage   | Ouvert par                                |
| ----------- | ------- | -------------- | -------------- | ----------------------------------------- |
| Médiathèque | ambre   | `/mediatheque` | `/mediatheque` | `media_library:read`                      |
| Ops         | acier   | `/sante`       | `/sante`       | `ops_health:read`                         |
| Admin       | ardoise | `/admin`       | `/admin`       | les droits des vues Admin (`canSeeAdmin`) |

- **Les adresses ne changent pas**, les droits non plus : seul le menu qui
  s'affiche change. `/sante/apres-deploiement` est dans Ops ;
  `/documentation/mediatheque` reste de la documentation, dans La Folie Coffee.
- **L'Admin n'est plus dans Finance**, qui ne garde que la comptabilité de la
  société : l'atterrissage de Finance (`financeSpaceEntry`) ne mène plus à
  `/admin`, et qui n'a que l'Admin n'ouvre que l'espace Admin. Cela revient sur
  la décision Q2 du 2026-12-10 (l'Admin rangée en Finance).
- **La Folie Coffee ne compte plus ces entrées** pour s'ouvrir (`canSeeLfc`) :
  qui n'a que la Médiathèque n'atterrit pas sur un menu LFC vide.
- Le menu de chaque espace porte son entrée dans les deux arbres, le rail et le
  lanceur mobile.
- **Finance s'appelle « Comptabilité »** au sélecteur (décidé par Hugo le
  2026-12-11) ; sa clé `finance` et ses adresses `/finance` restent. L'Admin
  partie, ses vues (`FINANCE_VIEWS`) sont **au menu principal**, chacune selon
  son droit, et l'espace ne publie plus de rail secondaire (`FinancePage`).

## 3. Objections de `vitruve` (2026-12-10) et leur sort

| Objection                                                                                              | Sort                                                                                                                               |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| BLOQUANT — le plan disait « les adresses ne bougent pas » et les déplaçait sous `/finance/…`           | tranché : elles bougent, l'ancienne redirige pour toujours (règle 2, § 2.5)                                                        |
| BLOQUANT — la fiche entité se charge par une seule route du commerce                                   | L3 coupé en L3a (lecture publiée par `legal-entities`) puis L3b (écran) ; cartes `invoice-terms` et `transfer-due` rangées (§ 2.3) |
| SÉRIEUX — les liens réellement partis sont des notifications de la cloche, écrites par l'API           | les deux constantes passent à `/finance/…` dans L2 ; la mention d'un e-mail de facture est retirée                                 |
| SÉRIEUX — un staff qui n'a que l'Admin verrait un sélecteur vers des 403                               | `APP_SPACES` porte le droit de chaque route, vérifié par spec ; un espace sans entrée ouverte n'apparaît pas (§ 2.4)               |
| SÉRIEUX — l'essai de lien en Finance, l'essai de prélèvement en LFC : tri par bloc, pas par le critère | assumé et écrit : le critère dit où, le code dit quand (règle 1)                                                                   |
| SÉRIEUX — L1 sous-estimé                                                                               | rayon corrigé (§ 2.7)                                                                                                              |
| MINEUR — « quinze vues »                                                                               | précisé : quinze entrées de menu, davantage de routes                                                                              |

Non vérifié : le rendu à l'écran du sélecteur (L1), les e2e
front qui naviguent vers `/comptabilite/…`, et qui sert `mandate-settings`.
