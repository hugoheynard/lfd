# La carte des moyens de paiement — La Folie Coffee

> Doc d'état, relevée dans le code le 2026-12-18. Elle range **qui peut payer
> comment**, selon qui commande (l'audience) et qui saisit (le client ou
> l'équipe). Elle ne décrit pas la mécanique (voir
> [`le-bloc-payment.md`](le-bloc-payment.md),
> [`les-liens-de-paiement.md`](les-liens-de-paiement.md)).

# Partie 1 — L'explication simple

Une commande se règle d'**une** de trois façons :

- **tout de suite, chez nous** — par carte (Stripe), en ligne, ou par un
  **lien de paiement** envoyé au client ;
- **plus tard, chez nous** — **au compte** : la commande entre dans une
  facture, réglée par **prélèvement SEPA** ou par **virement** ;
- **ailleurs** — à la **caisse de la boutique** ou par une **application
  tierce** : notre système ne sait jamais qu'elle est payée.

Et une commande peut être **offerte** (rien à encaisser), ou **interne** (un
de nos restaurants : rien à encaisser non plus).

```mermaid
flowchart TD
  Q{"Qui commande ?"}
  Q -->|"Visiteur anonyme (vitrine invitée)"| CB1["Carte, toujours"]
  Q -->|"Particulier connecté"| CB2["Carte"]
  Q -->|"Pro sans crédit"| CB3["Carte"]
  Q -->|"Pro avec crédit accordé"| PRO["Carte OU au compte, au choix"]
  Q -->|"Organisme public"| PUB["Au compte seulement, facture au virement"]
  Q -->|"Un de nos restaurants"| INT["Rien à encaisser"]
  PRO --> FAC["Facture : prélèvement SEPA ou virement"]
```

## Le tableau — commande passée par le client

| Audience                                     | Carte en ligne | Au compte | Remarque                                                                            |
| -------------------------------------------- | :------------: | :-------: | ----------------------------------------------------------------------------------- |
| Visiteur anonyme (vitrine, commande invitée) |       ✅       |    ❌     | La carte toujours ; un total nul ne crée aucune intention                           |
| Particulier connecté (espace perso)          |       ✅       |    ❌     | Sans société, jamais de compte                                                      |
| Pro — société en attente ou suspendue        |       ✅       |    ❌     | Le compte exige une société **active**, et un payeur actif                          |
| Pro — société active, sans crédit            |       ✅       |    ❌     | Demander le compte est refusé (`TermsNotGrantedError`), jamais rabattu sur la carte |
| Pro — société active, crédit accordé         |       ✅       |    ✅     | Payer comptant reste toujours possible ; rien de choisi → au compte                 |
| Pro — crédit accordé, prélèvement bloqué     |       ✅       |    ❌     | Le compte est refusé s'il est demandé ; rien de choisi → carte                      |
| Organisme public (forme juridique)           |       ❌       |    ✅     | La carte est refusée ; un compte qui ne règle pas est refusé, sans repli            |
| Un de nos restaurants (commande interne)     |       ❌       |     —     | Rien à encaisser : la carte demandée est refusée                                    |

Le crédit lu est celui du **payeur** : un site qui suit la facturation de son
principal commande au compte de ce principal.

## Le tableau — commande saisie par l'équipe (back-office)

**Pour un pro** (« Passer une commande au nom d'un client ») — trois choix :

| Choix à l'écran                 | Valeur    | Qui y a droit                                                                                                                                |
| ------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| « Au compte, à facturer »       | `account` | Société active dont le payeur a un crédit accordé ; un **compte ouvert au comptoir** seulement pour qui détient `b2b_counter_accounts:write` |
| « Lien de règlement au client » | `link`    | Tout pro ; **refusé** à un organisme public et à une commande interne                                                                        |
| « Offerte »                     | `offered` | Rien à encaisser ; le droit d'offrir se garde à part, et la nature est obligatoire                                                           |

**Pour un particulier** (comptoir) — le règlement n'est jamais chez nous :

| Choix                                  | Valeur              | Ce que ça veut dire                                                       |
| -------------------------------------- | ------------------- | ------------------------------------------------------------------------- |
| À la caisse de la boutique, au retrait | `shop_till`         | Le défaut ; la caisse encaisse au comptoir                                |
| Déjà réglée à la caisse de la boutique | `shop_till_prepaid` | Rien à prendre au retrait                                                 |
| Réglée par une application tierce      | `third_party_app`   | Nom (et référence) de l'appli copiés ; **aucun e-mail** ne part au client |
| Offerte                                | —                   | Commande offerte d'un particulier, sans encaissement                      |

Ces trois lieux laissent `payment_status` à `not_required` : la boutique a sa
propre caisse, et rien ne s'encaisse au comptoir par notre système.

## Le règlement de la facture (les commandes « au compte »)

| Moyen            | Pour qui                                                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Prélèvement SEPA | Pro avec mandat signé (schéma CORE ou B2B) ; jamais un organisme public, ni un compte ouvert au comptoir tant qu'il n'est pas converti |
| Virement         | Organisme public (toujours) ; compte ouvert au comptoir ; tout pro au virement                                                         |
| Carte            | Facture des commandes déjà payées par carte (« acquittée »)                                                                            |
| Rien à régler    | Facture à total nul                                                                                                                    |

Le lien de paiement **libre** (une demande sans commande, avec sa nature) sert
à encaisser hors commande, pour n'importe quel client.

# Partie 2 — Où le code le tient

| Règle                                                      | Fichier                                                                                                                               |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Choix carte / compte du client (`requiresCardFor`)         | `apps/lfd-api/src/lafoliecoffee/orders/application/services/order-settlement.ts`                                                      |
| Le crédit et le statut du payeur                           | `apps/lfd-api/src/lafoliecoffee/shared/account-settlement/account-settlement.ts`                                                      |
| Vitrine invitée : la carte, toujours                       | `apps/lfd-api/src/lafoliecoffee/orders/application/commands/place-shop-order.handler.ts`                                              |
| Choix de l'équipe pour un pro (`account`/`link`/`offered`) | `packages/contracts/shared/src/admin-order.ts` (`staffSettlementSchema`) et `orders/application/services/staff-settlement-refusal.ts` |
| Comptoir particulier (lieux hors de chez nous)             | `orders/domain/value-objects/settlement-venue.ts`, `orders/application/services/counter-outside-settlement.ts`                        |
| Contrat client (`card` / `account` / `null`)               | `packages/contracts/shared/src/order.ts` (`orderSettlementSchema`)                                                                    |
| Statuts en base                                            | `apps/lfd-api/prisma/schema/public/orders.prisma` (`PaymentStatus`, `IntendedSettlement`, `SettlementVenue`)                          |
| Moyens d'une facture et leurs refus                        | `lafoliecoffee/accounting/domain/errors/collection-means-errors.ts`, `invoicing/invoice/domain/services/invoice-request-refusals.ts`  |
| Statut de règlement d'une facture                          | `lafoliecoffee/accounting/domain/services/invoice-settlement.ts`                                                                      |

**Non vérifié ici** : le réglage « lien sur la vitrine pour un pro sans
crédit » (Q7, cité dans `staff-settlement-refusal.ts`), les paniers
récurrents et les reliquats, qui suivent a priori les mêmes règles que la
passation dont ils héritent.
