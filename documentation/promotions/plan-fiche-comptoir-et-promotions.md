# Plan — à quelles promotions a droit une fiche du comptoir

> **Plan, doc-first**, écrit le 2026-12-19. Rien n'est bâti. Touche
> **l'argent** (une remise) et ajoute une colonne.
>
> 🔴 **Contredit par `vitruve` le 2026-12-19 (deux BLOQUANTS, sept
> SÉRIEUX) : la révision du § 7 l'emporte sur les §§ 3 à 6.**

## 0. La demande

> « j'ai une copine à qui on a fait une fiche et elle a la promo 20 %, c'est
> normal ? c'est pas vraiment un compte » — puis « on doit trouver une
> solution » et « possible d'avoir un réglage pour le définir ? » — Hugo,
> 2026-12-19.

## 1. En simple

Aujourd'hui, une commande saisie au comptoir sur la fiche d'un particulier
compte comme celle d'un **particulier inscrit**. Une promotion « −20 % ·
particuliers inscrits » s'applique donc à une personne qui n'a **pas de compte**
et ne peut pas se connecter.

On ajoute un **réglage**, sur la page des promotions :

> **Une fiche sans compte, au comptoir, reçoit les promotions des…**
> — **particuliers inscrits** (ce qui se passe aujourd'hui, le défaut)
> — **particuliers invités** (comme un client de passage en ligne)
> — **ni l'un ni l'autre** (seules « tous les particuliers » et « tout le
> monde » s'appliquent)

Le choix vaut pour **toutes** les fiches sans compte et pour les commandes
saisies **après** le changement. Une commande garde le choix en vigueur le jour
où elle a été saisie, même si on la modifie ensuite. Le jour où la personne crée
son compte en ligne, elle redevient une inscrite comme les autres.

```mermaid
flowchart LR
  S[Saisie au comptoir<br/>sur une fiche] --> Q{La fiche a-t-elle<br/>un compte ?}
  Q -- oui --> R[Promotions des inscrits]
  Q -- non --> P{Réglage}
  P -- inscrits --> R
  P -- invités --> G[Promotions des invités]
  P -- ni l'un ni l'autre --> N[Ni invités ni inscrits]
```

## 2. Ce qui existe (ouvert et vérifié le 2026-12-19)

| Pièce                                                                                                                                                                   | Où                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| La porte d'entrée d'une commande, `guest` ou `registered`, figée sur la commande ; `guest` ne naît que sur la boutique publique (CHECK `orders_buyer_kind_guest_shape`) | `lafoliecoffee/orders/domain/value-objects/order-buyer-kind.ts`                             |
| La saisie au comptoir pour une fiche pose `REGISTERED_BUYER`                                                                                                            | `lafoliecoffee/orders/application/services/counter-particular-order-preparation.ts` (l. 59) |
| Même chose pour la commande offerte à un particulier                                                                                                                    | `offered-particular-order-preparation.ts` (l. 56)                                           |
| Le ciblage des promotions lit `buyerKind` ; `unknown` n'admet ni « invités » ni « inscrits »                                                                            | `lafoliecoffee/promotions/domain/promotion-targeting.ts` (`PromotionBuyerKind`)             |
| La révision rechiffre avec le `buyerKind` figé de la commande                                                                                                           | `orders/revision/application/services/order-revising.service.ts` (l. 294, 527)              |
| Une fiche sans compte = `users.auth0_sub` NULL (fiche du comptoir, ou fiche invitée de la boutique)                                                                     | `account/infrastructure/prisma-particular.registry.ts`, `counter-buyer-guest-file.ts`       |

## 3. La règle

- **La porte d'entrée ne change pas.** `orders.buyer_kind` reste `registered`
  pour une saisie de l'équipe : c'est un contrat servi et un CHECK, et il dit
  vrai (l'équipe a reconnu la personne).
- **Le public des promotions devient un fait à part**, établi au serveur au
  moment de la saisie : `promotion_buyer_kind` (`guest` | `registered` |
  `unknown`), **figé sur la commande** comme `buyer_kind`. `unknown` est la
  valeur existante qui n'admet ni invités ni inscrits : « ni l'un ni l'autre »
  n'invente donc rien.
- Il vaut :
  - `registered` si la fiche **a** un compte (`auth0_sub` non nul) ;
  - sinon la valeur du **réglage**.
- Une commande sans `promotion_buyer_kind` (toutes celles d'avant) se lit avec
  son `buyer_kind` : rien ne change pour le passé.
- La révision rechiffre avec `promotion_buyer_kind ?? buyer_kind` — jamais le
  réglage du jour.

## 4. Ce qu'on bâtit

1. **Le réglage** : une valeur `counter_fiche_promotion_audience`
   (`registered` | `guest` | `none`), défaut `registered`. Une écriture
   journalisée (qui, quand, avant → après) ; une ressource staff existante des
   promotions pour le droit (aucune migration n'accorde de droit).
2. **La commande** : colonne nullable `orders.promotion_buyer_kind` + CHECK sur
   ses trois valeurs (migration additive, rollback = retirer la colonne, sans
   perte : la valeur se relit de `buyer_kind`).
3. **La saisie** : `counter-particular-order-preparation` et
   `offered-particular-order-preparation` établissent le fait (fiche avec ou
   sans compte, réglage) et le passent au chiffrage et à la commande. Le devis
   de la saisie (l'estimation avant validation) le lit aussi, pour que le prix
   annoncé soit le prix facturé.
4. **La révision** : `promotion_buyer_kind ?? buyer_kind`.
5. **L'écran** : une carte « Fiches du comptoir » sur la page des promotions,
   trois choix et la phrase du § 1. La saisie au comptoir montre déjà le prix
   remisé : elle suit d'elle-même.

## 5. Ce qui ne change pas

- La boutique en ligne : invités et inscrits comme aujourd'hui.
- Les pros : non concernés (une fiche du comptoir n'a pas de société).
- Les commandes déjà passées : leur prix et leurs remises ne bougent pas.

## 6. Questions

| Question                                                             | Proposition                                                |
| -------------------------------------------------------------------- | ---------------------------------------------------------- |
| Défaut du réglage                                                    | `registered` : rien ne change tant que Hugo ne choisit pas |
| Une fiche invitée de la boutique (sans compte) commandée au comptoir | même règle : elle est sans compte                          |

## 7. Contradiction — `vitruve`, 2026-12-19 : deux BLOQUANTS, sept SÉRIEUX

🔴 **Cette révision l'emporte sur les §§ 3 à 6 là où ils divergent.**

### 7.1 Les bloquants, corrigés

**B1 — tout ce qui rechiffre lit le fait figé, pas seulement la révision.** Le
complément de commande rechiffrait avec `buyer_kind`
(`orders/supplement/application/services/supplement-pricing.ts:130`,
`prisma-supplement-origin.reader.ts:87`, `delivered-supplement-judge.ts:252`) :
la remise retirée y serait revenue. Règle : **tout lecteur qui chiffre une
commande existante** (révision, complément, jugement d'un complément livré,
reliquat) lit `promotion_buyer_kind ?? buyer_kind`. Au bâti, un `grep` de
`buyerKind` dans `orders/` liste les lecteurs, et chacun est rangé : chiffrage
(lit le fait) ou porte d'entrée (garde `buyer_kind`).

**B2 — un second champ, pas une valeur glissée dans `buyerKind`.**
`OrderParties.buyerKind` est `guest | registered` et alimente à la fois le
chiffrage et l'entité ; y mettre `guest` ferait refuser la commande par le
CHECK, et `unknown` n'y est pas exprimable. On ajoute
`promotionBuyerKind: PromotionBuyerKind` (`guest | registered | unknown`) :

- dans `OrderParties` (`orders/application/services/order-parties.ts`), par
  défaut égal à `buyerKind` — chaque poseur actuel n'a qu'à ne rien dire ;
- dans l'entité `Order` (factory, état, `toPersistence`) et son mapper Prisma,
  dans la ligne de révision (`revision/infrastructure/revisable-order.row.ts`)
  et l'origine d'un complément ;
- le chiffrage (`pricing-context.service.ts`, `order-line-pricing.service.ts`,
  `cart-adjustments.service.ts`) lit **seulement** `promotionBuyerKind` ;
  l'entité garde `buyerKind` pour la porte. `unknown` a son précédent :
  `pricing/application/queries/price-projection.query.ts:78`.

### 7.2 Les sérieux, tranchés

- **S3 — le reliquat hérite** du fait de sa commande d'origine, jamais du
  réglage du jour : il prolonge une saisie, il n'en est pas une neuve
  (`orders/backorder/application/queries/quote-particular-backorder.handler.ts`).
- **S4 — la commande offerte suit la même règle**, par cohérence avec son
  reliquat : elle n'est pas facturée, et une promotion n'y change rien qu'on
  voie ; deux règles pour deux saisies de l'équipe seraient pires.
- **S5 — la boutique en ligne ne change pas.** Une fiche invitée qui commande
  elle-même en ligne reste `guest` (`shop-cart-quoting.service.ts:246`) ; le
  réglage ne joue que pour la saisie de l'équipe. La même personne peut donc
  avoir deux traitements selon qui saisit : c'est voulu, le réglage dit
  justement ce que l'équipe accorde.
- **S6 — la forme du réglage** : un petit agrégat du contexte `promotions`,
  `CounterFichePromotionPolicy`, une ligne. Son geste `change(to, by)` refuse
  un changement vers la même valeur (`BusinessError` qui le dit) et émet le
  fait `promotion.counter_fiche_audience_changed` (avant, après, qui) dans la
  boîte d'envoi, même transaction. Lu par un port étroit
  (`CounterFichePromotionAudience`) que la saisie appelle par le canal du
  contexte. Le droit : la ressource d'écriture des promotions déjà portée par
  `admin-promotions.controller.ts`, vérifiée au bâti ; `promotion-rights.spec.ts`
  étendu. Aucune migration de droit.
- **S7 — la grille de prix** ne connaît que « invités » et « inscrits »
  (`price-grid-context.ts:232`) : elle ne montre pas de vue « fiche du
  comptoir ». Écart assumé : le prix qui fait foi est celui de la saisie, qui
  applique le réglage. Une vue de grille se fera si l'équipe la demande.
- **S8 — l'export des ventes** garde `buyerKind` (la porte). Les remises
  appliquées se lisent déjà par ligne ; on n'ajoute pas de colonne tant que
  personne ne la demande.
- **S9 — le retour arrière n'est sans perte qu'avant la première saisie faite
  sous un réglage autre qu'« inscrits ».** Après, retirer la colonne ferait
  rechiffrer ces commandes en `registered` à leur prochaine révision. Le
  rollback le dit, et refuse tant qu'une ligne porte `guest` ou `unknown`.

### 7.3 Hors champ, et pourquoi

Les autres poseurs de `REGISTERED_BUYER` (`quote-order.handler.ts:75`,
`staff-order-preparation.ts:80`, `place-order.handler.ts:188`,
`unattended-order-placement.ts:177`, `document-specimens/specimen-data.ts:141`)
chiffrent pour une **société** ou un acheteur connecté : une fiche du comptoir
n'en a pas. **À vérifier au bâti** : qu'un panier récurrent ne vise jamais une
fiche particulier sans compte, et qu'un devis manuel transformé pour un
particulier passe par la saisie du comptoir — sinon ils entrent dans B1.
