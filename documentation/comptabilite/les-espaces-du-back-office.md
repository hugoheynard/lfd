# Les espaces du back-office : la société (Comptabilité), La Folie Coffee, et les autres

## Partie 1 — l'explication simple

Le back-office est coupé en **espaces**, choisis par un sélecteur en tête du
menu. Le premier découpage sépare **la société** de **La Folie Coffee** : les
entités juridiques, la suite des factures, le compte en banque restent les
mêmes le jour où une autre application vend ; elles vivent dans l'espace
**Comptabilité** (clé `finance`, adresses `/finance/…`). Ce qui n'a de sens
que pour La Folie Coffee — prélèvement de ses clients, clôtures, rattrapages —
reste dans l'espace La Folie Coffee (adresses `/comptabilite/…`).

```mermaid
flowchart TB
  S{{"Sélecteur en tête du menu"}}
  S --> LFC["La Folie Coffee<br/>ventes, production, livraison,<br/>prélèvement des clients"]
  S --> FIN["Comptabilité (la société)<br/>entités, factures, Chorus,<br/>liens de paiement"]
  S --> AN["Analytics"]
  S --> FS["Folie Shop"]
  S --> MED["Médiathèque"]
  S --> OPS["Ops"]
  S --> ADM["Admin"]
```

Trois règles :

1. **Le critère de tri** : une vue va dans Comptabilité si elle aurait le même
   sens pour une autre application qui vend. Le critère dit où va une vue ; le
   code dit quand : une vue dont la mécanique vit encore dans le commerce
   (`lafoliecoffee/accounting`) peut rester côté La Folie Coffee.
2. **L'espace se déduit de l'adresse.** Une ancienne adresse `/comptabilite/…`
   d'une vue déménagée redirige pour toujours : un lien parti (cloche,
   favori) continue de marcher.
3. **On ne voit que les espaces qu'on peut ouvrir.** Un espace n'apparaît au
   sélecteur que si l'une de ses entrées est ouverte à l'utilisateur.

Ce découpage est un **rangement d'écrans**, pas un déménagement de code :
une vue Comptabilité peut lire une route servie par le commerce, tant que
cette route n'est pas convertie vers son bloc propriétaire.

## Partie 2 — technique

### Les espaces

`apps/lfd-backoffice-frontend/src/app/shared/app-spaces/app-spaces.ts` :
la table `APP_SPACES` (`key`, `label`, `description`, icône, teinte,
`landing`, `prefixes`) et `spaceOfUrl(url)` — le plus long préfixe gagne,
`lfc` par défaut.

| Clé          | Libellé         | Préfixe        | Ouvert par                                               |
| ------------ | --------------- | -------------- | -------------------------------------------------------- |
| `lfc`        | La Folie Coffee | (défaut)       | une entrée LFC ouverte (`canSeeLfc`)                     |
| `finance`    | Comptabilité    | `/finance`     | `company_finance`, `b2b_accounting` ou `manual_invoices` |
| `analytics`  | Analytics       | `/analytics`   | `b2b_growth:read`                                        |
| `folie-shop` | Folie Shop      | `/folie-shop`  | ses vues                                                 |
| `media`      | Médiathèque     | `/mediatheque` | `media_library:read`                                     |
| `ops`        | Ops             | `/sante`       | `ops_health:read`                                        |
| `admin`      | Admin           | `/admin`       | les droits des vues Admin (`canSeeAdmin`)                |

- `AppSpaceStore` (`shared/app-spaces/app-space.store.ts`) dérive l'espace
  actif de l'URL du routeur, jamais d'un état mémorisé, et liste les espaces
  ouverts à l'utilisateur. `finance-entry.ts` porte l'atterrissage de
  Comptabilité (`financeSpaceEntry`).
- Le sélecteur (`shared/app-space-switcher/`) prend la place de la marque dans
  le créneau `header` du menu principal (`app.html`) : un `fold-dropdown` dont
  le déclencheur est un bouton `foldPopoverTrigger="menu"` ; le panneau, rendu
  dans la top layer, sort du rail replié. Chaque espace y est une tuile
  colorée (icône, nom, description). Le même composant est en tête du lanceur
  mobile. `fold-dropdown-item` n'a ni `checked` ni `aria-current` : l'espace
  ouvert se marque par une icône et un libellé accessible.
- Le menu principal reste écrit à la main dans `app.html`, rangé sous un
  `@if` par espace, dans les deux arbres (rail et lanceur mobile) ; la dette
  « deux arbres de navigation » reste ouverte. Les vues de Comptabilité sont
  au menu principal, chacune selon son droit ; celles d'Analytics au rail
  secondaire (`ANALYTICS_VIEWS`).

### Les vues de Comptabilité (la société)

