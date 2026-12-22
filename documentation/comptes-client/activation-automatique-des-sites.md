# L'activation automatique des sites portés par leur principal

> **État : bâti et en production.** Demandé par Hugo à partir de deux
> commandes réelles (ORD-424, ORD-459), décembre 2026. Les sous-comptes en
> général : [`sous-comptes.md`](sous-comptes.md).

## Partie 1 — l'explication simple

**Ce qui s'est passé.** Le 9 décembre, l'équipe crée deux sites, CERVINIA et
MATCHA, sous le principal PURPLE SKI, qui est actif et règle au compte depuis
le 4. Les deux sites naissent **en attente**. Leurs utilisateurs, invités, se
connectent et commandent tout de suite. Un site en attente ne règle pas au
compte : leurs commandes partent donc **par carte**, le paiement Stripe n'est
jamais terminé, et elles restent en attente de règlement. Le 10, l'équipe active
les deux sites. À partir de là, MATCHA commande au compte sans difficulté
(ORD-477). Les deux commandes carte seront annulées à la clôture si personne
ne les règle.

```mermaid
sequenceDiagram
    participant E as Équipe
    participant S as Site (en attente)
    participant B as Boutique
    E->>S: crée le site sous PURPLE SKI (actif, au compte)
    S->>B: commande
    B-->>S: propose « Ajouter au compte » (crédit du principal)
    B->>B: le serveur juge le site en attente, donc carte
    Note over S,B: paiement carte jamais terminé, commande « en attente »
    E->>S: active le site, le lendemain
    S->>B: commande, au compte cette fois
```

**Pourquoi l'activation manuelle ne sert à rien ici.** Un site qui suit la
facturation d'un principal actif n'a **rien à fournir** : ni SIRET, ni KBIS,
ni titulaire, ni adresse de facturation, tout cela est celui du principal
(`sous-comptes.md` § 2.1 bis). La seule chose que l'activation vérifie encore
pour lui est **un numéro de téléphone**. Le clic d'activation ne contrôle donc
rien de plus, mais il ouvre une fenêtre où le site peut commander sans pouvoir
régler au compte.

**La règle.**

1. **Un site porté s'active tout seul**, dès que trois conditions tiennent : il
   suit la facturation de son principal, ce principal est actif, et le site a
   un numéro de téléphone.
2. **La fiche le dit** : « Activé automatiquement le 10/12/2026 — porté par
   PURPLE SKI », à la place de « Ouvert par … ». L'historique commercial dit
   « Compte activé automatiquement — porté par PURPLE SKI ».
3. **La boutique ne propose pas ce que le serveur refuse.** Un compte en
   attente (site ou principal) voit un message clair au panier au lieu du
   bouton « Ajouter au compte ».

Un site qui a sa propre identité mais suit la facturation du principal est
porté aussi, et s'active de même. Un site dont le principal n'est pas actif
reste à activer à la main, avec les pièces habituelles.

## Partie 2 — technique

### Ce qui rend l'activation manuelle inutile pour un site porté

- **Les sites sont créés par l'équipe seulement** : `CreateSubAccountCommand`
  et `AttachToParentCommand` ne sont émises que par
  `lafoliecoffee/account/http/admin-company-hierarchy.controller.ts`. Celui
  qui crée le site est déjà un membre de l'équipe.
- **La porte d'activation** (`account/domain/services/activation-gate.ts`)
  dispense un site porté (`isLegallyCarried`) de l'identité légale, du
  titulaire, de la TVA, du KBIS et de l'adresse de facturation. Elle garde
  **`telephone`** (le titulaire ou un interlocuteur joignable).

### Le geste : `CarriedSiteActivation`

`account/application/services/carried-site-activation.ts`, une méthode :
`tryActivate(siteId, by: StaffTrace)` — active le site s'il est porté et
joignable, ne fait rien sinon, jamais d'erreur métier.

- Dans la transaction de l'appelant, **sous le verrou de hiérarchie**
  (`AccountHierarchyLock`) ; les handlers de contacts staff le prennent après
  le sceau `OncePerIntent` et avant toute lecture.
- La joignabilité se lit par le port `CompanyReachability`
  (`account/domain/ports/company-reachability.ts`, adaptateur
  `infrastructure/prisma-company-reachability.ts`), une requête utilisable
  dans la transaction.
- Il relit le site et son porteur (`followsAt(siteId, "billing", now)`) et
  appelle `Company.activateAsCarried(activatedAt, reachable, carrier)`
  (`account/domain/entities/company.ts`), qui **refuse sans lever** tout ce qui
  n'est pas : `pending`, porté par un porteur actif (`isLegallyCarriedBy`),
  joignable. Un site `active`, `suspended`, `terminated` ou `counter_opened`
  n'est jamais touché : un compte du comptoir suit sa propre conversion. La
  condition vit dans l'agrégat.
