# Le profil de la personne, ses méthodes de connexion et l'ouverture de compte pro

> **État : bâti et en production.** Décrit le code vérifié le 2026-12-18. La
> connexion elle-même (code e-mail, mot de passe, Google) est dans
> [`connexion-par-code.md`](connexion-par-code.md) et
> [`les-deux-origines-d-un-compte.md`](les-deux-origines-d-un-compte.md).

## Partie 1 — l'explication simple

**Deux pages, deux sujets.** `/mon-compte` est le dossier de la **société** ;
`/mon-profil` est la page de la **personne** : qui je suis, comment j'entre,
et si j'ouvre un compte pro. Elle existe pour tout le monde, avec ou sans
société (« mon profil mérite une page structurée plutôt qu'un dialog », Hugo,
2026-09-22).

La page a quatre sections :

| Section                   | Ce qu'on y fait                                                                         | Comportement                    |
| ------------------------- | --------------------------------------------------------------------------------------- | ------------------------------- |
| **Identité**              | prénom, nom, e-mail, téléphone                                                          | brouillon + « Enregistrer »     |
| **Méthodes de connexion** | voir comment on entre ; ajouter ou retirer Google / Facebook ; changer son mot de passe | chaque geste agit tout de suite |
| **E-mails**               | ce qu'on accepte de recevoir, société par société                                       | agit tout de suite              |
| **Compte professionnel**  | déclarer son établissement                                                              | n'apparaît que sans société     |

**Ajouter Google ou Facebook à son compte.** Depuis le profil seulement, en
popup. La preuve est d'être **déjà** dans le compte et de tenir aussi la
session de l'autre fournisseur ; l'adresse e-mail du compte tiers n'est ni lue
ni comparée — une adresse ne rattache rien. Après rattachement, entrer par
Google ouvre **le même compte**, avec les mêmes commandes. Retirer Google en
refait un compte autonome chez le fournisseur : l'écran le dit.

```mermaid
sequenceDiagram
    autonumber
    actor C as Client déjà connecté
    participant P as Mon profil
    participant A as Auth0
    participant API as lfd-api
    C->>P: « Ajouter Google »
    P->>P: garde le jeton de la session en cours
    P->>A: popup, prompt=login, cache isolé
    A-->>P: id_token du compte Google
    P->>API: POST /me/identities (jeton en cours + id_token)
    API->>API: vérifie la preuve, refuse si ce compte en ouvre déjà un autre
    API->>A: absorbe l'identité dans le compte
    API->>API: relit, défait si une ligne est apparue entre-temps
    API-->>P: la liste relue des méthodes
```

**Changer son mot de passe.** Un bouton dans « Méthodes de connexion » fait
partir un lien par e-mail, à l'adresse du compte. Le lien ne s'affiche jamais à
l'écran. Il expire au bout d'une heure ; trois demandes par heure au plus. Un
compte qui entre par code ou par Google reçoit un refus qui le dit, plutôt
qu'une panne.

**La porte pro.** Le lien que donne la commerciale, `/ouverture-compte-pro`,
ouvre la page d'inscription du côté pro : prénom, nom, e-mail, téléphone,
enseigne, puis le mot de passe chez Auth0. Au retour, le profil et une société
**en attente** dont la personne est détentrice s'écrivent d'un seul geste. Un
particulier déjà inscrit fait la même déclaration depuis la section « Compte
professionnel » de son profil.

## Partie 2 — technique

### La page `/mon-profil`

- Route : `apps/lfc-ecommerce-frontend/src/app/app.routes.ts`, enfant du
  `ClientShell`, sous `authenticatedGuard` **seul** — aucune garde de société.
- Composants : `apps/lfc-ecommerce-frontend/src/app/client/profile/`
  (`profile-page`, `identity-section`, `login-methods-section`,
  `email-dialog`, `pro-account-section`) ; la section des e-mails est
  `app-marketing-preferences-section`. Il n'y a plus de dialogue de profil :
  une seule façon d'éditer la même chose.
- L'identité s'écrit par `PATCH /me/profile` (`UpdateMyProfileHandler`,
  `apps/lfd-api/src/lafoliecoffee/account/application/commands/update-my-profile.handler.ts`) :
  l'e-mail part chez Auth0 **avant** d'être écrit chez nous, puis le fait
  `user.profile_updated`.
