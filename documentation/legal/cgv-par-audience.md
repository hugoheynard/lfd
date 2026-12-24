# Les CGV par audience, leur PDF de référence, et la version acceptée à la commande

> **État : bâti et en production.** Demandé par Hugo le 2026-10-15 ; la case
> « J'accepte les CGV » au panier, le 2026-10-26. Les textes publiés et leurs
> adaptations : [`textes-legaux-en-vigueur.md`](textes-legaux-en-vigueur.md).

## Partie 1 — l'explication simple

Il y a **deux CGV** : celles des particuliers et celles des professionnels.
Chacune a son texte en ligne, découpé en paragraphes pour la lecture, et son
**PDF de référence**, le document produit par les juristes (« notre système
par paragraphe est pour faciliter la lecture en ligne », Hugo, 2026-10-15).
Les deux sont publiques : les CGV pro ne sont pas un secret.

Côté boutique, **une seule page « CGV »** avec un switch Particulier / Pro ;
elle s'ouvre côté pro pour un client pro ou depuis la landing pro, et le côté
se garde dans l'adresse. Un pro n'est jamais servi les CGV particuliers : si
les CGV pro ne sont pas publiées, la page dit « en cours de rédaction ».

À chaque commande, le client **coche** « J'accepte les conditions générales de
vente » au panier. La commande enregistre **quelle version** s'applique : le
texte (pro ou particuliers), sa révision et le PDF en vigueur. Si les CGV ont
changé entre l'affichage du panier et la commande, le serveur refuse et
demande de relire et cocher à nouveau.

```mermaid
sequenceDiagram
    participant C as Client
    participant B as Boutique
    participant S as API
    B->>S: GET content/legal/sales-terms(-pro)
    S-->>B: texte et révision
    C->>B: coche la case, commande
    B->>S: POST /orders avec salesTerms { key, revision }
    S->>S: confronte à la révision en vigueur pour l'audience qui tarife
    S-->>B: 409 si elle a changé, sinon la commande, version figée
```

## Partie 2 — technique

### Les textes

Les mentions vivent dans `public.platform_content` (`key`, `content` JSON,
`revision`) : `sales-terms` pour les particuliers, `sales-terms-pro` pour les
professionnels (`lafoliecoffee/content/infrastructure/prisma-platform-content.repository.ts`).
Elles s'éditent par paragraphe, chaque écriture monte `revision`. Aucune ligne
`sales-terms-pro` n'est semée : son absence rend l'état « en cours de
rédaction », jamais une 404 (`packages/contracts/shared/src/legal-document.defaults.ts`).

Lecture publique : `GET content/legal/:mention`
(`content/http/platform-content.controller.ts`), une adresse par texte ; aucune
adresse ne rend deux contenus selon le lecteur.

### Quelles CGV s'appliquent à une commande

Le serveur seul le décide, d'après l'audience qui **tarife** la commande
(`audienceOf`, `packages/contracts/shared/src/customer-audience.ts`) :
`salesTermsOf(audience)` (`orders/domain/services/sales-terms-of.ts`) rend les
professionnelles pour `b2b`, les particuliers pour `b2c`. Une société en
attente est `b2b` (voir [`../comptes-client/pros-en-cours-d-inscription.md`](../comptes-client/pros-en-cours-d-inscription.md)).

### Le PDF de référence

- **Dépôt** depuis le back-office, par audience
  (`content/http/admin-legal-document-files.controller.ts`,
  `deposit-legal-document-file.handler.ts`) : PDF seulement, reconnu à ses
  octets `%PDF-` par une garde dédiée (`content/domain/value-objects/legal-pdf.ts`),
  10 Mo au plus, stocké en R2.
- **Jamais écrasé** : chaque dépôt est un objet R2 neuf et une ligne de
  `public.legal_document_files` (clé du texte, clé de stockage, SHA-256, taille,
  déposé le / par, `superseded_at`) ; le dépôt suivant pose `superseded_at` sur
  le précédent. Un déclencheur (`legal_document_files_never_rewritten`) refuse
  tout `DELETE` et tout `UPDATE` autre que la pose de `superseded_at` ; aucun
  chemin de code ne supprime un objet de ce préfixe. « Déposé par » est au
  registre RGPD.
- **Téléchargement public** : `GET content/legal/:mention/pdf` et
  `…/files/:fileId` (`content/http/legal-document-files.controller.ts`),
  `application/pdf` en pièce jointe, nom daté.
