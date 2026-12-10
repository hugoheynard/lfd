# Plan — l'activation automatique des sites portés par leur principal

> 🟦 Bâti sur dev le 2026-12-10 (lots 1 à 5), non déployé. Demandé par Hugo à
> partir de deux commandes réelles (ORD-424, ORD-459).

## Partie 1 — l'explication simple

**Ce qui s'est passé.** Le 9 décembre, l'équipe crée deux sites, CERVINIA et
MATCHA, sous le principal PURPLE SKI, qui est actif et règle au compte depuis
le 4. Les deux sites naissent **en attente**. Leurs utilisateurs, invités, se
connectent et commandent tout de suite. Un site en attente ne règle pas au
compte : leurs commandes partent donc **par carte**, le paiement Stripe n'est
jamais terminé, et elles restent en attente de règlement. Le 10, Céline active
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

**Ce que le plan change.**

1. **Un site porté s'active tout seul**, dès que trois conditions tiennent : il
   suit la facturation de son principal, ce principal est actif, et le site a
   un numéro de téléphone.
2. **La fiche le dit** : « Activé automatiquement le 10/12/2026 — porté par
   PURPLE SKI », à la place de « Ouvert par … ». L'historique commercial dit la
   même chose.
3. **La boutique ne propose plus ce que le serveur refuse.** Un compte en
   attente (site ou principal) voit un message clair au panier au lieu du
   bouton « Ajouter au compte ».

Rien d'autre ne bouge : un site qui a sa propre identité, ou dont le principal
n'est pas actif, reste à activer à la main, avec les pièces habituelles.

## Partie 2 — la partie technique

### 2.1 L'existant, vérifié dans le code le 2026-12-10

- **Les sites sont créés par l'équipe seulement.** `CreateSubAccountCommand`
  n'est émise que par `account/http/admin-company-hierarchy.controller.ts`
  (route staff) ; `AttachToParentCommand` aussi. Un client ne peut pas
  ouvrir de site lui-même. La crainte « un client s'ouvre un point de commande
  sur son crédit sans que l'équipe le voie » ne se pose donc pas : celui qui
  crée le site est déjà un membre de l'équipe.
- **Un site naît `pending`** : `CreateSubAccountHandler` appelle
  `Company.declare(…)` puis `declareUnowned`, sans activation.
- **La porte d'activation** (`account/domain/services/activation-gate.ts`)
  dispense un site porté (`isLegallyCarried`) de l'identité légale, du
  titulaire, de la TVA, du KBIS et de l'adresse de facturation. Elle garde
  **`telephone`** (`isReachable` : le titulaire ou un interlocuteur).
- **`Company.activate(activatedAt, reachable, by: StaffTrace, billingCarrier)`**
  (`account/domain/entities/company.ts`) tient la même règle ; il accepte
  `pending` et `counter_opened` (`company.ts:1112`), et appelle
  `openPublicAccount()` dès que la forme juridique est publique, **sans
  regarder le porteur** (`company.ts:1129`) : un site public porté reçoit donc
  aujourd'hui son propre crédit. Défaut existant, corrigé par ce plan (§ 2.2). `activatedBy` est un `StaffTrace` obligatoire.
- **`ActivateCompanyByStaffHandler`** lit la fiche hors transaction (premier
  filtre), puis prend le verrou de hiérarchie, relit le principal suivi en
  `billing` (`CompanyFollowsReader.followsAt`) et laisse l'agrégat trancher.
  Il publie `CompanyActivatedEvent` (tracé). Les lecteurs de ce fait sont des
  lectures (`growth`, portefeuille, fiche, CSV) : **aucun e-mail ne part à
  l'activation** (vérifié par grep le 2026-12-10).
- **Le règlement à la passation** (`orders/application/services/order-settlement.ts`,
  `accountStanding`) : le statut lu est celui de la société qui commande, puis
  celui du payeur ; tout ce qui n'est pas `active` donne `none`, donc la carte
  si le client n'a rien choisi, et `TermsNotGrantedError` s'il a demandé le
  compte.
- **La boutique** (`lfc-ecommerce-frontend/src/app/account/settles-on-account.ts`)
  ouvre « Ajouter au compte » sur `grantedTerms` et `directDebitBlocked`, qui
  sont **ceux du payeur** (`company-view.mapper.ts` : `grantedTerms:
payer.grantedTerms`). Elle **ne lit pas** `status`. Un site en attente dont
  le principal a du crédit voit donc le bouton, que le serveur refuse.

