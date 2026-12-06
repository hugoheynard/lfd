# La mémoire de requête

> ✅ **R1 à R4 bâtis le 2026-12-06** : la brique (`platform/request-memo/`),
> l'encaissement (la fiche commande lit l'argent carte **1 fois au lieu de 5**,
> tenu par `admin-orders.e2e-spec.ts`) et la société servie des lecteurs du
> catalogue (`PrismaServedCompanyReader`). R4 bâti le même jour : l'audience de
> la boutique ne déduplique pas, elle lit le catalogue en mémoire
> (`CatalogAudienceSkuReader`, comme les suggestions) — 2 lectures du catalogue
> par lot avant, 0 à chaud après, tenu par `catalogue-reads.e2e-spec.ts`.
> Reste R5 (la mesure après déploiement).
>
> 📐 **Plan, 2026-12-06.** Mesure Sentry du 2026-12-06 (40
> routes les plus appelées, deux requêtes récentes chacune, après les
> jointures) ; affirmations relues dans le code le même jour. Il touche à la
> lecture de l'encaissement, que l'annulation et le remboursement consultent :
> contredit par `vitruve` le 2026-12-06 (deux bloquants, trois sérieux,
> tranchés au § 3).

# Partie 1 — L'explication simple

Un écran du back-office assemble plusieurs métiers, et chacun va chercher
lui-même ce dont il a besoin. Quand deux métiers posent **la même question**
pendant la même ouverture d'écran, elle part deux fois vers la base. La fiche
d'une commande demande ainsi « les paiements de cette commande » **cinq
fois**.

**L'idée** : pendant une requête, et seulement pendant elle, la même question
au même lecteur reçoit la même réponse, lue une seule fois. À la fin de la
requête, tout est oublié. C'est le patron « DataLoader », courant depuis
Facebook.

```mermaid
sequenceDiagram
  participant A as Rubrique annulation
  participant R as Rubrique remboursements
  participant M as Mémoire de la requête
  participant B as Base
  A->>M: les paiements de la commande X
  M->>B: une lecture
  R->>M: les paiements de la commande X
  M-->>R: la même réponse, sans relire
  Note over M: fin de la requête, tout est oublié
```

**Ce qu'elle ne fait jamais** : servir une réponse dans une transaction, ou
après une écriture de la même requête — l'écriture a pu changer la réponse.

**Le gain mesuré** : ~4 000 lectures par jour sur ~45 700 (≈ 9 %), dont
~1 500 sur la fiche commande seule (18 répétitions par ouverture sur ~44
requêtes).

# Partie 2 — Technique

## 1. Les doublons, mesurés

| Route                                          | Doublons par appel | Par jour | Ce qui est relu                                                                                     |
| ---------------------------------------------- | ------------------ | -------- | --------------------------------------------------------------------------------------------------- |
| `GET /admin/orders/:id`                        | ~18                | ~1 500   | `card_payment`, `card_refund`, `card_refund_request` (×5 chacun)                                    |
| `POST /shop/suggestions/cart/mine`             | ~6                 | ~1 100   | `companies`, menus des sites et des sous-comptes                                                    |
| `POST /admin/production/tracking/always-green` | ~2                 | ~550     | `production_day` — la journée chargée par le figement puis par le passage ; rare depuis `3953a9fdf` |
| `POST /shop/audience`                          | ~3,5               | ~300     | `catalog_items`, `catalog_categories`, réservations, surcharges                                     |

Méthode : Sentry montre chaque requête deux fois (l'opération Prisma et la
requête `pg`) ; seules les feuilles `pg` sont comptées, et un doublon est une
requête SQL **identique** répétée dans une même transaction HTTP.

## 2. La source du plus gros doublon

`PrismaCardSettlementReader.batchOf(subjects)`
(`payment/card/infrastructure/prisma-card-settlement.reader.ts`) : trois
requêtes (paiements, carnet, demandes) pour un lot de sujets. Les trois lectures
publiques du canal (`positionOf`, `refundsOf`, `refundRequestsOf`) l'appellent
chacune ; les rubriques de la fiche commande appellent chacune la leur, en
parallèle. Son commentaire le précise : appelé **dans une transaction** après
une écriture, il doit lire ce qu'elle vient d'écrire.

## 3. La brique

`platform/request-memo/` — technique pure, aucun métier. Contredite par
`vitruve` le 2026-12-06 : deux bloquants, trois sérieux, tous tranchés ici.

- **Bornée à la réponse HTTP.** Le middleware de requête ouvre la mémoire et
  la ferme quand la réponse est partie (`finish` / `close`). Ce n'est pas le
  contexte de requête qui la borne : l'outbox est réveillée dans ce contexte
  (`outbox-relay.ts`, `wake()`) et ses livraisons tournent après la réponse ;
  la clôture automatique crée son propre contexte pour toute une clôture.
  Sans réponse HTTP ouverte, pas de mémoire.
- **Jamais dans une transaction** (`isInsideTransaction()`, vrai aussi dans
  la file d'après validation), **et une validation la vide** : les deux points
  de validation (`UnitOfWork.run`, `transactional-prisma.ts`) font monter une
  génération qui entre dans la clé. Une lecture parallèle lancée avant la
  validation ne sert donc à personne après.
- **Une écriture la vide aussi** : le nombre d'écritures de la requête
  (`writesInRequest()`) entre dans la clé. Le SQL brut compte comme une
  écriture, ce qui ne peut que faire relire.
- **Clé** : la génération, le nombre d'écritures, puis la clé du lecteur —
  pour un lot de sujets, la liste **triée** de leurs clés.
- **Typée sans conversion** : chaque lecteur déclare une fois son
  `MemoScope<T>`, qui range ses promesses dans sa propre table typée.
- **La réponse n'est jamais partagée telle quelle** : ce qui est gardé, ce
  sont les lignes brutes de la base ; chaque appelant reconstruit ses objets à
  partir d'elles. Une rubrique qui trierait son tableau sur place ne touche
  que le sien.
- Une lecture rejetée n'est pas gardée.

Elle se pose **à la main**, dans l'adaptateur, autour de la lecture qui se
répète — pas par décorateur sur tous les ports.

## 4. Les lots

| Lot | Contenu                                                                                                                                                                                         |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | La brique et ses tests : même clé partagée, appels parallèles regroupés, transaction et hors requête sans mémoire, écriture entre deux appels qui fait relire, rejet non gardé.                 |
| R2  | `batchOf` de l'encaissement derrière la mémoire. E2E : la fiche commande lit l'encaissement **une** fois ; un remboursement demandé dans la même requête (écriture) puis relu voit la demande.  |
| R3  | Les suggestions du panier : trouver le lecteur qui relit la société et les menus (lecture du rang de la personne, `readCompanyStanding` probable — à ouvrir), et le mettre derrière la mémoire. |
| R4  | L'audience de la boutique : vérifier d'abord si elle doit lire le catalogue en mémoire (`withCatalogueSnapshot`) plutôt que de dédupliquer ; sinon la mémoire.                                  |
| R5  | Mesure Sentry après déploiement, même méthode qu'au § 1.                                                                                                                                        |

## 5. Ce qui n'est pas décidé

- Une **porte** qui repérerait une lecture répétée sans mémoire : rien de
  statique ne voit deux appels d'une même requête. La mesure Sentry du § 1
  reste l'outil ; à refaire après chaque gros écran.
- Le **chargement en double du toujours vert** (le figement recharge la
  journée sous verrou) : il est dans une transaction, donc hors de la mémoire ;
  devenu rare, il ne vaut pas un chantier.
