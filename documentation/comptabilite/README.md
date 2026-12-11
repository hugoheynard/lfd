# Comptabilité — qui encaisse, sous quelle identité, et par quel moyen

Tout ce qui touche à **l'entité qui émet** et au **prélèvement**. Le reste du
commerce — le compte client, la commande, le catalogue — vit dans
[`../b2b/`](../b2b).

Ce dossier a été ouvert le **2026-09-10**, en sortant deux documents de `b2b/`.
Ils y étaient rangés par projet ; ils se lisent par sujet, et ce sujet-là a
gagné son propre contexte dans le code (`apps/lfd-api/src/lafoliecoffee/accounting/`), son
propre droit staff (`b2b_accounting`) et son propre espace dans le back-office.

> **État des moyens de paiement au 2026-10-14 (Hugo).**
>
> - **Prélèvement** : _2026-10-23 — la banque a répondu aux 31 questions :
>   [`prelevement/reponses-de-la-banque.md`](prelevement/reponses-de-la-banque.md)._ Avant cette date, elle n'avait répondu à
>   **aucune** de nos 31 questions sur le prélèvement
>   ([`prelevement/question-banque.md`](prelevement/question-banque.md),
>   [`prelevement/question-banque-v2.md`](prelevement/question-banque-v2.md)).
>   Le prélèvement n'est donc pas encore éprouvable en réel.
> - **Particuliers (B2C)** : le **seul** moyen de paiement est **Stripe**, à
>   **1,25 % + 0,25 € de commission par transaction**.

## Par où entrer

Rangé par thème le 2026-10-08 (Hugo : « mets `facturation` en sous-dossier de
`comptabilite`, et classe les docs par thème »). Chaque sous-dossier garde ses
plans, ses docs d'état et ses todos (les todos vivent **ici** et non dans
`../todos/`, décidé par Hugo le 2026-09-15).

| Dossier                                                      | Ce qu'on y trouve                                                                                                                                                                                                          |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`facturation/`](facturation)                                | la facture : simulateur de dossier, émission Factur-X, bons et facture concordants, le prélèvement qui suit la facture                                                                                                     |
| [`prelevement/`](prelevement)                                | le prélèvement SEPA : le document unique, le mois automatique, le lot figé, les blocages, les rejets, les questions à la banque                                                                                            |
| [`mandat/`](mandat)                                          | le mandat et le RIB : RUM, mandat côté client, deux schémas, mentions obligatoires, RIB client                                                                                                                             |
| [`fidelite/`](fidelite)                                      | les points de fidélité et les questions au cabinet                                                                                                                                                                         |
| [`prix/`](prix)                                              | les limites de prix                                                                                                                                                                                                        |
| [`caisse/`](caisse)                                          | pourquoi nous n'avons pas de logiciel de caisse certifié : la tolérance du BOFiP, et ce qui la ferait tomber                                                                                                               |
| [`le-paiement-par-virement.md`](le-paiement-par-virement.md) | ✅ état (2026-11-12) — le virement, second moyen du paiement différé : IBAN aux quatre yeux, moyen daté du payeur, facture au virement, virement reçu, virements en retard ; reste le moyen figé dans la vue d'une facture |
| [`lexique.md`](lexique.md)                                   | quand un sigle bloque la lecture : ICS, RUM, SDD, `pain.008`, séquences                                                                                                                                                    |
| [`planche-des-documents.md`](planche-des-documents.md)       | la planche d'exemples : les bons et la facture rendus sur des données fixes, pour un contrôle visuel                                                                                                                       |

### Prélèvement