- **Texte et PDF peuvent diverger** : l'écran du back-office montre la date de
  la dernière révision du texte et celle du PDF en vigueur, et signale quand le
  texte est plus récent. La page de la boutique dit que le PDF fait foi.

### La version sur la commande

`orders.sales_terms_key` (`sales-terms` | `sales-terms-pro`, `CHECK`),
`sales_terms_revision`, `sales_terms_file_id`, tous nullables
(`apps/lfd-api/prisma/schema/public/orders.prisma`) : une commande antérieure
reste sans version. Posés à la passation, dans la transaction, sur les trois
chemins : `place-order.handler.ts`, `place-shop-order.handler.ts`,
`place-order-for-customer.handler.ts`. Une commande pro sans CGV pro publiées
porte la clé pro, révision et fichier `NULL`. Le back-office l'affiche au
détail de la commande (`commandes/order-sales-terms-card/`) : « acceptées »
pour une commande du client, « applicables » pour une saisie de l'équipe.

### Les révisions gardées

`platform_content` ne tient que le texte en vigueur : le corriger remplace le précédent. Chaque texte s'ajoute donc
aussi à `platform_content_revisions`, dans la même transaction, **par un déclencheur en base** : aucun chemin
d'écriture ne peut l'oublier. Un second déclencheur refuse de réécrire ou de supprimer une ligne.

Le texte accepté par une commande est la dernière ligne de sa clé et de sa révision, écrite avant elle :

```sql
SELECT r.content
  FROM public.platform_content_revisions r
  JOIN public.orders o ON o.sales_terms_key = r.key AND o.sales_terms_revision = r.revision
 WHERE o.id = '…' AND r.written_at <= o.created_at AT TIME ZONE 'UTC'
 ORDER BY r.id DESC
 LIMIT 1;
```

L'historique commence à la migration `20261229170000`, avec les textes alors en vigueur. **Une révision remplacée
avant elle n'y est pas** : pour ces commandes, seul le PDF de référence se relit. Aucun écran ne montre encore ce texte.

### La case du panier

Les deux passations du client — `POST /orders` et `POST /shop/orders` —
portent `salesTerms: { key, revision } | null` (`acceptedSalesTermsSchema`,
`packages/contracts/shared/src/order.ts`).

- Champ **requis** : absent, 400 « Vous devez accepter les conditions générales
  de vente. ». `null` veut dire « rien à cocher » (aucune révision publiée pour
  l'audience) : la case ne s'affiche pas.
- `OrderIntake.admit` confronte la case à la révision en vigueur
  (`ensureSalesTermsAccepted`, `orders/domain/services/sales-terms-acceptance.ts`)
  juste après le contrôle d'ouverture de la boutique, avant toute composition :
  le rejeu d'une commande déjà passée n'est jamais confronté aux CGV du jour.
  Un écart donne 409 `orders.sales_terms_outdated` : « Les conditions générales
  de vente ont changé depuis l'affichage de votre panier : relisez-les et
  cochez à nouveau. » Le PDF n'entre pas dans la version : en déposer un ne
  périme pas une case cochée.
- La saisie de l'équipe (`POST /admin/orders`) ne porte pas le champ.
- Boutique : `fold-checkbox` au pied du panier, lien vers `/cgv` du côté de la
  clientèle ; `SalesTermsConsent` (`client/cart/sales-terms-consent.service.ts`)
  retient la version cochée, qui se décoche d'elle-même si l'espace change ou
  si le texte est relu. Sur 409, la case se décoche et le texte se relit.
- Le semis (`acceptedSalesTermsFor`, `dev/seeding/`) coche la révision en
  vigueur et passe par le vrai handler.

### Le droit `lfc_legal`

Les mentions légales ont leur propre ressource staff, `lfc_legal` (lecture,
écriture ; Hugo, 2026-10-15), distincte de `b2b_settings` : les routes des
mentions et du PDF sont sous `@AdminSurface("lfc_legal")`
(`admin-platform-content.controller.ts`, `admin-legal-document-files.controller.ts`) ;
le pied de page reste sous `b2b_settings`. Au back-office, Réglages › Légal
lit `lfc_legal:read`, écrire demande `lfc_legal:write` ; la page des CGV a deux
onglets, **Particuliers** et **Professionnels**, chacun avec l'éditeur de
paragraphes et la zone « Document PDF de référence » (`contenu/mentions/`).

Éprouvé par `apps/lfd-api/test/b2b-legal-sales-terms.e2e-spec.ts` et
`apps/lfd-api/test/orders-sales-terms.e2e-spec.ts`.