- `/mon-compte` reste sous `companyWorkspaceGuard` : c'est le dossier de la
  société (`client/mon-compte/compte-page/compte-page.ts`).

### Les méthodes de connexion

Routes de `apps/lfd-api/src/lafoliecoffee/account/http/me.controller.ts` :

| Route                               | Handler                            | Rend               |
| ----------------------------------- | ---------------------------------- | ------------------ |
| `GET /me/identities`                | `list-my-login-methods.handler.ts` | `LoginMethodsView` |
| `POST /me/identities` `{ idToken }` | `link-login-method.handler.ts`     | la liste relue     |
| `DELETE /me/identities/:provider`   | `revoke-login-method.handler.ts`   | la liste relue     |

- **Hors de `/me`** : la liste est tenue par Auth0, la servir à l'amorçage
  mettrait un appel sortant sur toutes les pages.
- **La preuve n'est vérifiée que chez nous** (`IdentityProofVerifier`, port du
  domaine) ; l'API désigne ensuite l'identité à absorber par
  `{ provider, user_id }`. Le client de gestion pouvant absorber n'importe quel
  compte, `LinkableIdentity`
  (`account/domain/value-objects/linkable-identity.ts`) n'admet que
  `google-oauth2` et `facebook` (`LINKABLE_PROVIDERS`) : jamais `auth0|…`, qui
  peut être un compte staff du même tenant.
- **Détection avec compensation, pas verrou** : refus avant si le sujet prouvé
  est déjà l'`auth0_sub` d'un autre compte ; rattachement ; relecture, et
  rattachement défait si une ligne est apparue entre-temps.
- Refus (`account/domain/errors/account-errors.ts`) :
  `LoginMethodClaimedElsewhereError` (`identity.already_linked_here`, 409),
  `LoginMethodAlreadyLinkedError` (409), `LoginMethodNotLinkableError` (400),
  `LoginMethodsUnknownAccountError` (409) ; la preuve périmée est un 400.