### 2.2 Le geste : `CarriedSiteActivation`

Un service applicatif du contexte `account`, **une seule méthode** :

```ts
/** Active le site s'il est porté et joignable ; ne fait rien sinon. Jamais d'erreur métier. */
tryActivate(siteId: string, cause: CarriedActivationCause): Promise<boolean>
```

- Dans la transaction de l'appelant, **sous le verrou de hiérarchie**
  (`AccountHierarchyLock`). Les handlers de création, de suivi et
  d'activation le prennent déjà ; les handlers de contacts staff le prennent
  désormais, **après** le sceau `OncePerIntent` et avant toute lecture, comme
  `CreateSubAccountHandler`.
- La joignabilité se lit par un **port neuf**, `CompanyReachability.isReachable(companyId)`
  — une seule requête (titulaire ou interlocuteur avec un numéro), utilisable
  dans la transaction. La vue `AdminCompanyDetailView`, lue en parallèle hors
  transaction, ne sert pas ici.
- Relit le site et son porteur (`followsAt(siteId, "billing", now)`) comme
  `ActivateCompanyByStaffHandler`, et appelle une **nouvelle méthode de
  l'agrégat** `Company.activateAsCarried(activatedAt, reachable, carrier)`.
- `activateAsCarried` **refuse** (renvoie `false`, ne lève pas) tout ce qui
  n'est pas : `pending`, porté par un `carrier` actif (`isLegallyCarriedBy`,
  méthode du même agrégat), joignable. Un site `active`, `suspended`,
  `terminated` ou `counter_opened` n'est jamais touché : un compte du
  comptoir suit sa propre conversion (`plan-comptes-du-comptoir.md`), et la
  divergence avec l'activation manuelle, qui l'accepte, est voulue. La
  condition vit dans l'agrégat, pas dans le service.
- Un site porté **n'ouvre jamais son propre crédit**, même de forme publique :
  `activateAsCarried` n'appelle pas `openPublicAccount()`. Le même garde est
  ajouté à `activate` quand `billingCarrier` est porteur (défaut existant).
- Publie `CompanyActivatedEvent` comme l'activation manuelle, avec un champ
  neuf `mode: "manual" | "carried"`.

**Les déclencheurs** — chaque geste qui peut rendre les trois conditions vraies
appelle `tryActivate`, dans sa propre transaction :

| Geste                                 | Handler                                                   | Pourquoi                                         |
| ------------------------------------- | --------------------------------------------------------- | ------------------------------------------------ |
| créer un site qui suit `billing`      | `CreateSubAccountHandler`                                 | le cas d'ORD-424 et ORD-459                      |
| commencer à suivre `billing`          | `FollowParentHandler`                                     | un compte existant rattaché puis porté           |
| activer un principal                  | `ActivateCompanyByStaffHandler`                           | ses sites en attente qui le suivent en `billing` |
| réactiver un principal suspendu       | `ChangeCompanyStatusHandler` (`reactivate`)               | ses sites créés pendant la suspension            |
| l'équipe saisit un numéro sur le site | `add-contact-by-staff`, `update-primary-contact-by-staff` | un site créé sans téléphone                      |

- **La cascade** (activation et réactivation d'un principal) ne descend que
  d'un niveau : un sous-compte ne peut pas être principal (l'agrégat le
  refuse). Elle s'exécute dans la transaction du geste, site par site ; un
  principal compte quelques sites, pas des centaines. Pas d'abonné durable.
- **Le numéro saisi par le client** (`company-contacts.controller.ts`) ne
  déclenche **rien** : `activatedBy` est un `StaffTrace` et le plan n'invente
  pas d'acteur. Le site reste en attente, et sa fiche dit « Porté par
  {principal} — il ne manque qu'un clic pour l'activer » ; l'équipe active à
  la main. Cas rare : c'est l'équipe qui crée les sites, et elle saisit le
  contact au même moment.

**Le cas « un site a sa propre identité légale et suit `billing` »** : il est
porté quand même (`isLegallyCarriedBy` ne regarde que le porteur), il s'active
donc aussi. C'est cohérent avec la porte actuelle, qui ne lui réclame déjà rien.

### 2.3 La trace : qui a activé