| Doc                                                                                                      | État                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`prelevement/prelevement-sepa.md`](prelevement/prelevement-sepa.md)                                     | **Toujours.** Le document unique du sujet : l'objectif, l'état des lieux vérifié, le mandat, l'IBAN, le fichier `pain.008`, les objections ouvertes et le découpage.                                                                                                                                                                                                            |
| [`prelevement/prelevement-automatique.md`](prelevement/prelevement-automatique.md)                       | ✅ doc d'état — le mois de prélèvement : réglages, calendrier TARGET2, avis, préparation automatique, écran « Prélèvement du mois »                                                                                                                                                                                                                                             |
| [`prelevement/lot-de-prelevement-fige.md`](prelevement/lot-de-prelevement-fige.md)                       | ✅ doc d'état — le lot figé : un pain.008 stocké par entité, schéma et cycle, identifiants SEPA par lot, état par commande, constituer, annuler, marquer déposé avec relecture, réglée autrement                                                                                                                                                                                |
| [`prelevement/plan-prelevement-d-essai.md`](prelevement/plan-prelevement-d-essai.md)                     | ✅ en production (vérifié dans le code le 2026-12-11) — le prélèvement d'essai sur nos établissements, devenu multi-débiteurs (`plan-essai-a-plusieurs-debiteurs.md`) ; à transformer en doc d'état                                                                                                                                                                             |
| [`prelevement/plan-essai-a-plusieurs-debiteurs.md`](prelevement/plan-essai-a-plusieurs-debiteurs.md)     | ✅ bâti le 2026-11-18, éprouvé à la banque sur deux établissements le 2026-11-23 — un fichier d'essai qui débite plusieurs de nos établissements ; contredit par vitruve                                                                                                                                                                                                        |
| [`prelevement/blocage-du-prelevement.md`](prelevement/blocage-du-prelevement.md)                         | ✅ doc d'état — bloquer le prélèvement d'un client (carte forcée, crédit gardé)                                                                                                                                                                                                                                                                                                 |
| [`../payment/les-liens-de-paiement.md`](../payment/les-liens-de-paiement.md)                             | ✅ doc d'état — le lien d'une commande, la demande de paiement libre par la porte du bloc `payment`, l'avis à la comptabilité                                                                                                                                                                                                                                                   |
| [`prelevement/procedure-de-prelevement.md`](prelevement/procedure-de-prelevement.md)                     | 🟡 procédure, futur runbook (vérifié dans le code le 2026-12-11) — l'écran et ses routes sont en production ; restent hors outil la signature échouée (§ 2.8) et le remboursement (§ 4.2), et le § 2.4 dit encore qu'un client sans mandat bloque le dépôt, ce qui n'est plus vrai                                                                                              |
| [`prelevement/plan-plafonds-de-la-banque.md`](prelevement/plan-plafonds-de-la-banque.md)                 | ✅ en production, PL1 et PL2 (vérifié dans le code le 2026-12-11) — les plafonds de la banque notés sur l'entité et l'avertissement sur le lot ; reste Q-B7 (le mois du cumul) ; à transformer en doc d'état                                                                                                                                                                    |
| [`prelevement/plan-page-procedure-de-prelevement.md`](prelevement/plan-page-procedure-de-prelevement.md) | ✅ en production, P1 à P4 (vérifié dans le code le 2026-12-11) — la page « Procédure de prélèvement » ; P4 deviendrait un blocage selon une réponse de la banque encore attendue ; à transformer en doc d'état                                                                                                                                                                  |
| [`prelevement/reponses-de-la-banque.md`](prelevement/reponses-de-la-banque.md)                           | ✅ les réponses de la banque (2026-10-23) : ce qu'elles veulent dire, l'écart avec le code, la liste à faire et les décisions                                                                                                                                                                                                                                                   |
| [`prelevement/prerequis-export-ribs.md`](prelevement/prerequis-export-ribs.md)                           | ✅ bâti (2026-10-23) — la référence des RIB côté banque, et l'export des comptes destinataires (carte « Comptes à la banque ») ; choix faits sans réponse de la banque au § 7 : le fichier des comptes destinataires colonne par colonne, nouveaux seulement, 200 lignes, notre export (option B) avec le fichier rendu par CENET en filet ; questions et objections de vitruve |
| [`prelevement/prerequis-export-mandats.md`](prelevement/prerequis-export-mandats.md)                     | ✅ (2026-10-23) — l'import des mandats dans CENET rassemblé : questions, réponses 10–15, modèle colonne par colonne (18 colonnes, K et L supposés), règles (nouveaux seulement, 200 lignes, nom ≤ 140, compte rendu avant « importé »), hypothèses et décisions                                                                                                                 |
| [`prelevement/question-banque.md`](prelevement/question-banque.md)                                       | 🟡 réponses reçues le 2026-10-23 (vérifié dans le code le 2026-12-11) ; restent ouvertes Q3 (CGV et re-signature), Q5 (niveau eIDAS), Q26 (liste des motifs de rejet)                                                                                                                                                                                                           |
| [`prelevement/question-banque-v2.md`](prelevement/question-banque-v2.md)                                 | ❓ deuxième envoi : le mandat B2B d'un entrepreneur individuel sur un compte de particulier (2026-10-12) — aucune réponse consignée                                                                                                                                                                                                                                             |
| [`prelevement/retours-bancaires.md`](prelevement/retours-bancaires.md)                                   | ✅ doc d'état — les rejets, retours et contestations d'une ligne de lot : saisie ou import pain.002 / camt.054, la commande `returned` attend un geste (re-présenter, régler autrement, passer en perte)                                                                                                                                                                        |

