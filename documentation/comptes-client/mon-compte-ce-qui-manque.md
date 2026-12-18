# Mon compte dit ce qui manque au dossier

> **État : bâti et en production.** Demandé par Hugo le 2026-09-15 : « un grand
> warning en haut de la page avec la synthèse et les raccourcis, et des
> callouts dans les cards sur ce qui manque », sur le modèle de la fiche client
> de l'admin.

## Partie 1 — l'explication simple

En haut de `/mon-compte`, un encart dit au client combien d'éléments manquent
à son dossier, une ligne par élément, chacune avec un bouton qui ouvre le
dialogue où il se complète. Dans chaque carte (identité, utilisateurs, KBIS,
adresses, RIB), un encart rappelle ce qui manque à CETTE carte. Quand rien ne
manque, rien ne s'affiche. Au téléphone, l'encart du haut se replie en une
ligne et un bouton « Voir » qui ouvre la liste dans une feuille du bas
(Hugo, 2026-10-27).

Le client ne recalcule rien : il lit le **même verdict** que le staff sur la
fiche client, calculé par le serveur.

```mermaid
flowchart LR
  G["activationGate(company)<br/>(serveur)"] --> A["GET /companies/:companyId/activation"]
  M["mintBlockers du mandat"] --> F["completionItems()<br/>(fonction pure)"]
  A --> F
  F --> H["encart du haut : synthèse et raccourcis"]
  F --> C["encart de chaque carte"]
```

## Partie 2 — technique

### La lecture

`GET /companies/:companyId/activation` → `ActivationGate { canActivate,
blocking, checklist }` (`lafoliecoffee/account/http/companies.controller.ts`,
`application/queries/get-my-company-activation.handler.ts`), calculé par
`activationGate` (`account/domain/services/activation-gate.ts`) sur la même
lecture que la fiche staff. Membre de la société seulement ; un non-membre
reçoit 404, comme sur les autres routes de la société
(`apps/lfd-api/test/company-activation.e2e-spec.ts`).

### Ce que la page liste

`client/mon-compte/completion/completion-items.ts` trie les codes du serveur par
carte, leur donne un titre et un geste — aucune règle d'activation n'y vit :

| Élément                                                  | Source                                                                                                                                           | Carte / dialogue        |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------- |
| Identité légale (raison sociale, forme juridique, SIRET) | `blocking` contient `identite_legale`                                                                                                            | identité                |
| SIREN, raison sociale pour le mandat                     | `mintBlockers` : `siren_missing`, `company_name_missing` — fusionnés avec la ligne identité s'ils coexistent                                     | identité                |
| Numéro de TVA                                            | `blocking` contient `vat`                                                                                                                        | identité                |
| Numéro joignable                                         | `blocking` contient `telephone`                                                                                                                  | utilisateurs / contacts |
| Adresse de facturation                                   | `blocking` contient `facturation`                                                                                                                | adresses → facturation  |
| Adresse de livraison                                     | aucune livraison alors que la préférence d'acheminement est la livraison                                                                         | adresses → livraison    |
| Extrait KBIS                                             | pièce `kbis` non faite **et aucun extrait déposé** (non bloquant) ; déposé non certifié = information dans la carte KBIS, pas un manque          | KBIS                    |
| RIB, forme juridique du titulaire                        | `mintBlockers` : `bank_account_missing`, `holder_legal_form_missing` — seulement si la section mandat est visible et qu'aucun mandat n'est actif | RIB                     |

Ce qui ne s'affiche jamais au client : le blocage `detenteur` (celui qui lit
est déjà rattaché) et `issuer_missing` (ce n'est pas à lui d'agir).

Règles de la liste :

- **Verdict illisible** : seules les lignes tirées de `ActivationGate`
  disparaissent (identité légale, TVA, numéro joignable, facturation, KBIS) ;
  livraison et lignes du mandat restent.
- **SIREN et raison sociale pour le mandat** : même condition que le RIB —
  section mandat visible et aucun mandat actif. La section mandat n'est visible
  qu'avec un RIB : « RIB manquant » ne s'affiche donc pas en pratique, seule la
  forme juridique du titulaire peut apparaître.
- **« Empêche l'activation »** : en tête du détail d'une ligne bloquante,
  seulement pour une société `pending`.
- **Rôles** : un rôle qui n'écrit pas un carnet n'a pas de bouton (geste vide) ;
  le numéro joignable ouvre la fiche du détenteur, en lecture pour qui ne gère
  pas les contacts.
- **Relecture** : le verdict se relit après la facturation et après les
  écritures qui relisent `/me` (identité, KBIS, contacts) ; pas après le RIB,
  que `activationGate` ne lit pas — `mintBlockers` est relu par le dialogue RIB.

### La forme

- **En haut** : le composant partagé `lfd-company-activation-checklist`
  (`packages/b2b-ui/src/company/company-activation-checklist/`), précédé de la
  synthèse ; au téléphone, replié et déplié dans
  `completion/completion-sheet/`. Chaque bouton ouvre le dialogue de la carte
  (`completion/completion-open.ts`).
- **Dans chaque carte** : `completion/completion-callout/`, un `fold-callout`
  inset warning avec la même action que la carte.
- Libellés client fr/en/it (`client/copy/screens/account.copy.ts`,
  `CompletionCopy`).