`activatedBy` est un `StaffTrace` non nul. Pour une activation portée, l'auteur
est **le membre de l'équipe dont le geste a déclenché l'activation** (celui
qui a créé le site, rattaché le suivi, activé le principal ou saisi le numéro).
On n'invente pas d'acteur « système » : un geste humain l'a causée, et c'est
lui qu'on retrouve au journal.

Une colonne additive `companies.activation_mode` (`manual` | `carried`,
`NULL` pour les activations antérieures, lues comme `manual`) dit la forme.
Migration additive et réversible, sans réécriture des lignes existantes.

### 2.4 La fiche (back-office)

- Carte « Compte actif » : si `activationMode === "carried"`, « Activé
  automatiquement le JJ/MM/AAAA — porté par {principal} (geste de
  {auteur}) ». Sinon, inchangé.
- Historique commercial : « Compte activé — automatiquement, porté par
  {principal} ».
- Un site porté **en attente** (il manque le téléphone) affiche : « S'activera
  dès qu'un numéro de téléphone sera saisi », au lieu du bouton « Activer »
  seul. Le bouton reste.
- Champ ajouté au contrat de la fiche staff : additif, optionnel pour un front
  plus ancien.

### 2.5 La boutique : ne plus proposer ce que le serveur refuse

- Le front ne recalcule plus la règle : le serveur sert sur `CompanyView` un
  champ neuf, `accountSettlement: "granted" | "blocked" | "none"`, calculé par
  **la même fonction** que la passation (`accountStanding`, statut du site
  puis du payeur, crédit et prélèvement du payeur). `settlesOnAccount` le lit ;
  un serveur ancien sans le champ retombe sur le calcul actuel. Un site actif
  dont le payeur est suspendu perd donc aussi le bouton.
- Le message suit le statut du site (`pending`, `suspended`) ou du payeur ;
  `counter_opened` n'est pas concerné (pas de boutique). Au panier, un compte
  `pending` dont le payeur a du crédit voit, à la place de « Ajouter au compte » : « Votre compte est en cours de validation par notre
  équipe. Vous pourrez commander au compte dès son ouverture ; d'ici là, le
  règlement se fait par carte. » La carte reste proposée : la règle « payer
  comptant est toujours possible » ne change pas.
- Le libellé vit dans les textes de la boutique (manifeste régénéré).
- ⚠️ Budget de la boutique : `settles-on-account.ts` n'importe que des types
  du baril ; la condition ajoutée lit une chaîne, rien à importer.

### 2.5 bis Contredit par `vitruve` le 2026-12-10