Routes : `apps/lfd-backoffice-frontend/src/app/finance/finance.routes.ts`.
`/finance` mène au tableau de bord (`finance-dashboard-page`). Vues :
entités juridiques (liste et fiche), récap et fiche des factures, virements
en retard, prélèvement d'essai et nos établissements (sans entrée de menu,
ouverte depuis l'essai), codes comptables, devis et factures libres (une liste), articles,
activités, Chorus Pro, liens de paiement, lien de paiement d'essai. Chaque
route porte le droit exact de ce qu'elle lit (`company_finance:read`,
`b2b_accounting:read`, `collection_test:read`, `manual_invoices:*`,
`pay_link_test:read`).

Les anciennes adresses `/comptabilite/<vue>` redirigent, paramètres et
requête compris (`finance/legacy-finance.redirect.ts`, `LEGACY_FINANCE_REDIRECTS`,
monté dans `comptabilite/comptabilite.routes.ts`). Les deux notifications que
l'API écrit avec une adresse du back-office visent `/finance/…` :
`legal-entities/creditor/application/handlers/ring-creditor-account-review.handler.ts`
et `payment/link/test/domain/pay-link-test-subject.ts`.

### Les vues de La Folie Coffee

`comptabilite/comptabilite.routes.ts` : `/comptabilite` mène à la procédure de
prélèvement (une page à trois onglets avec les clôtures et les blocages),
puis les rattrapages et le dossier de facturation (sans entrée de menu, ouvert
depuis la facture et l'aperçu de la procédure). Redirigées ailleurs :
`tableau-de-bord` → la procédure de prélèvement, `pointage` → Commandes ›
À pointer, `surtaxe-de-retard` → Réglages › Commandes,
`planche-des-documents` → Réglages › Comptabilité.

### La fiche d'une entité, en deux

- **Fiche Comptabilité** (`/finance/entites-juridiques/:id`) : lit
  `GET admin/legal-entities/:id`, servi par `legal-entities`
  (`LegalEntityRecordView`) ; porte identité, TVA, ICS, compte créancier et sa
  revue, archivage, conditions imprimées, préfixe des factures
  (`GET admin/accounting/legal-entities/:id/invoice-issuer`, servi par
  `invoicing`, `InvoiceIssuerView`) et logo.
- **Fiche La Folie Coffee** (`/comptabilite/entites/:id/prelevement`) : lit la
  route du commerce et porte le mandat, les modes de facturation, le
  calendrier, le prélèvement automatique, l'échéance du virement.
- **La déclaration d'une entité reste au commerce**
  (`POST admin/accounting/legal-entities`) : son handler enchaîne, dans une
  transaction, la société, l'émetteur de factures et les réglages de
  prélèvement, ce que `legal-entities` ne peut pas importer. Le jour où une
  seconde application vendra, elle deviendra un canal déclaré par
  `legal-entities`.

### Le droit `company_finance`

- Valeur de `StaffResource`
  (`apps/lfd-api/prisma/schema/public/staff.prisma`, migration
  `20261210120000_ressource_finance_de_la_societe`), accordée aux rôles à
  l'écran par Hugo le 2026-12-10, jamais par la migration.
- `@AdminSurface` accepte une liste de ressources
  (`apps/lfd-api/src/platform/auth/admin-surface.decorator.ts`) : l'action se
  déduit toujours du verbe. Les contrôleurs que seuls des écrans de
  Comptabilité lisent n'acceptent que `company_finance` : la fiche des
  entités (`legal-entities/entity/http/admin-legal-entity-records.controller.ts`),
  Chorus (`invoicing/transmission/http/admin-chorus-deposits.controller.ts`),
  les liens de paiement (`lafoliecoffee/payments/http/admin-payment-links.controller.ts`,
  `lafoliecoffee/orders/http/admin-order-payment-links.controller.ts`,
  `lafoliecoffee/payments/http/admin-accounting-settings.controller.ts`),
  l'export VE3 (`lafoliecoffee/accounting/http/admin-ledger-export.controller.ts`),
  les codes comptables, les réglages et les activités de la facture libre
  (`admin-ledger-accounts`, `admin-manual-invoice-settings`, `admin-accounting-activities`).
- Le récap et la fiche des factures, l'émetteur, le logo et la déclaration
  restent sous `b2b_accounting` : leurs routes sont aussi lues par des écrans
  La Folie Coffee (fiche client, commande, procédure de prélèvement).
- La porte `admin-surface-write-not-read` (`dev-toolbox/gates/`) refuse, sur
  un contrôleur à plusieurs ressources, une écriture dont la permission
  explicite demande `:read`.
- `company_finance` ouvre l'espace ; il ne remplace pas les droits plus
  étroits (`pay_link_test`, `collection_test`, `manual_invoices`, ceux de
  l'Admin).

## Reste à faire

- Convertir vers leur bloc propriétaire les routes du commerce que lit
  Comptabilité (récap des factures, liste et déclaration des entités) ; c'est
  la « conversion invoicing sur ordre », et le resserrement de leurs droits
  la suit.
- Le prélèvement passerait le critère de la société : il rejoindra
  Comptabilité quand sa mécanique sortira du commerce.
- Un état `checked` (`menuitemradio`) sur `fold-dropdown-item`, petit
  chantier fold facultatif.
- Non vérifié : les e2e front qui naviguent encore vers `/comptabilite/…`.
