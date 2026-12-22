# Le mandat SEPA, côté client — `/mon-compte`

## Partie 1 — l'explication simple

À côté de sa carte RIB, le client d'un compte prélevé a une carte **mandat** :
il génère son mandat, le voit, le télécharge, le renvoie daté et signé en
déposant le scan. Il règle aussi lui-même les deux zones libres du papier
(zone 14, sa référence ; zone 19, le numéro de contrat). Le staff, lui,
**active** le mandat sur la preuve du papier signé : rien ne prélève tant
qu'il ne l'a pas fait.

Tout cela n'est visible des clients que quand le drapeau `customerMandate`
est **ouvert**. Fermé, les routes client refusent et le staff garde tous ses
gestes.

```mermaid
stateDiagram-v2
  [*] --> draft: le client (ou le staff) génère le mandat
  draft --> draft: dépôt du scan signé (remplace la pièce)
  draft --> revoked: RIB ou zones 14/19 changés
  draft --> active: le staff active, sur preuve
  active --> revoked: le staff révoque
```

Deux règles tiennent le papier vrai :

- **tant qu'un brouillon existe**, changer le RIB ou les zones 14/19 (staff ou
  client) le révoque : le papier imprimé ne nommerait plus le bon compte ;
- **sous un mandat actif**, le client ne peut plus changer ni son RIB ni ses
  zones : un changement de banque passe par le staff.

Pas de signature électronique : aucun prestataire n'est intégré.

## Partie 2 — technique

Code : `apps/lfd-api/src/lafoliecoffee/payments/`. Le schéma et le type de
paiement que le mandat fige sont décrits dans
[`mandat-deux-schemas.md`](mandat-deux-schemas.md) ; le RIB client dans
[`rib-client.md`](rib-client.md).

### Le drapeau

`customerMandate` (`packages/contracts/shared/src/feature-access.levels.ts`,
niveaux `closed` / `open`, défaut `closed`) est **non exemptible** : le
résolveur saute les exemptions pour cette clé
(`feature-access/domain/feature-level-resolution.ts`), parce que ce qu'il ouvre
produit une autorisation de débit opposable. Les handlers le lisent par le port
`domain/ports/customer-mandate-gate.ts`, après le mur tenant ; fermé, ils
lèvent `CustomerMandateClosedError` (409).

### Les routes client

`http/company-mandate.controller.ts`, sous `companies/:companyId` :

| Route                      | Cas                                  | Ce qu'il fait                                                                                            |
| -------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `GET mandate`              | `GetMyCompanyMandateQuery`           | `CustomerMandateView` (`id`, `reference`, `status`, `hasProof`, `proofFileName`, `acceptedAt`) ou `null` |
| `POST mandate`             | `MintMyCompanyMandateCommand`        | frappe un brouillon, ou rend le brouillon existant ; refusé si un mandat est actif, et sans RIB          |
| `GET mandate/document.pdf` | `GetMyCompanyMandateDocumentQuery`   | le PDF nominatif, **brouillon seulement** ; l'IBAN entier y figure                                       |
| `PUT mandate/proof`        | `AttachMyCompanyMandateProofCommand` | dépôt du scan (multipart `file`), sur le brouillon seulement ; un nouveau dépôt remplace la pièce        |
| `GET mandate-options`      | `GetMyCompanyMandateOptionsQuery`    | zones 14 et 19, `null` tant qu'aucun RIB n'est déposé                                                    |
| `PUT mandate-options`      | `SetMyCompanyMandateOptionsCommand`  | réécrit les zones, réponse 204                                                                           |

Ordre des refus : non-membre 404 → rôle ni détenteur ni facturation 403 →
drapeau fermé 409 → règle métier. Pour les zones : sans RIB
`MandateOptionsWithoutBankAccountError` (404), sous un mandat actif
`MandateOptionsBoundToActiveMandateError` (409) ; le staff n'a pas ce second
refus. Pour le RIB client sous un mandat actif :
`BankAccountBoundToActiveMandateError` (409).

### Les règles dans l'agrégat

`domain/entities/payment-mandate.ts` : `attachProof` refuse hors `draft`
(`MandateNotProvableError`) ; l'activation exige une preuve sur ce mandat
(`MandateUnprovenError`) et révoque l'ancien actif dans la même transaction.
Pas de mandat sans RIB, côté staff comme côté client.

### La révocation du brouillon

Toute écriture du RIB (`application/commands/record-company-bank-account.ts`)
ou des zones 14/19 (`application/commands/record-mandate-options.ts`, partagée
par le handler staff et le handler client) passe par
`application/draft-mandate-voiding.ts` : le brouillon est révoqué dans l'unité
de travail de l'écriture, sa pièce purgée, la cloche du staff sonne hors
transaction.

### Le journal

Faits (`domain/events/payment-mandate-facts.ts`), écrits dans la transaction
de l'écriture : frappe, dépôt de scan, activation,
`payment_mandate.draft_voided` (porte `via` : `staff` | `customer`, et sa
cause, dont `mandate_options_changed`), `payment_mandate.options_changed` à
**toute** réécriture des zones, brouillon ou pas (sujet : le RIB, charge :
`companyId`, zones normalisées, `via`). Rien n'est écrit sur un refus. Le
dépôt de pièce écrit l'objet stocké **avant** la transaction : si elle échoue,
la pièce est orpheline (accepté).

### Le front client

`apps/lfc-ecommerce-frontend/src/app/client/mon-compte/mandate/` :
`mandate-section.ts`, `mandate-desk-card/`, `mandate-mobile-card/`,
`mandate-panel/`, `mandate-proof-dialog/`, `mandate-options-panel/`,
`mandate-blockers/`. Service : `client/client-mandate.service.ts`. États
affichés : brouillon, preuve déposée, actif, aucun mandat en cours.

### Les tests

`apps/lfd-api/test/customer-mandate.e2e-spec.ts`,
`apps/lfd-api/test/customer-mandate-options.e2e-spec.ts`.

## Reste à faire

- La signature électronique : aucune intégration.
- Le changement du RIB d'un mandat **actif** par le staff n'a pas de mécanisme
  propre : [`todo-mandat-core-contre-b2b.md`](todo-mandat-core-contre-b2b.md).
- La revue de la transmission (prise de compte par jeton volé, lecture de
  l'IBAN par le PDF du mandat) :
  [`todo-rib-client-transmission.md`](todo-rib-client-transmission.md).