Deux bloquants (auteur d'une activation déclenchée par le client ; verrou
absent des handlers de contacts) et cinq sérieux (joignabilité sous
transaction, réactivation oubliée, abonné de cascade ambigu, boutique qui
ignorait le payeur suspendu, crédit propre d'un site public) : tous corrigés
ci-dessus. Restent à vérifier au bâti : le schéma de fait journalisé de
`CompanyActivatedEvent` dans `packages/contracts/backoffice/src/journal-facts/`
pour le champ `mode`, et l'union `CompanyStatus` servie à la boutique.

### 2.6 Ce que le plan ne fait pas

- Il ne régularise pas ORD-424 et ORD-459 : elles seront annulées à la clôture
  ou ressaisies au compte par l'équipe (geste manuel, décidé par Hugo).
- Il ne touche pas au règlement à la passation (`order-settlement.ts`) : la
  règle « site en attente = pas de compte » reste vraie, elle devient seulement
  rare.
- Il n'active rien rétroactivement : un script le ferait sur des données
  réelles. Les sites portés encore en attente au déploiement se listent par une
  requête en lecture seule et s'activent à l'écran.

### 2.7 Tests

- Domaine : `activateAsCarried` — porté actif + joignable → actif ; non porté,
  porteur en attente ou suspendu, injoignable, déjà actif, suspendu → `false`,
  rien ne change.
- Application : chacun des déclencheurs appelle `tryActivate` ; un site non
  porté créé par `CreateSubAccountHandler` reste `pending`.
- E2E : créer un site `billing` sous un principal actif avec un téléphone → la
  fiche dit `active`, `activationMode: "carried"`, et une commande au compte
  passe ; même chose sans téléphone → `pending`, et la commande « au compte »
  est refusée par `TermsNotGrantedError`.
- Front : `settlesOnAccount` faux pour `status: "pending"` ; le panier montre
  le message et pas le bouton.

### 2.8 Lots

1. **Domaine + migration + service + déclencheurs création et suivi** (back).
2. **Cascade (activation, réactivation) et déclencheur téléphone staff** (back) — nécessaire, pas un complément : sans lui, un site créé sous un principal en attente ou suspendu reste en attente.
3. **Fiche staff** : la mention et l'historique (back-office).
4. **Boutique** : `settlesOnAccount` et le message au panier.

Les lots 1, 2 et 4 ferment le cas réel ; 3 le rend lisible.

**Écarts du bâti (2026-12-10).**

- Le formulaire de création d'un site porte un bloc « Contact du site »
  facultatif (décidé par Hugo le 2026-12-10) : e-mail et téléphone, exigés
  ensemble dès que le bloc est entamé, prénom et nom facultatifs. Rempli, il
  devient le contact principal du site (`contact` de
  `createSubAccountPayloadSchema`, validé par `ContactDetails`) : un site qui
  suit `billing` d'un principal actif est alors joignable et s'active à sa
  création. Sans lui, le site naît en attente et s'active au contact que
  l'équipe saisit ensuite.
- La règle « peut régler au compte » (`accountStanding`, `settlingStatusOf`,
  `creditStandingOf`) vit dans `src/lafoliecoffee/shared/account-settlement/`,
  lue par `orders` et par la fiche servie à la boutique : une seule règle, et
  `account` n'importe pas `orders`.
- `tryActivate(siteId, by: StaffTrace)` : l'auteur suffit, la cause est dans
  le fait.
- Le lot 5 ci-dessous est bâti (2026-12-10) ; l'auteur s'écrit « Équipe —
  geste de {nom} », la frise ne nommant d'ordinaire que la nature de l'acteur.

### Lot 5 — l'historique commercial dit « automatiquement »

**En clair.** Dans la colonne « Historique » de la fiche client, la ligne
d'activation d'un site porté dit aujourd'hui « Compte activé — Céline Noyel ».
C'est faux à moitié : Céline n'a pas cliqué « Activer », elle a saisi un
téléphone, et le site s'est activé seul. La ligne doit dire « Compte activé
automatiquement — porté par PURPLE SKI ». Le journal le dit déjà ; l'historique
ne le peut pas, parce que l'entrée qu'il reçoit ne porte que le type, l'instant
et l'auteur, jamais le contenu du fait.

**Technique (vérifié le 2026-12-10).**

- Contrat — `packages/contracts/shared/src/customer-sheet.ts`,
  `CustomerTimelineEntry` gagne un champ **optionnel** :

  ```ts
  /** Pour `company.activated` seulement : le site s'est activé porté par son principal. */
  readonly carriedBy?: { readonly id: string; readonly name: string } | undefined;
  ```

  Optionnel, donc le back-office en ligne n'est pas cassé : il l'ignore. Un champ
  nommé, pas un `payload` brut : la fiche ne sert que ce que l'écran met en mots
  (« Chaque audience, son information »).

- Lecture — `prisma-customer-sheet.reader.ts` ajoute `payload: true` au
  `select` de l'`activityEvent` (même requête, une colonne de plus, toujours
  bornée à 30 lignes). Le lecteur extrait `carriedBy` **seulement** quand
  `type === "company.activated"` et `payload.mode === "carried"`, en lisant la
  charge par le schéma Zod du fait (`journal-facts/accounts.ts`) ; une charge
  qui ne passe pas le schéma donne `undefined`, jamais une erreur (un vieux
  fait sans `mode` est un clic manuel).
- Domaine — `RawTimelineEntry` et `commercialTimeline` recopient `carriedBy`
  sans le juger ; `outcomeOf` n'en dépend pas.
- Écran — `timeline-nodes.ts` : quand `carriedBy` est présent, le libellé
  devient « Compte activé automatiquement » et le détail « porté par
  {name} » ; l'auteur reste affiché comme « geste de {actorName} », comme dans
  l'encart d'activation (`activation-aside`). Le résumé texte de l'agent
  (`customer-agent-text.ts`) n'est pas touché : il lit `activation`, qui porte
  déjà `mode`.
- Tests — `commercial-timeline.spec` (recopie), un cas du lecteur dans l'e2e
  `carried-site-activation` (la fiche du site rend `carriedBy` = le principal),
  `timeline-nodes.spec` (les deux libellés).
- Ni migration, ni fait nouveau, ni changement de droit.