- `DELETE` désigne la méthode par son **nom de connexion**, jamais par un
  identifiant tiers (il finirait dans les journaux d'accès).
- Faits `user.identity_linked` / `user.identity_revoked`, sans le `sub`
  (`packages/contracts/backoffice/src/journal-facts/accounts.ts`) ; le fait
  durable `account.login_method_linked` fait partir l'e-mail d'alerte
  (`send-login-method-linked-mail.handler.ts`), seule alerte si la preuve
  était un jour contournée.
- Front : `apps/lfc-ecommerce-frontend/src/app/auth/identity-authorization.ts`
  (seconde instance `Auth0Client`, `InMemoryCache` isolé, `prompt: 'login'`
  toujours), `account/login-methods.service.ts`, `account/login-methods.ts`.
- Risque accepté : le vérificateur date l'émission du jeton, pas
  l'authentification, et ne lit pas de `nonce` ; un rejeu exige d'être déjà
  dans le compte cible.
- e2e : `apps/lfd-api/test/login-methods.e2e-spec.ts`.

### Le lien de mot de passe

- `POST /me/password-link`, sans corps, **204** :
  `RequestPasswordResetCommand` / `request-password-reset.handler.ts`. Le lien
  est émis et envoyé dans le même port : aucune couche au-dessus ne le voit.
  Ce n'est pas `IssuePasswordLinkHandler`, le geste staff qui rend
  `{ url, expiresAt }`.
- Refus `NoPasswordLoginMethodError` (`identity.no_password_login`, 409) quand
  le compte n'a pas de connexion par mot de passe, lu avant d'appeler Auth0.
- Débit par compte : `PasswordLinkThrottleGuard`
  (`account/http/password-link-throttle.guard.ts`, 3 par heure, en mémoire
  donc par instance).
- Gabarit `customer.password-reset` (notre mailer), fait
  `user.password_reset_requested`.
- Côté écran : `sendPasswordLink()` de `login-methods-section.ts`. Aucun texte
  n'affirme ce que devient le mot de passe actuel ni les sessions : ces
  comportements d'Auth0 ne sont pas vérifiés.
- e2e : `apps/lfd-api/test/password-link.e2e-spec.ts`. En local,
  `DevCustomerIdentity` rend `connection: null` : le refus tombe toujours.

### La porte pro

- `/ouverture-compte-pro` ouvre `AccueilPage` avec `data.door = 'pro'`
  (`app.routes.ts`) : une seule page d'inscription, deux portes. L'ancienne
  adresse `/pro/ouverture-compte-pro` est renvoyée par la passerelle.
- `registerPro` (`auth/auth.facade.ts`) porte la saisie dans l'`appState`
  (`ProRegistration`) ; au retour, `ProOnboarding`
  (`client/pro-onboarding.service.ts`, injecté par le shell) appelle
  `POST /me/establishment`.
- `DeclareMyEstablishmentHandler`
  (`account/application/commands/declare-my-establishment.handler.ts`) :
  tout se valide avant la transaction ; verrou sur la personne, profil et
  société `pending` avec son détenteur dans **une** unité de travail ; refus
  409 si la personne a déjà un rattachement ; aucun appel à Auth0.
- Champs écartés à l'entrée : raison sociale, forme juridique, TVA, KBIS,
  adresses, SIRET (l'oracle « déjà client » :
  [`../todos/todo-oracle-siret.md`](../todos/todo-oracle-siret.md)).

### L'accès aux fonctionnalités

Le module `apps/lfd-api/src/lafoliecoffee/feature-access/` règle, sans
redéployer, des interrupteurs dont le **catalogue vit dans le code**
(`FEATURE_CATALOGUE`, `packages/contracts/shared/src/feature-access.levels.ts`)
et la base ne porte que les écarts et les exemptions (par e-mail prouvé ou par
société). Écran staff `/admin/feature-access`
(`apps/lfd-backoffice-frontend/src/app/admin/feature-access/`), ressource
`b2b_feature_access` ; lecture publique `GET /feature-access`, les niveaux
d'une personne arrivent dans `GET /me`.

Clés au catalogue : `customerMandate`, `facebookLogin`, `proSignupCallback`,
`orderPlanner`. **L'ouverture de la boutique n'est plus un flag** (Hugo,
2026-10-09) : les clés `shop`, `orders`, `invoices`, `desktopMenu` et
`publicDelivery` sont retirées avec leur garde serveur ; leurs lignes en base
restent, signalées `unknown_key`, et rien ne les applique. Le design d'origine
est dans [`../b2b/architecture-feature-flags.md`](../b2b/architecture-feature-flags.md).

e2e : `apps/lfd-api/test/feature-access.e2e-spec.ts`.

## Reste à faire

- 🔴 **L'inscription d'un particulier perd son profil.**
  `apps/lfc-ecommerce-frontend/src/app/client/client-onboarding.service.ts`
  repose le profil saisi à l'inscription par `PATCH /me/profile` avec
  `lastName: ''` (la porte particulier ne demande pas le nom,
  `readProfile` de `auth.facade.ts` ne le lit pas). Le serveur passe par
  `UserProfile.revise`, qui appelle `PersonName.create(input.lastName, "Nom")`
  (`account/domain/entities/user-profile.ts`) ; une chaîne vide y est refusée
  (`InvalidPersonNameError`, 400). Le compte existe (provisionné au premier
  appel), mais le prénom, le téléphone et la case des offres saisis ne sont
  pas écrits. Vérifié le 2026-12-18 ; non corrigé.
- L'écran `/admin/feature-access` ne peut pas retirer une exemption signalée
  « ignorée » (la vue ne porte pas son `id`).
- La copie de la porte pro vit dans `client/copy/screens/pro-account.copy.ts`,
  hors du `ClientCopy` typé.
- La porte pro ne se joue pas de bout en bout en local : le contournement de
  dev ne fait pas l'aller-retour chez Auth0.

## Questions ouvertes

- `staff.password-reset` affirme « votre mot de passe actuel reste valable »,
  ce qu'Auth0 ne garantit nulle part de vérifié ; la phrase se tranche pour le
  staff et le client à la fois.
- Apple : si l'app part sur l'App Store, la règle 4.8 exige « Se connecter avec
  Apple » dès qu'on propose Google ([`todo-connexion-apple.md`](todo-connexion-apple.md)).
- Fusionner deux comptes déjà séparés n'est pas un geste du profil.
