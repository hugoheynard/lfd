# L'adresse du détenteur

> ✅ **Implémenté** (2026-12-08). Décisions de Hugo du 2026-12-07 ; né du cas
> du CCAS de Val d'Isère.

## 1. En deux mots

Une société a **un détenteur** : la personne dont l'adresse e-mail **ouvre**
l'espace pro. **Son adresse sur la fiche EST son adresse de connexion.** On ne
la corrige pas comme du texte :

- **« Modifier »** la carte du détenteur change son nom, sa fonction, son
  téléphone — pas son adresse, qui y est en lecture seule ;
- **« Changer l'adresse du détenteur »** (staff, sur la carte) **donne la
  détention au compte de la nouvelle adresse**, en le créant s'il n'existe pas.
  L'ancien détenteur reste gestionnaire et reçoit un e-mail qui le lui dit ;
- le détenteur change **sa propre** adresse dans « Mes informations », et
  la fiche le suit d'elle-même : elle lit l'adresse sur son compte.

```mermaid
flowchart TD
    A["Le staff saisit une nouvelle adresse pour le détenteur"] --> B{"Même adresse, à la casse près ?"}
    B -- oui --> G["Rien à faire"]
    B -- non --> C["Ouverture d'accès, rôle admin, à la nouvelle adresse"]
    C --> D["Compte inconnu : identité neuve, lien d'accès"]
    C --> E["Compte invité ou sans identité : lien renvoyé à la boîte"]
    C --> F["Compte actif à l'adresse prouvée : rattaché, averti"]
    C --> H["Compte actif à l'adresse non prouvée : refus nommé"]
    D --> T["Une transaction : l'ancien détenteur passe gestionnaire, le nouveau devient détenteur, la fiche suit"]
    E --> T
    F --> T
    T --> N["Après : avis à l'ancien détenteur, à l'adresse de son compte"]
```

Ce qui part à la nouvelle adresse après un transfert : le mandat de
prélèvement à signer, et — faute de contact `billing` sur la société — les
avis de prélèvement et les factures. La confirmation du dialogue le dit au
staff. Annuler un transfert, c'est refaire le geste avec l'ancienne adresse.

## 2. Technique

### 2.1 Où se lit l'adresse du détenteur

Le détenteur, c'est le membre `owner` (un seul par société, index partiel
`memberships_one_owner`). Les lectures prennent `users.email` de ce membre dans
leur requête (`account/infrastructure/holder-email.projection.ts`,
`OWNER_ACCOUNT_EMAIL` / `holderEmailOf`) : fiche staff (contact principal,
carte détenteur, liste), `GET /me`, fiche commerciale, « Accès clients »,
destinataire du mandat (`prisma-payment-mandate.repository.ts`, `findHolder`).

La colonne `companies.contact_email` **reste**, obligatoire : elle est
l'adresse **prévue** du détenteur tant qu'aucun compte n'est rattaché `owner`
(fiche déclarée, accès pas encore ouvert, compte comptoir sans membres) — c'est
elle que vise « ouvrir l'accès », et les lectures s'y replient. Une fois un
détenteur rattaché, elle n'est plus lue pour son adresse. Restent sur la
colonne, à dessein : les avertissements (`hasHolder`, une présence), le suivi
commercial, les comptes comptoir, la réhydratation de l'agrégat. Un changement
d'adresse dans le profil la laisse en retard, sans effet puisque personne ne la
lit alors.

### 2.2 « Modifier » refuse de déplacer l'adresse

`Company.changePrimaryContact` (staff) et `changePrimaryContactAsMember`
(espace client) reçoivent l'adresse du compte détenteur, lue par le port étroit
`HolderAccountEmailReader`, et refusent une adresse différente sur la forme
normalisée (une casse ou un blanc ne sont pas un changement) :

| Geste  | Refus (409)                                                                                   |
| ------ | --------------------------------------------------------------------------------------------- |
| staff  | `HolderEmailChangeRequiresTransferError` — renvoie à « Changer l'adresse du détenteur »       |
| client | `HolderEmailChangedByMemberError` — le détenteur la change lui-même dans « Mes informations » |

Sans membre `owner`, l'adresse reste modifiable. Les deux formulaires
(`packages/b2b-ui` `contact-fields`, `emailReadOnly`) rendent l'e-mail en
lecture seule, avec le lien vers le geste.

### 2.3 Le geste « Changer l'adresse du détenteur »

`POST admin/companies/:id/holder/transfer` →
`ChangeHolderEmailCommand(companyId, newEmail, expectedRevision, intentKey, actorStaffId)`,
une fois par intention (`OncePerIntent`). Ressource `b2b_companies` : aucun
droit neuf.

1. **Même adresse** (forme normalisée) → `unchanged`, rien, pas de fait.
2. **Le compte cible passe par `GrantAccountAccess`, rôle `admin`** : il tient
   tous les cas du compte cible (schéma ci-dessus) et ses gardes ; un compte
   actif à l'adresse non prouvée est refusé (`AccountEmailUnverifiedError`),
   un compte désactivé aussi. Rôle `admin` et pas `owner` : le service rattache
   immédiatement, et un second `owner` heurterait l'index. Si l'étape 3
   échoue, la cible reste gestionnaire, état sûr qu'un nouvel essai achève.
3. **Une transaction** : `transferOwnership(companyId, from, to)` rétrograde
   l'ancien **puis** promeut le nouveau, chaque `WHERE` muré par `company_id` —
   l'ordre est imposé par l'index, vérifié à chaque instruction (il n'est pas
   `DEFERRABLE`). Rend « fait / déjà fait / course perdue » ; une course perdue
   est un 409 nommé. Dans la même transaction : la fiche
   (`Company.transferHolder`, sous `expectedRevision`), la carte du carnet de
   l'ancien détenteur s'il en a une (rôle `admin`), et le fait
   `company.ownership_transferred`, sans adresse en clair.
4. **Après la validation** : l'e-mail du compte cible, et l'avis
   `customer.holder-transferred` à l'ancien détenteur, à l'adresse de son
   **compte** (`FormerHolderNotice`, port `UserMailboxReader`), dans sa propre
   unité de travail. Il ne part que si CE geste a transféré ; un échec est
   journalisé et ne défait pas le transfert.

Le geste ne touche ni `users.email` ni Auth0 de personne (hors le
provisionnement d'une identité neuve), ni le registre marketing. Chez Auth0,
`changeEmail` ne change que l'identité du `sub` : un détenteur entré par Google
ou par code continuerait d'entrer par l'ancienne boîte, d'où le transfert
plutôt que le renommage.

`ensureNoRivalOwner` (`company-access.ts`) nomme ce geste dans son refus.

### 2.4 Les fiches divergentes

Le runbook (« Recenser les fiches dont l'adresse du détenteur diverge de son
compte ») donne la requête de lecture ; chaque écart se règle à l'écran par le
geste, jamais par une mise à jour de masse.

### 2.5 Les tests

`test/admin-holder-transfer.e2e-spec.ts` (index, course, mur, cible invitée,
cible non prouvée, reprise, avis) et `test/holder-email-on-account.e2e-spec.ts`
(lectures sur le compte, refus de « Modifier » des deux côtés, fiche
divergente).