### Mandat et RIB

| Doc                                                                                          | État                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`mandat/rum.md`](mandat/rum.md)                                                             | la **référence unique de mandat** : contraintes, frappe, pourquoi ce n'est plus l'identifiant du mandat                                                                                                                                                                |
| [`mandat/mandat-deux-schemas.md`](mandat/mandat-deux-schemas.md)                             | ✅ doc d'état — CORE ou interentreprises au choix de l'entité, figé sur le mandat                                                                                                                                                                                      |
| [`mandat/rib-client.md`](mandat/rib-client.md)                                               | ✅ doc d'état — le client voit et saisit le RIB de sa société ; refusé si un mandat est actif                                                                                                                                                                          |
| [`mandat/export-des-mandats-pour-la-banque.md`](mandat/export-des-mandats-pour-la-banque.md) | ✅ doc d'état — le CSV d'import des mandats du portail de la banque (A–H) : un export figé par empreinte de l'IBAN, fichier recalculé sous droit d'écriture, « Marquer importé », sans IBAN en base                                                                    |
| [`mandat/plan-mandat-client.md`](mandat/plan-mandat-client.md)                               | ✅ en production — le mandat côté client, derrière le drapeau `customerMandate`                                                                                                                                                                                        |
| [`mandat/mentions-obligatoires-du-mandat.md`](mandat/mentions-obligatoires-du-mandat.md)     | ✅ doc d'état, en production — SIREN, forme juridique du titulaire, frappe refusée sans ses mentions                                                                                                                                                                   |
| [`mandat/restes-du-mandat.md`](mandat/restes-du-mandat.md)                                   | ✅ doc d'état — `DtOfSgntr`, verrou du créancier, purge ; amendement différé                                                                                                                                                                                           |
| [`mandat/todo-mandat-restes-de-la-frappe.md`](mandat/todo-mandat-restes-de-la-frappe.md)     | 🟡 l'amendement d'un mandat actif n'est pas bâti (vérifié dans le code le 2026-12-11), en attente de la banque ; les colonnes Stripe restent en base, ignorées à la lecture                                                                                            |
| [`mandat/todo-mandat-core-contre-b2b.md`](mandat/todo-mandat-core-contre-b2b.md)             | 🟡 le schéma n'est plus en dur (vérifié dans le code le 2026-12-11) : le lot déclare celui du mandat ; restent le libellé exact de la banque, la mention « 13 mois » et le second débit d'un mandat ponctuel ; le fichier cite encore `SEPA_SCHEME`, qui n'existe plus |
| [`mandat/todo-rib-client-transmission.md`](mandat/todo-rib-client-transmission.md)           | 🔴 rien de décidé (vérifié dans le code le 2026-12-11) — l'IBAN saisi par le client monte en clair avant d'être scellé : journaux, prise de compte, PDF, correction sans IBAN                                                                                          |

### Fidélité et prix

| Doc                                                                                                                  | État                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| [`fidelite/points-de-fidelite.md`](fidelite/points-de-fidelite.md)                                                   | 🟡 en production pour les particuliers (vérifié dans le code le 2026-12-11) ; fermé aux pros (lot F non bâti, `openToPro` refusé) |
| [`fidelite/plan-points-de-fidelite.md`](fidelite/plan-points-de-fidelite.md)                                         | 🟡 l'histoire de la décision (vérifié dans le code le 2026-12-11) : particuliers bâtis, pros fermés                               |
| [`fidelite/question-cabinet-fidelite-et-cartes-cadeaux.md`](fidelite/question-cabinet-fidelite-et-cartes-cadeaux.md) | ❓ la question au cabinet — pas de réponse consignée ; Hugo a tranché « rabais » le 2026-09-27                                    |
| [`prix/limites-de-prix.md`](prix/limites-de-prix.md)                                                                 | ✅ doc d'état — la limite qui protège la marge des actions cumulées                                                               |