- Un site porté **n'ouvre jamais son propre crédit**, même de forme
  publique : ni `activateAsCarried` ni `activate` n'appellent
  `openPublicAccount()` quand le site a un porteur.
- Publie `CompanyActivatedEvent` avec `mode: "manual" | "carried"`.

**Les déclencheurs**, chacun dans sa transaction :

| Geste                                 | Handler                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------ |
| créer un site qui suit `billing`      | `create-sub-account.handler.ts`                                                      |
| commencer à suivre `billing`          | `follow-parent.handler.ts`                                                           |
| activer un principal                  | `activate-company.handler.ts`, par `CarriedSitesCascade`                             |
| réactiver un principal suspendu       | `change-company-status.handler.ts`, par `CarriedSitesCascade`                        |
| l'équipe saisit un numéro sur le site | `add-contact-by-staff`, `update-contact-by-staff`, `update-primary-contact-by-staff` |

La cascade (`application/services/carried-sites-cascade.ts`,
`activateSitesOf`) ne descend que d'un niveau (un sous-compte ne peut pas être
principal), site par site dans la transaction du geste.

Le formulaire de création d'un site porte un bloc « Contact du site »
facultatif (décidé par Hugo le 2026-12-10) : e-mail et téléphone, exigés
ensemble dès que le bloc est entamé, prénom et nom facultatifs. Rempli, il
devient le contact principal du site (`contact` de
`createSubAccountPayloadSchema`, validé par `ContactDetails`), et le site
s'active à sa création.

**Le numéro saisi par le client** (`company-contacts.controller.ts`) ne
déclenche rien : `activatedBy` est un `StaffTrace`, et aucun acteur
« système » n'est inventé. La fiche dit alors qu'il ne manque qu'un clic.

### La trace

L'auteur d'une activation portée est **le membre de l'équipe dont le geste l'a
déclenchée** (création, suivi, activation du principal, numéro saisi). La
colonne `companies.activation_mode` (`manual` | `carried`, `NULL` lu comme
`manual` pour les activations plus anciennes ;
`apps/lfd-api/prisma/schema/public/account.prisma`) dit la forme.

### La fiche (back-office)

- Carte « Compte actif » : « Activé automatiquement le JJ/MM/AAAA — porté par
  {principal} (geste de {auteur}) » quand le mode est `carried`.
- Un site porté encore en attente (sans téléphone) dit qu'il s'activera dès
  qu'un numéro sera saisi ; le bouton « Activer » reste.
- **Historique commercial** : `CustomerTimelineEntry.carriedBy`
  (`packages/contracts/shared/src/customer-sheet.ts`, optionnel) est extrait par
  `prisma-customer-sheet.reader.ts` seulement pour `company.activated` avec
  `payload.mode === "carried"`, en lisant la charge par le schéma du fait
  (`journal-facts/accounts.ts`) — une charge illisible donne `undefined`.
  `timeline-nodes.ts` écrit alors « Compte activé automatiquement », « porté
  par {name} », et l'auteur « Équipe — geste de {nom} ».

### La boutique

La règle « peut régler au compte » (`accountStanding`, `settlingStatusOf`,
`creditStandingOf`) vit une fois dans
`lafoliecoffee/shared/account-settlement/account-settlement.ts`, lue par la
passation (`orders/application/services/order-settlement.ts`) et par la fiche
servie à la boutique : `CompanyView.accountSettlement`
(`packages/contracts/shared/src/account.ts`, `"granted" | "blocked" | "none"`,
statut du site puis du payeur, crédit et prélèvement du payeur).
`settlesOnAccount` (`lfc-ecommerce-frontend/src/app/account/settles-on-account.ts`)
le lit ; un serveur sans le champ retombe sur le calcul par `grantedTerms`.

Au panier, un compte en attente dont le payeur a du crédit voit, à la place de
« Ajouter au compte » : « Votre compte est en cours de validation par notre
équipe… d'ici là, le règlement se fait par carte. » La carte reste proposée.

Éprouvé par `apps/lfd-api/test/carried-site-activation.e2e-spec.ts`.

### Ce que l'activation automatique ne fait pas

- Elle n'active rien rétroactivement : les sites portés restés en attente se
  listent en lecture et s'activent à l'écran.
- Elle ne touche pas au règlement à la passation : « site en attente = pas de
  compte » reste vrai, et devient rare.
- ORD-424 et ORD-459 ne sont pas régularisées par le code : annulées à la
  clôture ou ressaisies au compte par l'équipe (décidé par Hugo).