> **Fusion du 2026-09-12.** Trois documents se partageaient le prélèvement — le
> socle Stripe, la conception directe, et le format du fichier. Ils se
> contredisaient **volontairement** (le premier décrivait un système qu'on
> quitte), et chacun portait un bandeau pour le dire. Ça marche tant qu'on sait
> lequel lire en premier ; ce savoir-là ne se transmet pas. Les trois sont
> supprimés, leur contenu est dans le document unique, et les contradictions y
> sont racontées **au passé** plutôt que mises en vis-à-vis.

## Ce qu'il faut savoir avant d'y toucher

### L'entité juridique émettrice (`LegalEntity`) — en service

Code : `apps/lfd-api/src/lafoliecoffee/accounting/`. Écran : Comptabilité › Entités
juridiques. Ouvert à l'écran le 2026-09-12, il fonctionne.

- **Trois ports sur une seule table**, et un seul est exporté. `CreditorReader`
  rend une **copie figée** ; exporter le port d'écriture laisserait un autre
  contexte charger l'agrégat et le muter depuis chez lui, et l'immuabilité de
  l'ICS ne serait plus tenue par personne.
- **L'ICS ne se remplace pas.** Chaque mandat signé le porte imprimé.
- **L'IBAN créancier entre par une seule route et ne ressort par aucune.** La
  vue n'en rend que quatre caractères. Un e2e le tient sur ce que le serveur
  **sérialise**, pas sur ce qu'un mapper prétend.
- Le **logo** est une donnée, pas une constante du produit : une seconde entité
  aurait le sien.
- La surface HTTP est en **trois contrôleurs** depuis le 2026-09-12 — le
  registre, ce qui décide de l'encaissement (ICS, compte, pré-notification), et
  ce qui sort en octets (logo, fiche de mandat). Même adresse de base.

### Le mandat SEPA — trois choses portent ce nom

| Ce qui existe                   | Où                                               | État                                                                                                                                                                                                                     |
| ------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Le mandat **Stripe**            | `src/lafoliecoffee/payments/`                    | **supprimé** le 2026-09-19 — aucun mandat Stripe en production (Hugo) ; ses deux colonnes restent en base, ni lues ni écrites ([`mandat/todo-mandat-restes-de-la-frappe.md`](mandat/todo-mandat-restes-de-la-frappe.md)) |
| Le **mandat imprimé**           | `accounting/domain/services/sepa-mandate-pdf.ts` | **livré** — CORE ou interentreprises selon le mandat ; marqué EXEMPLE sans RUM, signable avec                                                                                                                            |
| Le mandat **direct**, nominatif | `src/lafoliecoffee/payments/`                    | **livré** — frappé, imprimé, envoyé, activé sur preuve ; restes dans [`mandat/todo-mandat-restes-de-la-frappe.md`](mandat/todo-mandat-restes-de-la-frappe.md)                                                            |

### La RUM

Frappée à chaque mandat par `Rum.mint`
(`src/lafoliecoffee/accounting/domain/value-objects/rum.ts`) — sa forme et ses bornes sont
dans [`mandat/rum.md`](mandat/rum.md).

## Ce qui n'est pas ici

- **La facturation** — [`../b2b/architecture-facturation.md`](../b2b/architecture-facturation.md),
  dont le document unique périme la tranche 7 et la §6. Elle déménagera ici le
  jour où son code rejoindra `lafoliecoffee/accounting/`, pas avant : un doc qu'on range
  d'après un plan décrit un dépôt qui n'existe pas.
- **Les alertes de compte client**, la **commande**, le **catalogue** — dans
  `../b2b/` et `../commandes/`.

## L'état d'esprit

Quatre **objections bloquantes** restent ouvertes, et le document unique dit
laquelle bloque quelle tranche. **Aucune ne touche l'entité juridique** — c'est
pour ça que la reprise a commencé par elle, et pas parce que c'était le plus
facile.

Et une question qui n'est pas technique : **le calcul des frais**, motif
d'origine de tout le chantier, n'a jamais été chiffré contre le coût d'un
émetteur direct. Une reprise devrait commencer par là.
