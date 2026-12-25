# Les promotions

> ✅ **Doc d'état — état au 2026-10-31.** Le plan du chantier
> (lots L0 à L12, M1 à M7) et les deux plans du 2026-10-31 (un seul endroit,
> acheminements à cocher) sont bâtis, absorbés ici, puis supprimés ; leurs
> décisions encore utiles sont résumées au § 2.16.
>
> **En production** (`main` = `e35b566c9`) : L0 à M7, déclencheur compris, et
> les correctifs de justesse du § 2.13. **Sur `dev` seulement** : un seul
> endroit (§ 2.15), la page unique d'une promotion (§ 2.9) et les
> acheminements à cocher (§ 2.14). La reprise des commandes existantes
> (§ 2.12) **reste à jouer** ; tant qu'elle n'a pas rendu zéro écart, aucune
> promotion de panier cumulable ne se pose en production.
>
> **Études en cours, non bâties** :
> [`plan-remises-acquises.md`](plan-remises-acquises.md) (la
> remise acquise face à la révision) et
> [`plan-remise-par-ligne.md`](plan-remise-par-ligne.md) (remise par ligne,
> prix barré).

---

## Partie 1 — en deux minutes

### Une promotion, en une phrase

Une promotion est **une réduction, pour un public, sur un mode
d'acheminement, sur une partie du catalogue, pendant une période**.

### Les quatre axes

```mermaid
flowchart LR
    P["Promotion<br/>−20 %, du 1er au 30"]
    P --> A["Public<br/>tout le monde · particuliers<br/>invités · inscrits · pros<br/>une société ± ses sites"]
    P --> B["Acheminement<br/>dans le prix affiché<br/>ou au panier : retrait et/ou livraison<br/>tous ou certains points, toutes ou certaines zones"]
    P --> C["Portée<br/>tout SAUF ... ou SEULEMENT ...<br/>familles · produits · déclinaisons"]
    P --> D["Conditions<br/>quantité minimale<br/>d'autres s'ajouteront"]
```

Une promotion a aussi :

- un **nom interne** (pour l'équipe) et un **libellé client**, en français,
  anglais et italien, qui peut différer pour les particuliers et pour les pros ;
- un **état** : active, en pause, archivée ;
- un **plancher** facultatif, sous lequel elle ne fait pas descendre le prix.

### D'une commande à son prix

Une promotion agit à **un seul** des deux endroits, selon son acheminement :

- **« dans le prix affiché »** → sur le **prix de chaque article**, quel que
  soit l'acheminement ;
- **« en remise au panier »** → sur le **total du panier**, une fois
  l'acheminement connu : retrait (tous les points ou certains) et/ou
  livraison (toutes les zones ou certaines), cochés ensemble dans UNE
  promotion (§ 2.14).

```mermaid
flowchart TD
    A["Prix de base de l'article"] --> B["Règles de prix<br/>société, volume, mercuriale"]
    B --> C{"Promotion<br/>« dans le prix affiché »<br/>qui vise ce client ?"}
    C -->|oui| D["Prix de l'article réduit"]
    C -->|non| E["Prix de l'article"]
    D --> F["Total du panier"]
    E --> F
    F --> G{"Promotion au panier<br/>qui admet cet acheminement<br/>et vise ce client ?"}
    G -->|oui| H["Remise sur le panier"]
    G -->|non| I["Total à payer"]
    H --> I
```

Par défaut, une promotion **ne se cumule pas** : si plusieurs visent le même
article, une seule s'applique — la plus précise sur le public (une société bat
« les pros », qui bat « tout le monde »), puis sur l'acheminement (un point ou une zone nommés battent « tous les
points » ou « toutes les zones »), puis la plus avantageuse.

Une promotion **cochée « Cumulable »** s'enchaîne avec les autres cumulables :
20 % puis 15 % du reste font −32 %, jamais −35 %. La meilleure des deux
formules (la non cumulable seule, ou la chaîne des cumulables) l'emporte pour
le client. Une promotion **décochée** peut donc en remplacer une générale
cochée sur quelques articles, au prix affiché : −20 % coché sur tout et −30 %
décoché sur les bûches donnent −30 % sur les bûches, pas −44 %. Elle ne sait que
baisser le prix, et se compare à **toutes les cochées réunies**. Deux promotions
décochées qui se disputent un article restent refusées. Au panier, une commande peut ainsi porter **jusqu'à cinq remises**,
chacune avec sa ligne sur le bon, la facture et l'e-mail.

```mermaid
flowchart LR
    A["Panier"] --> B["Meilleure non cumulable<br/>par article"]
    A --> C["Chaîne des cumulables<br/>20 % puis 15 % du reste"]
    B --> D{"Le plus avantageux<br/>pour le client"}
    C --> D
    D --> E["Une ligne par remise<br/>bon, facture, e-mail"]
```

### Trois exemples

| Ce qu'on veut                                                    | Public                       | Acheminement               | Portée                           | Où elle agit      |
| ---------------------------------------------------------------- | ---------------------------- | -------------------------- | -------------------------------- | ----------------- |
| −20 % pour les pros au retrait La Folie Bakery, sauf les gâteaux | Pros                         | Un point : La Folie Bakery | Tout **sauf** la famille Gâteaux | Total du panier   |
| −20 % pour les particuliers inscrits et tous les pros            | Particuliers inscrits + Pros | Dans le prix affiché       | Tout                             | Prix de l'article |
| −5 € sur toute commande livrée                                   | Tout le monde                | Livraison, toutes zones    | Tout                             | Total du panier   |

Le premier cas est celui des anciennes « remises du point de retrait » : elles
sont **devenues des promotions** à la bascule. Le troisième se pose aujourd'hui
dans le modèle, et la boutique l'affiche depuis L10.

Une promotion peut aussi **offrir la livraison** à un public ciblé, par
exemple « livraison offerte à la société Dupont et ses sites, dès 50 € HT ».
Elle ne touche ni les prix ni le total des articles : seulement le frais de
livraison. Voir le § 2.19.

### Où on les règle

- **Tarification › Promotions**, et là seulement : toutes les promotions,
  « retrait à un point » compris (droit « tarifs B2B »). Un seul endroit
  depuis le 2026-10-31 (décision de Hugo, § 2.15) :
  la fiche d'un site ne parle plus de remises, elle décrit le lieu. L'écran
  Promotions se filtre par point, et un passage « en remise au panier » →
  « dans le prix affiché » y est une révision comme une autre (elle change de
  mécanique : du panier aux lignes, et l'annonce du point disparaît).
- L'ancienne grille s'appelle désormais **Règles de prix** ; elle ne pose plus
  de promotion (L12).

### Ce que voit le client

- **Au rayon** (vignette et fiche produit) : le prix tient compte des
  promotions « dans le prix affiché » qui le visent ; une remise au panier est
  **mentionnée** sans changer le prix affiché, par le **texte sur les
  vignettes** réglé sur la promotion (« −20 % client Folie Coffee », fr/en/it,
  60 caractères au plus, repli sur le français), sinon par **la valeur seule**
  (« −20 % », « −5,00 € ») — jamais par l'acheminement
  (décidé par Hugo le 2026-11-01, § 2.20). Elle se dit
  quand la promotion vise ce lecteur et cet article, qu'un de ses
  acheminements lui est ouvert et que sa mercuriale l'admet ; hors de ses
  heures, ses heures suivent le texte. La remise se chiffre au panier, une
  fois l'acheminement choisi.
- **Le nom d'une baisse** (règle de Hugo, 2026-11-02) : ce qui est réglé
  sur la promotion, jamais un libellé fabriqué par le code. Au rayon,
  `ShopItemView.promotionNames` porte le libellé des promotions « dans le
  prix affiché » qui ont baissé le prix barré, lu dans la trace du
  tarificateur (étage `promotion`,
  `apps/lfd-api/src/lafoliecoffee/catalog/application/shop-catalogue-promotion-names.ts`),
  dans la langue du rayon et l'audience du lecteur (libellé Particuliers
  ou Pros, repli sur le commun). Une baisse venue d'une mercuriale, d'un
  palier ou d'un engagement n'a **aucun nom** : la clé est absente, et
  l'écran n'écrit que le prix. Même règle sur la trace d'une commande
  servie au client (`toCustomerOrder`) et sur le bon de commande
  (`priceLabels`) : seules les étapes de promotion y sont nommées.
  L'annonce d'un point porte, à côté de son libellé, le texte sur les
  vignettes (`AudiencePickupDiscount.tileText`) quand il est réglé.
- **Invité** : s'il existe une promotion réservée aux inscrits, il lit
  « Vous avez un compte ? Connectez-vous pour profiter de −X % ».
- **Panier, confirmation, e-mail, bons, facture** : une ligne par remise.
- **Remise d'un point de retrait** : le serveur calcule une annonce par
  acheteur type — société active (`b2b`), société **en attente**
  (`b2bPending`), particulier (`b2c`) — mais la boutique n'en reçoit
  **qu'une**, celle de qui regarde (Hugo, 2026-10-31 : « chaque audience n'a
  le droit qu'à son information » ; § 2.21).
  `GET /pickup-addresses` (public) sert celle des particuliers, ou celle des
  pros actifs avec `?audience=pro` (la vitrine pro, publique par choix) ;
  `GET /pickup-addresses/mine` sert celle de l'audience **établie** de
  l'espace (pro actif, pro en attente, particulier inscrit,
  `pickupAnnouncementOf`). La remise des pros en cours d'inscription ne
  sort que là. La vue servie (`AudiencePickupAddressView.discount`) n'a
  aucun champ par clientèle ; les trois restent sur `/admin/pickup-addresses`
  pour l'équipe. Une société en attente est `b2c` pour tout le reste (CGV,
  contact, livraison) mais la caisse la sert en pro : elle lit « Prix pro »
  sur un point sans remise (`ClientAudience.servedAsPro`).
- **Prix au kilo** : le rayon ne sert que celui de son audience — le pro au
  rayon pro, le public au rayon public (2026-10-31, même règle).

---

## Partie 2 — pour aller plus loin

Le contexte est `apps/lfd-api/src/lafoliecoffee/promotions/` (domain, application,
infrastructure, http). Les citations `fichier:ligne` des §§ 2.1 à 2.10 ont
été ouvertes le 2026-10-30 ; celles des ajouts du 2026-10-31 (L10, L12, cumul,
multi-remise) l'ont été le 2026-10-31.

### 2.1 Le modèle

| Axe                   | Code                                           | Valeurs                                                                                                                                                                                                                                         |
| --------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Effet                 | `domain/promotion-effect.ts:20-24`             | `percent_off`, `unit_amount_off`, `fixed_unit_price`, `basket_amount_off`, `free_delivery` ; effets admis par point (`EFFECTS_AT`) : ligne, les trois premiers ; panier, `percent_off` et `basket_amount_off` ; livraison, `free_delivery` seul |
| Public                | `domain/promotion-audience.ts:15-25`           | `everyone`, `individuals`, `individuals_guest`, `individuals_registered`, `pros`, `pros_active`, `pros_pending`, `company`, `company_and_sites`, `everyone_but_active_pros`                                                                     |
| Public multiple (L8b) | `domain/promotion-audience-set.ts`             | un **ensemble normalisé** de cibles de l'arbre ; refus : vide, société en double, libellé d'audience sans audience (`errors/promotion-audience-errors.ts`)                                                                                      |
| Acheminement          | `domain/promotion-fulfillment.ts:25-37`        | `displayed_price`, ou `basket` avec `pickup` (`none` · `all` · `{points}`) et `delivery` (`none` · `all` · `{zones}`) — § 2.14 ; ou `delivery_fee` avec `delivery` seul (`all` · `{zones}`) — § 2.19                                            |
| Point d'application   | `domain/promotion-fulfillment.ts:46-48`        | `displayed_price` → `line`, `basket` → `basket`, `delivery_fee` → `delivery_fee` (`applicationPointOf`)                                                                                                                                         |
| Portée                | `domain/promotion-scope.ts:19-26`              | mode `all_except` / `only`, cibles `category` / `product` / `variant`                                                                                                                                                                           |
| Conditions            | `domain/promotion-condition.ts:15`             | `min_quantity`, et `min_basket` réservée au point `delivery_fee` (§ 2.19) ; union extensible                                                                                                                                                    |
| Libellés              | `prisma/schema/public/promotions.prisma:15-27` | `label_*` (commun) + `label_individuals_*` + `label_pros_*`, FR/EN/IT                                                                                                                                                                           |

Tables : `promotions`, `promotion_scope_rules`, `promotion_audience_targets`,
`promotion_settings` (`promotions.prisma`). La case « Cumulable » est la
colonne `promotions.cumulative` (`promotions.prisma:41`, défaut `false` ;
migration `20261031160000_les_promotions_cumulables`, et
`20261031190000_le_cumul_au_panier` qui retire le CHECK qui la bornait au
point ligne).

**Nom interne et description** (2026-10-31) : le nom interne est obligatoire ;
la **description** (`promotions.description`, nullable, migration
`20261031220000_la_description_des_promotions`) est un texte libre pour
l'équipe — le client ne la voit jamais. `apps/lfd-api/src/lafoliecoffee/promotions/domain/promotion-description.ts` la
met en forme (espaces de bord retirés, vide → `null`) et la borne à 1 000
caractères (`PromotionDescriptionTooLongError`, 400) ; un CHECK en base tient
la même forme. La changer **est** une révision (`sameTerms`), journalisée :
la phrase figée ne la cite jamais, et dit « description modifiée » quand elle
est le seul changement (`revisionActOf`, `domain/promotion-act.ts`). Le
contrat la rend facultative (`description?: string | null`) : un corps
d'avant qui ne l'envoie pas pose `null`.

L'agrégat `domain/promotion.ts` : `pose` (`:76`), `revise` (`:133`), `pause`
(`:146`), `resume` (`:160`), `archive` avec motif obligatoire (`:176`). Une
promotion archivée est scellée (`ArchivedPromotionIsSealedError`). Une
promotion en pause garde sa place au refus de chevauchement.

### 2.2 Les deux points d'application

```mermaid
flowchart LR
    subgraph Ligne
      L1["promotionRulesFor"] --> L2["une règle de l'étage promotion"] --> L3["resolvePrice<br/>plancher, arrondi"]
    end
    subgraph Panier
      P1["BasketPromotions"] --> P2["basketPromotionPlanOf<br/>deux plans comparés"] --> P3["order_discounts<br/>une ligne par remise"]
    end
    L3 --> P1
```

**Pourquoi « dans le prix affiché » ne se limite pas à un acheminement**
(Hugo l'a demandé le 2026-10-31). Le prix d'un article au catalogue est
calculé **avant** que le client choisisse son acheminement, et il est le même
pour tous ceux qui le regardent. Une remise limitée au retrait à un point,
mise dans ce prix, afficherait à un client qui choisira la livraison un prix
qu'il ne paiera pas. D'où les deux formes :

| Forme                | Où la remise agit                  | Ce que voit le client au catalogue             | Limitable à un acheminement  |
| -------------------- | ---------------------------------- | ---------------------------------------------- | ---------------------------- |
| Dans le prix affiché | le prix de chaque ligne (`line`)   | le prix déjà remisé                            | non : elle vaut partout      |
| En remise au panier  | le panier, une fois le mode choisi | une **annonce** (texte réglé, sinon « −20 % ») | oui : retrait, points, zones |

Piste notée, non bâtie : quand le client a déjà choisi son mode et son
point dans le contexte de commande de la boutique, le catalogue pourrait
afficher le prix remisé pour CE mode, et garder l'annonce tant qu'il ne l'a
pas choisi. Elle touche le calcul du prix affiché (argent) : plan et
`vitruve` avant tout bâti.

- **Ligne** : `pricing/domain/promotion-as-rule.ts` présente la promotion
  comme une règle de l'étage `promotion` ; `resolve-price.ts:262` l'ajoute aux
  règles. Même place, même scellement par la mercuriale, même plancher que les
  anciennes règles de promotion. Les cumulables passent par
  `resolveCumulativeStage` (`pricing/domain/cumulative-promotions.ts:40`).
- **Panier** : `orders/application/services/basket-promotions.service.ts`
  (`BasketPromotions`, `:41`), `basket-promotion-choice.ts`
  (`chooseBasketPromotion`, `:107`) et `basket-promotion-plan.ts`
  (`basketPromotionPlanOf`, `:71`) — § 2.11.
- **Spécificité et départage** : `domain/promotion-targeting.ts:184-205`
  (`PUBLIC_RANK` : société 4, société et sites 3, sous-publics 2, publics 1,
  tout le monde 0) ; le rang d'acheminement se calcule **pour le fait jugé**
  (`fulfillmentRankOf`, `:200` : point ou zone nommés 2, « tous » 1, prix
  affiché 0 — § 2.14). Au panier,
  le rang est `[public, acheminement, remise]` puis l'id
  (`basket-promotion-choice.ts:75`).

#### Pourcentages et articles au poids (décision de Hugo, 2026-10-31, sur `dev`)

Au point **ligne**, une promotion en **pourcentage** (`percent_off`) **sans
quantité minimum** s'étend aux articles vendus au poids par sa règle de
famille et par le mode « tout sauf » — toutes les promotions, déjà posées
comprises. Les montants (`unit_amount_off`), les prix posés
(`fixed_unit_price`) et toute promotion à quantité minimum restent réservés,
pour le poids, aux articles nommés (produit, déclinaison) : leurs montants
et leurs seuils se lisent à la pièce. Les règles de prix ordinaires ne
changent pas (`coversManyArticles`, `scopeKeysOf` intacts). Au panier, rien
ne change : l'unité de vente n'y a jamais joué.

Deux barrières, et chacune a sa clé :

- **la portée** — `promotionScopeMatch`
  (`packages/contracts/backoffice/src/promotion-scope.ts`) : le point `line` porte,
  OBLIGATOIRE, `extendsToWeight`, calculé par promotion
  (`promotionExtendsToWeight(effectKind, hasMinQuantity)`). Le typecheck
  force chaque appelant : le prix (`promotion-as-rule.ts`), le refus de
  chevauchement (`apps/lfd-api/src/lafoliecoffee/promotions/domain/promotion-shared-article.ts`), l'offre de connexion
  (`promotion-offers.ts`, `touches`) et le compteur du back-office
  (`targeted-promotions/scope-count.ts`, `pointOf` — une unité inconnue ne
  s'étend jamais) ;
- **le moteur** — `matchesScope` refuse au poids une portée `global` ou
  `category`. Un article au poids couvert par extension reçoit donc une
  portée `variant` (son SKU), et le rang de la décision (mode 0, famille 1 et
  sa proximité) voyage dans `promotion.coverage`, que `specificityOf` lit à
  la place de la portée : une promotion qui nomme l'article, ou une
  sous-famille, l'emporte comme à la pièce. Conséquence visible : la trace
  d'une telle étape nomme la déclinaison plutôt que la famille ou « tout ».

L'arrondi reste unique : le pourcentage s'applique au prix au kilo
(millicentimes), puis `lineTotalCents` multiplie par le poids réel et
arrondit une fois (−10 % sur 23,90 €/kg, 1 250 g → 26,89 €).

**Recouvrement.** L'extension peut faire naître un chevauchement entre deux
promotions de ligne déjà posées, sur un article au poids.
`weightExtensionConflicts` (`apps/lfd-api/src/lafoliecoffee/promotions/domain/promotion-weight-conflicts.ts`) en dresse
la liste ; sur le semis de démo, elle est vide (il ne pose que des remises de
point, au panier — `apps/lfd-api/src/dev/seeding/__tests__/station-promotions.seed.spec.ts`).
Un tel conflit ne casse aucun prix (`winnerOf` départage deux promotions par
l'avantage du client, puis l'id) ; il refuse la prochaine révision de l'une
des deux. **En production, non exécuté** : la requête de lecture suivante
dresse les paires candidates, à confronter ensuite au public et à la portée
(ou à `weightExtensionConflicts` sur le catalogue vendable) :

```sql
-- Lecture seule : paires de promotions de ligne vivantes dont au moins une
-- s'étend au poids, aux fenêtres qui se recouvrent, aucune des deux cumulable.
SELECT a.id, a.internal_name, b.id, b.internal_name
FROM public.promotions a
JOIN public.promotions b ON a.id < b.id
WHERE a.application_point = 'line' AND b.application_point = 'line'
  AND a.archived_at IS NULL AND b.archived_at IS NULL
  AND NOT (a.cumulative OR b.cumulative)
  AND a.valid_from < COALESCE(b.valid_to, 'infinity')
  AND b.valid_from < COALESCE(a.valid_to, 'infinity')
  AND (
    (a.effect_kind = 'percent_off' AND NOT a.conditions @> '[{"kind":"min_quantity"}]')
    OR (b.effect_kind = 'percent_off' AND NOT b.conditions @> '[{"kind":"min_quantity"}]')
  );
```

### 2.3 La source, la bascule, et l'ancien calcul retiré (L12)

`domain/promotions-source.ts:15` : la ligne `promotions_source`
(`promotion_settings`) n'a plus qu'**une** valeur admise, `promotions`. Ce
n'est plus un interrupteur mais un garde-fou : la migration
`20261031150000_le_resserrement_des_promotions` refuse une base qui n'a pas
basculé et resserre le CHECK. L'ancien chemin (`legacy`) et l'ombre
(`shadow`) sont **retirés du code** ; la promotion est la source unique du
prix promotionnel.

```mermaid
flowchart LR
    A["legacy<br/>règles d'étage promotion<br/>+ remise du site"] --> B["shadow<br/>(retiré en L12)"]
    B --> C["promotions<br/>seule valeur admise"]
```

- La bascule reste la migration `20261031130000_la_bascule_des_promotions` :
  `bascule_des_promotions()` rejoue la reprise, contrôle chaque source champ
  par champ, s'arrête en nommant tout écart, puis passe la source à
  `promotions`, dans une transaction. Ses retours arrière (et celui de la
  reprise) sont marqués **périmés** depuis L12 : il n'y a plus d'ancien code
  vers lequel revenir.
- Les anciens éditeurs refusent sans condition
  (`LegacyPromotionEditorClosedError`) ; les règles d'étage promotion encore
  vivantes ont été archivées avec leur acte.

### 2.4 La reprise

Migration `20261031120000_la_reprise_des_promotions` : les **remises de
retrait** des sites et les **règles d'étage promotion** deviennent des
promotions, par une fonction rejouable. Pré-contrôle en lecture seule :
`dev-toolbox/audits/promotions-reprise-precheck.mjs`. L'égalité des prix avant
et après a été prouvée par l'e2e d'égalité de L6 (`promotions-equality`, retirée en L12 avec
l'ancien chemin qu'elle comparait, 2026-10-30).

### 2.5 Les refus à la pose

| Refus                                                                                     | Erreur (`domain/errors/promotion-errors.ts`)                                                                                                     |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Deux promotions du même point qui se recouvrent (public, acheminement, portée, période)   | `OverlappingPromotionError` (`domain/promotion-overlap.ts:54`)                                                                                   |
| Deux promotions panier possibles pour une même commande, sauf si les deux sont cumulables | `BasketPromotionsWouldCombineError` (`assertSingleBasketPromotion`, `promotion-overlap.ts:110`)                                                  |
| Une sixième cumulable de panier qui pourrait s'appliquer avec cinq autres                 | `TooManyCumulativeBasketPromotionsError` (`promotion-errors.ts:325`) ; plafond `MAX_BASKET_DISCOUNTS_PER_ORDER = 5` (`promotion-overlap.ts:138`) |
| Un produit entier ciblé au point ligne                                                    | `PromotionProductTargetAtLineError` (`domain/promotion-terms.ts:108`)                                                                            |
| Effet non admis à ce point                                                                | `PromotionEffectPointMismatchError`                                                                                                              |
| Portée vide, fenêtre inversée, texte vide, effet hors bornes                              | `PromotionScopeIncludesNothingError`, `PromotionReversedWindowError`, `PromotionBlankTextError`, `PromotionInvalidEffectError`                   |

Le refus de chevauchement ne s'applique pas entre deux promotions
**cumulables**, ni au point ligne ni au panier. **Au point ligne**, il ne
s'applique pas non plus entre une cumulable et une non cumulable
(`cumulationSettles`, `domain/promotion-overlap.ts`) : le moteur garde le prix le
plus bas entre la non cumulable et la chaîne (§ 2.11). Il reste entre deux non
cumulables — la plus précise gagnerait, même moins avantageuse — et, au panier,
entre une cumulable et une non cumulable. Le plafond de cinq est jugé
**à la pose**, deux à deux avec la candidate (publics, acheminements,
fenêtres) ; à la caisse, au-delà de cinq, les cinq premières dans l'ordre sont
gardées et les autres écartées et journalisées par `BasketPromotions` — le
devis et la passation ne lèvent jamais.

**Une révision identique n'écrit rien** (`95679aeed`) : reposer une promotion
sans changement ne trace plus d'acte « remplacée », et le bouton Enregistrer
reste inactif sur une fiche intacte (`domain/promotion-terms-equality.ts`).

### 2.6 La révision d'une commande (L9)

La commande garde la promotion panier appliquée
(`orders.discount_promotion_id`, `orders.prisma:262`). En révision, changer
d'acheminement ou de point d'une façon qui **ajoute, retire ou remplace**
cette promotion est refusé (409, `FulfillmentChangeAltersPromotionError`,
`orders/domain/services/fulfillment-promotion.ts:24`) : « Gardez le même
acheminement, ou annulez la commande et repassez-la ». Une commande d'avant
(id inconnu) est jugée sur sa remise figée. Avant L9, la remise était
recalculée au changement de point.

Depuis M3, L9 compare une **liste ordonnée** de remises : l'« avant » est lu
dans `order_discounts` si la commande y a des lignes actives, sinon dans les
colonnes (`fulfillment-promotion.ts`) ; le refus nomme le libellé figé de la
remise en cause. Un changement de quantité recompose les montants : dans une
seule transaction, les remises actives sont **archivées** (`archived_at`,
jamais supprimées) et le nouvel ensemble est inséré. Une cumulable visant un
point nommé passe avant une cumulable « au retrait » : changer de point peut
donc changer la remise de rang 1, et la révision est alors refusée (assumé
au lot M7, 2026-10-30). Depuis les acheminements à cocher, l'**adresse
livrée** compte parmi les changements jugés : la zone entre dans le fait,
une autre adresse peut retirer la promotion (§ 2.14).

### 2.7 Invité ou inscrit

`orders.buyer_kind` (`orders.prisma:130`, défaut `registered`) dit si la
commande vient d'un invité ou d'un inscrit ; reprise des commandes
existantes par la migration `20261031100000_la_porte_de_passation`. Côté
calcul : `PromotionBuyerKind` (`domain/promotion-targeting.ts:20`). Depuis
L10, cette porte d'entrée va jusqu'au **prix de chaque article** : les
publics invités / inscrits / pros en cours s'appliquent au point ligne, et
« une société et ses sites » lit le principal.

**Correctif d'horloge** (`db3efaa81`) : hors d'une requête HTTP (tâche de
fond, semis, handler appelé directement), le calcul du prix lisait
l'horloge deux fois ; la seconde lecture tombait une milliseconde plus tard,
passait en relecture datée et rendait **le prix pro à un invité**.
« Maintenant » est désormais lu une seule fois par la porte du prix, et une
relecture datée pour un lecteur public est refusée
(`DatedPublicPriceUnsupportedError`,
`orders/domain/errors/dated-public-price.error.ts:14`).

### 2.8 Libellés figés

Le libellé de la promotion panier, dans l'audience de l'acheteur, est **figé
à la passation** dans `orders.discount_label` (`orders.prisma:263-268`) : un
document relu plus tard ne dépend pas d'une promotion modifiée depuis.
L'audience du libellé : `labelAudienceOf` (`promotion-targeting.ts:142`).
Avec plusieurs remises, chaque libellé est figé dans sa ligne
`order_discounts.label`, et `orders.discount_label` vaut le libellé générique
« Remises / Discounts / Sconti » (§ 2.11).

Depuis le 2026-11-01 (décision de Hugo), une remise **seule** se nomme aussi
par sa promotion : le devis de la boutique sert `ShopQuoteView.discountLabel`,
et le panier, la confirmation et le ticket de « Mes commandes » écrivent
« Folie Coffee −20 % » au lieu de « Remise retrait {point} » ; sans libellé
(commande d'avant L8b), la phrase du point reste.

### 2.9 Écrans et droits

| Écran                                                       | Front                                                       | API                                   | Droit                                                               |
| ----------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------- |
| Promotions (liste, page d'une promotion, arbre des publics) | `apps/lfd-backoffice-frontend/src/app/targeted-promotions/` | `http/admin-promotions.controller.ts` | `b2b_pricing` (`:61`) ; lecture aussi sous `lfc_site_settings:read` |
| Règles de prix (ancienne grille)                            | —                                                           | `lafoliecoffee/pricing/http/`         | `b2b_pricing`                                                       |

Il n'y a plus de **surface** (d'où une promotion est réglée) depuis le
2026-10-31 : la route `admin/sites/:pickupId/promotions` (sous
`lfc_site_settings`), le fichier de la surface (retiré), `PromotionWrongSurfaceError` et
les cartes de remise de la fiche d'un site sont retirés (§ 2.15). Qui tenait
`lfc_site_settings:write` sans `b2b_pricing:write` ne règle plus la remise de
son point : le droit des prix s'accorde à l'écran (`/admin/staff-roles`).
Depuis le 2026-10-31 (décision de Hugo : « un seul layout avec les champs »),
une promotion n'a plus qu'**une page**, `promotions-ciblees/:id`
(`targeted-promotions/promotion-page/`) : ses champs directement éditables,
puis « Où en est-elle ? » (état, pause, reprise, archivage). À gauche,
**la promotion en bref** suit la saisie : la remise en grand, puis pour qui, sur
quoi, où, quand et à quelle condition
(`apps/lfd-backoffice-frontend/src/app/targeted-promotions/promotion-brief.ts`).
La carte de la liste montre la même, avec « S'ajoute aux autres » quand la case
est cochée ; au-delà de trois, articles et sociétés se comptent, et une société
ne se montre jamais par son identifiant. Les traductions d'un texte client se
replient sous lui. Lue sous
`b2b_pricing:read` ou `lfc_site_settings:read` ; sans `b2b_pricing:write`,
avant la bascule de la source ou une fois archivée, les mêmes champs sont
désactivés et rien ne s'enregistre. `nouvelle` (même composant) est gardée par
`b2b_pricing:write` seul ; l'ancienne adresse `:id/modifier` redirige vers
`:id`.

**Les décimales d'un pourcentage s'annoncent** (2026-11-01,
[`plan-remise-par-ligne.md`](plan-remise-par-ligne.md), § 18.7) : sur une
promotion en pourcentage dans le prix affiché, la page avertit
« Sur N articles visés, le prix net aura plus de 2 décimales (ex. 0,93 € →
0,8184 €) », avec trois exemples au plus, et rappelle qu'un montant fixe n'en
crée jamais (`promotion-decimals-callout/`). Un avertissement, jamais un
refus. La lecture est `POST admin/promotions/decimals`
(`GetPromotionDecimalsQuery`, sous `b2b_pricing:read`) : le prix pro de
chaque article (`PromotionProPricesReader`, implémenté par le catalogue)
passe par `promotionDecimalNets` (`apps/lfd-api/src/lafoliecoffee/pricing/domain/promotion-decimals.ts`),
qui présente la promotion en règle (`promotionAsRule`) et l'applique par
`applyRule` puis l'arrondi unique, comme la porte du prix — sans plancher
ni cumul, ni mercuriale, palier ou grille : le callout le dit. Elle porte
sur les termes EN SAISIE, relus 400 ms après la dernière frappe, sans rien
écrire ; des termes que l'agrégat refuserait encore (saisie incomplète) font
taire l'avertissement plutôt que d'en inventer un.

**Le genre de remise se choisit tôt** (décision de Hugo du 2026-10-31,
comme les grandes plateformes : le type, puis un formulaire qui ne montre que
ce qui a du sens), juste après ce qui fait comprendre la promotion. Les
cartes, dans l'ordre (réordonnées par Hugo le 2026-10-31 : la période
remonte après la valeur) :

1. **« Nom interne et description »** — le nom interne (déplacé de la carte
   de la valeur) et la description en `fold-textarea`, facultative ; aide
   « Pour l'équipe seulement : le client ne la voit jamais ». Désactivée en
   lecture seule ; « Dupliquer pour un autre public » reprend la
   description. La liste des promotions la montre sous le nom, sur une ligne
   tronquée (entière au survol).
2. **« Quel genre de remise ? »** — un `fold-view-toggle` à deux choix
   illustrés : **Baisser le prix des articles** (`displayed_price` : le prix
   baisse au catalogue, pour tous les acheminements) ou **Remise sur le
   panier** (`basket` : limitable au retrait, à certains points, à la
   livraison, à certaines zones). Le sous-titre dit la conséquence pour le
   client. En lecture seule, les deux choix sont désactivés.
3. **« Que reçoit le client (valeur de la réduction) ? »** — les effets que le
   genre admet, ceux d'`EFFECTS_AT` côté serveur
   (`apps/lfd-api/src/lafoliecoffee/promotions/domain/promotion-effect.ts`) : pourcentage,
   montant à l'unité ou prix posé pour baisser le prix ; pourcentage ou montant
   sur le panier pour la remise sur le panier. Puis les libellés.
4. **« Quand, et à quelles conditions ? »** — période, quantité minimum,
   jours et heures (remise sur le panier seulement, § 2.18), cumul. La case « Aussi pour les clients à tarif négocié » a disparu le
   2026-10-31 : c'est la **mercuriale** de chaque client qui décide
   ([`plan-la-mercuriale-decide.md`](plan-la-mercuriale-decide.md), § 7). À sa
   place, sur une promotion existante et sous `b2b_pricing:read`, une ligne en
   lecture seule « Clients à tarif négocié : N mercuriales l'acceptent »
   (`GET admin/pricing/mercuriales/accepting-promotion/:id`), chaque
   mercuriale liée à l'onglet Tarifs de sa société, et l'aide « Le réglage se
   fait sur la mercuriale de chaque client. » Une panne de cette lecture se
   dit en alerte, la page reste.
5. **« Pour qui (définir l'audience) ? »** — l'arbre des publics.
6. **« Sur quel mode d’acheminement et de consommation ? »** — **seulement**
   en remise sur le panier (détail ci-dessous).
7. **« Sur quels articles ? »** — familles et déclinaisons pour baisser le
   prix, familles et produits pour le panier (`targetsFor`). Rangée **par
   famille** depuis le 2026-10-31 (demande de Hugo ; mise en page reprise de
   l'ancienne carte de remise de retrait des sites) :
   - en tête, l'**étendue** (« Tout le catalogue, sauf… » / « Seulement… »)
     et, en sous-titre, « N déclinaisons (ou produits) concernées sur M »,
     compté sur le catalogue publié chargé avec la règle du moteur
     (`promotionScopeMatch` : déclinaison > produit > famille > mode) ;
   - **une ligne par famille réglée** dans le sens du mode (exclue ou
     incluse), avec son état, son compte, un « Retirer », et un choix
     multiple **« Sauf »** des déclinaisons ou produits de cette famille à
     réintégrer (en « tout sauf ») ou à retirer (en « seulement ») — chacun
     devient une règle d'`eligible` inverse. « Ajouter une famille » propose
     les familles non encore réglées. Changer d'étendue retourne la famille
     **et** ses « Sauf » ;
   - **« Articles à part »** : les règles produit/déclinaison qu'aucune ligne
     ne range (inclus / exclus), hors catalogue compris ;
   - en **« Seulement… »**, la carte commence par **« Choisir des articles »**
     (recherche par nom ou référence), puis « Ou des familles entières » ; les
     exclus à part ne s'y montrent que s'il y en a ;
   - une famille à **contre-sens** du mode (parente exclue, sous-famille
     incluse…) s'affiche en alerte avec « Retirer », jamais réécrite.

   Toute règle que l'écran ne range pas repart telle quelle à l'enregistrement
   (`apps/lfd-backoffice-frontend/src/app/targeted-promotions/scope-lines.ts`,
   aller-retour testé). **Limites** : la vue du catalogue publié ne sert que la
   famille DIRECTE d'une fiche (pas le chemin des parentes) ni l'unité de
   vente ; le compte ignore donc une règle posée sur une famille parente, et
   compte un article au poids que le moteur n'étend pas par famille ou mode au
   prix affiché. ⚠️ Ces limites datent d'avant le 2026-10-31 : depuis, le
   compteur rejoue la règle partagée avec le chemin et l'unité (voir « Limites
   connues »), extension des pourcentages au poids comprise.

8. **« Où en est-elle ? »** — une promotion existante seulement.

Changer de genre dans une saisie met de côté ce que le genre quitté a en
propre — son effet, ses cibles (déclinaisons ou produits) —
et le rend au retour (`switchType`, `promotion-draft.ts`) : un aller-retour ne
perd rien, et le corps envoyé ne porte que le genre choisi. Un effet que le
nouveau genre lit suit la première bascule ; un autre repart vide plutôt que
relu dans une autre unité. Le retrait et la livraison restent dans le
brouillon, ignorés hors panier.

**L'acheminement se coche** (2026-10-31, modèle au § 2.14). En remise sur le
panier, la carte « Sur quel mode d’acheminement et de consommation ? » porte
deux cases, **Retrait** et **Livraison** ; sous chaque case
cochée, « Tous les points » / « Certains points » (ou « Toutes les zones » /
« Certaines zones ») et, pour « certains », un `fold-multiselect` des sites
actifs ou des zones (`GET /delivery-zones`). Un point archivé que la
promotion garde reste dans la liste, suffixé « (archivé) » — son nom vient de
la palette des sites ; sans la liste des points actifs, rien n'est dit
archivé. Rien de coché, ou une sélection vide, est une saisie incomplète (le
serveur refuse aussi). Le brouillon porte l'ensemble entier
(`promotion-draft.ts`, `DraftReach` par côté — une case décochée garde sa
sélection) ; le résumé le dit (« au retrait à L'adroit et en livraison dans
la zone Centre »), la liste aussi (« Retrait · … + Livraison · … »), et
« Dupliquer pour un autre public » le recopie. Le filtre de la liste par
point est tenu par le serveur (`?pickupId=`).

### 2.10 Journal

Actes `posed`, `paused`, `resumed`, `archived`, `replaced`
(`domain/promotion-act.ts:17`), sujets `promotion.*`. En mode `shadow`, un
écart est journalisé `promotions.shadow_divergence`.

---

### 2.11 Le cumul, et plusieurs remises de panier (§ 16, M1 à M7)

**Au point ligne** (L12, `32e205d4b`) : les non cumulables désignent leur
gagnant comme avant ; les cumulables forment une chaîne triée par rang puis
par id, chacune sur le prix sortant de la précédente, en exact ; le plus bas
des deux l'emporte (à égalité, la non cumulable) ; le plancher arrête la
descente. Une étape de trace par promotion appliquée.

**Au panier** (M7, `31d15f3ee`) : `basketPromotionPlanOf` retient une non
cumulable par article (rangs disjoints) et la chaîne des cumulables, puis
compare deux plans **dans l'unité de la commande** — en TTC pour une commande
`exact_ht` (le particulier), en HT pour `line_ht` (le pro). À égalité, le plan
non cumulable. Chaque étape remise le **reste exact** des lignes qu'elle
couvre, arrondie une fois au centime ; la somme des étapes affichées est la
remise totale. Une seule remise donne le prix d'hier au centime.

**Une promotion qui ne retire rien ne concourt pas** (`0c43647b9`) : une
promotion plus spécifique mais sans article commun avec le panier (ou dont le
seuil n'est pas atteint) gagnait sur son rang et figeait une remise de 0 c à
la place d'une vraie (`basket-promotion-choice.ts:102-116`).

```mermaid
sequenceDiagram
    participant Q as Devis ou passation
    participant B as BasketPromotions
    participant P as basketPromotionPlanOf
    participant O as Commande
    participant D as order_discounts
    Q->>B: candidates du panier
    B->>P: non cumulables et cumulables, cinq au plus
    P-->>B: plan retenu, une étape par remise
    B->>O: remises ordonnées
    O->>D: une ligne par remise, parts par taux
```

**La persistance** — migration `20261031170000_les_remises_de_panier` :

| Table                     | Ce qu'elle porte                                                                                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `order_discounts`         | une ligne par remise : `rank` (ordre d'application figé), promotion, ajustement, libellé figé, montant, parts par taux, `origin` (`computed` / `frozen`), `archived_at` |
| `order_line_discounts`    | quelles lignes chaque remise couvre                                                                                                                                     |
| `delivery_note_discounts` | les parts de chaque remise **sur un bon parti**                                                                                                                         |

Les colonnes d'avant restent écrites : `discount_cents` est le total ; avec
plusieurs remises, `discount_promotion_id`, `discount_adjustment` valent
`NULL` et `discount_label` le libellé générique. Le repli unique
`frozenBasketDiscountsOf` (`orders/domain/services/frozen-basket-discounts.ts:60`)
lit la table si la commande y a des remises actives, sinon les colonnes comme
une remise de rang 1.

**Le déclencheur** — migration `20261031180000_le_controle_des_remises` : un
déclencheur de contrainte différé refuse au commit une commande dont la somme
des remises actives ≠ `discount_cents`, ou dont les parts par taux ne somment
pas le montant. Il ne se déploie qu'au **temps 5 du runbook** (§ 2.12).

**Les lecteurs** :

- **Bons** (M4) : bon complet, partiel, reliquat (un % se recompose sur chaque
  envoi, un montant fixe compte entier sur le premier bon), manquants ; le
  papier porte une ligne par remise s'il en a plusieurs. La couverture se lit
  par SKU ; `SplitSkuCoverageError` refuse un SKU couvert à moitié.
- **Facture et Factur-X** (M5) : une remise de document (BG-20) **par
  promotion et par taux**, motif = libellé figé en français, repli « Remise »,
  sans BT-93/94. Tant qu'aucune commande de la facture n'a plusieurs remises,
  la facture garde la clé unique et le motif « Remise client », octet pour
  octet. Des parts qui ne tombent pas juste : facturée au bon montant sous la
  clé unique, et journalisé.
- **Affichage** (M6, M7) : la commande sert `discounts[]` seulement quand
  elle en porte plusieurs ; bon de commande, e-mail (langue du destinataire),
  récapitulatif du back-office, ticket, panier et confirmation de la boutique
  (`ShopQuoteView.discounts`) écrivent une ligne par remise.
- **Assumé** : l'annonce d'un point et l'offre de connexion n'annoncent
  qu'**une** remise, la plus spécifique ; la caisse peut en retirer davantage.
  L'annonce d'un point est faite à un acheteur type sans identité ni porte
  d'entrée (`domain/pickup-discount-announcement.ts`) : un public « société »,
  « invités » ou « inscrits » n'y est pas annoncé (sous-annonce). Les publics
  qui ne dépendent que du statut de la société sont exacts pour les trois
  acheteurs types, société en attente comprise (`b2bPending`, 2026-10-31).

### 2.12 La reprise des remises existantes, et son runbook

Le script `apps/lfd-api/prisma/backfill-order-discounts.ts`
(`pnpm --filter lfd-api backfill:order-discounts`) remplit `order_discounts`
pour les commandes d'avant M3 par la même arithmétique que la passation. Il
tourne **à blanc** par défaut, `--write` après lecture du compte par Hugo ;
une cible non locale demande `--production` et le nom de la base retapé.
Une commande dont la recomposition ne redonne pas le figé est écrite
`origin = 'frozen'` (valeurs figées recopiées, listée au rapport) ou, à
plusieurs taux, listée « à trancher » sans être écrite. `--refresh-drifted`
traite les commandes révisées entre deux passes.

Le plan du chantier prévoyait M2, une passe, M3–M6, une seconde passe, le
déclencheur, puis M7. **Ce qui a été joué** (2026-10-31, pré-release, aucune
activité commerciale) : tout d'un coup, déclencheur et M7 compris. Ce qui
reste :

```mermaid
flowchart TD
    A["Déployé le 2026-10-31<br/>M2 à M7 et le déclencheur"] --> B["Passe à blanc<br/>compte lu par Hugo"]
    B --> C["--write --production nom"]
    C --> D["Seconde passe<br/>et --refresh-drifted"]
    D --> E{"Zéro écart<br/>et zéro désaccord ?"}
    E -->|non| D
    E -->|oui| F["Promotions de panier cumulables<br/>posables en production"]
```

M7 est irréversible : dès qu'une commande porte deux remises, sa facture, son
Factur-X et ses bons les portent pour toujours.

**Jouée en production le 2026-11-01** par l'opération après déploiement
« remises des commandes », qui enveloppait les trois passes : simulée à zéro
(« tout à 0 »), puis retirée avec sa voisine des mercuriales
([`../ops/les-operations-apres-deploiement.md`](../ops/les-operations-apres-deploiement.md), « Les opérations en service »).
Le script et `--refresh-drifted` restent le secours documenté ci-dessus ; le
script des mercuriales (`backfill:mercuriale-promotion-policies`) est retiré.

### 2.13 La justesse, éprouvée le 2026-10-31

- **Factur-X à plusieurs promotions** : la pièce témoin
  `promotions-cumulees-deux-taux` (`facturx-samples.ts`) passe au Schematron
  EN 16931 officiel des specs, à veraPDF (`verify:facturx-pdf`) et, une fois
  à la main, à **Mustang** 2.26.0, validateur tiers : les dix pièces témoins
  `valid`, un total falsifié refusé (BR-CO-15, BR-CO-16). Mustang n'est pas
  dans la CI.
- **De bout en bout** : `test/promotions-basket-cumul-two-rates.e2e-spec.ts`
  — commande pro à deux taux, deux cumulables, de la passation à la facture.
- **Annonce contre caisse** :
  `orders/domain/services/__tests__/announcement-vs-checkout.spec.ts` — le
  retiré est toujours au moins l'annoncé. Il a trouvé une sur-annonce : le
  membre d'une société en attente lisait l'annonce des particuliers ; un
  point annonce désormais `b2bPending` (contrat `AnnouncedPickupDiscounts`).
- **Offre de connexion** : elle n'est plus faite quand la quantité minimum de
  la promotion n'est atteinte par aucune ligne (`promotion-offers.ts`).
- **« Mes commandes »** : à plusieurs remises, une ligne par remise sans
  assiette (`order-discount-lines.ts`) — l'ancienne mention écrivait la somme
  sur une base qui n'était celle d'aucune.

### 2.14 Les acheminements à cocher (2026-10-31, sur `dev`)

Demande de Hugo : « Retrait et livraison devraient être des cases à cocher,
car on pourrait avoir un seul point et la livraison », puis l'extension aux
zones. Contredit deux fois par `vitruve` ; serveur au commit `0dec40d6e`,
écran le même jour (§ 2.9).

**Le modèle** (`domain/promotion-fulfillment.ts:25-37`) :

```ts
type PromotionFulfillment =
  | { kind: "displayed_price" } // l'ancien `any` : point LIGNE
  | { kind: "basket"; pickup: "none" | "all" | { points }; delivery: "none" | "all" | { zones } };
```

- **Invariants** (agrégat, pose et révision) : une promotion `basket` coche
  au moins un acheminement (`PromotionReachesNothingError`) ; une liste n'est
  jamais vide, sans doublon ni blanc ; un point ou une zone inconnus sont un
  refus nommé (`PromotionUnknownFulfillmentTargetError`), jamais une
  violation de clé étrangère (`domain/errors/promotion-fulfillment-errors.ts`).
  Points et zones sont **triés** à la construction (`canonicalFulfillment`) :
  reposer la même liste dans un autre ordre n'est pas une révision.
- **Le fait jugé** (`promotion-targeting.ts:59-61`) : `{ method: "pickup",
pickupId }` ou `{ method: "delivery", zoneId }`. Admission
  (`fulfillmentAdmits`, `:176`) : un point est admis par « tous les points »
  ou s'il est nommé ; une zone, par « toutes les zones » ou si elle est
  nommée. Un point pas encore choisi (devis anonyme) ou une livraison sans
  zone ne sont admis que par « tous ».
- **La zone se résout par le code postal**, par la règle même des frais
  (préfixe le plus long), exposée aux commandes par le port
  `DeliveryZoneOfPostalCodeReader`
  (`orders/domain/ports/delivery-zone-of-postal-code.reader.ts`) que
  `delivery-zones` implémente. À la caisse, une livraison sans zone est
  refusée avant (`NoDeliveryZoneForPostalCodeError`) ; « sans zone » ne
  concerne que l'annonce et les témoins de recouvrement.
- **Rang par fait** (`fulfillmentRankOf`, `:200`) : point ou zone nommés 2,
  « tous » 1, prix affiché 0. Deux promotions disjointes ne se comparent
  jamais : A = {point P1, toutes zones} et B = {tous points, zone Z} — en Z,
  B passe avant A ; en P1, A avant B.
- **Recouvrement d'ensembles** (`fulfillmentsMeet`, sorti du juge du
  recouvrement le 2026-10-31) : deux promotions se recouvrent si une
  commande peut être servie d'une façon que les deux admettent ; témoins :
  chaque point et chaque zone nommés, « un autre point », « une autre zone »,
  « livraison sans zone ».
- **Ports, sans cycle** (`appBootstrap/wiring/lafoliecoffee/promotion-fulfillment-targets.module.ts`) :
  `promotions` déclare `DeliveryZoneDirectory` et `PickupPointDirectory`
  (existence et libellés) ; `delivery-zones` déclare
  `PromotionsTargetingZoneReader`. Aucun module n'importe l'autre.
- **Une zone nommée ne se supprime pas** : `DeliveryZoneTargetedByPromotionError`
  (409, `delivery-zones/domain/delivery-zone-errors.ts:25`), **promotion
  archivée comprise** — contrôle et suppression dans la même transaction, la
  zone verrouillée ; la clé étrangère `promotion_delivery_zones.zone_id` est
  `RESTRICT`. Un point de retrait, lui, s'archive et ne se supprime pas : il
  reste dans la promotion et n'admet plus rien.
- **Journal** : les nouveaux faits nomment les points et les zones par leurs
  libellés ; les faits passés restent tels qu'écrits.
- **Contrat de la boutique** (`packages/contracts/shared/src/promotion-offer.ts`) :
  une offre ne porte pas d'acheminement (§ 2.20) — l'effet, le texte réglé dans la langue du rayon
  (`text`, absent = la valeur seule) et les heures. Le serveur a déjà retiré
  ce qu'aucun acheminement ouvert au lecteur n'applique (`offerOpenTo`) :
  la livraison fermée à sa clientèle (`/delivery-availability`), et les
  points de retrait qu'elle ne peut pas choisir (`PickupAddressRepository.list`
  de sa clientèle, depuis le 2026-11-01) — une remise « tout retrait » se tait
  quand aucun point ne lui est ouvert. Cassé dans le même déploiement (pré-release), comme la forme précédente le
  2026-10-31.

**Les données** — migration `20261031200000_les_acheminements_a_cocher` :
deux colonnes de mode, `fulfillment_pickup` et `fulfillment_delivery`
(`none` · `all` · `listed`, `NULL` au point ligne), deux tables de liaison
`promotion_pickup_points` et `promotion_delivery_zones` (clés primaires
composées, FK `RESTRICT`), les CHECK de la forme neuve, et la correspondance
une à une :

| Ancien `fulfillment_kind` | Nouveau                                      |
| ------------------------- | -------------------------------------------- |
| `any`                     | `displayed_price`                            |
| `pickup`                  | `basket`, `pickup = all`, `delivery = none`  |
| `pickup_point` + id       | `basket`, `points = [id]`, `delivery = none` |
| `delivery`                | `basket`, `pickup = none`, `delivery = all`  |

La migration s'arrête en le nommant si le point d'une promotion « un point »
n'existe pas. **Colonnes mortes** : `fulfillment_kind` (devenue nullable) et
`fulfillment_pickup_id` restent en base, ni lues ni écrites (CLAUDE.md § 0) ;
`application_point` reste un miroir dérivé. Les commandes ne sont pas
touchées : elles figent leurs remises (`order_discounts`). L'e2e
`test/promotions-fulfillment-migration.e2e-spec.ts` relit chaque ancienne
forme ; `test/promotions-point-and-zone.e2e-spec.ts` éprouve « un point + une
zone » en une promotion.

**Retour arrière et vérification après déploiement** — le retour arrière
n'est **pas gratuit** dès le déploiement :
`apps/lfd-api/prisma/rollback/20261031200000_les_acheminements_a_cocher.sql`
se joue à la main, par l'URL directe, **avant** le retour du code, puis l'API
redémarre. Il recalcule les colonnes anciennes depuis la forme neuve et
**archive** chaque promotion non archivée qu'elles ne savent pas dire (un
point et la livraison, plusieurs points, des zones choisies), réduite à son
premier élément. Après le déploiement, vérifier : la migration inscrite
appliquée, chaque promotion lisible à l'écran Promotions avec le même
acheminement qu'avant (la table ci-dessus), et aucune promotion `listed` sans
ligne de liaison (erreur de lecture nommée, jamais un ensemble vide
silencieux).

```mermaid
flowchart TD
    A["Commande : retrait au point P<br/>ou livraison au code postal C"] --> B["Fait d'acheminement<br/>pickupId, ou zoneId résolu par C"]
    B --> C{"fulfillmentAdmits<br/>pour chaque promotion basket"}
    C -->|admise| D["Rang par fait<br/>nommé 2, tous 1"]
    C -->|non| E["Écartée"]
    D --> F["basketPromotionPlanOf<br/>§ 2.11"]
```

Hors champ : le mode de **consommation** (sur place / à emporter) n'a pas de
donnée côté commande en ligne ; seul le titre de la carte le nomme.

### 2.15 Un seul endroit (2026-10-31, sur `dev`)

Décision de Hugo : « La réduction de retrait sur un site doit aller dans
promotion générale, on ne peut pas avoir deux endroits », et « on peut
laisser la page réglage d'un site agnostique de comment le commerce le
traite ». Contredit par `vitruve` le même jour.

- **Une seule route** : `admin/promotions` (`http/admin-promotions.controller.ts`),
  sous `b2b_pricing`, pour toute promotion. La route
  `admin/sites/:pickupId/promotions` (écritures et `GET`) est retirée ; la
  liste se filtre par `?pickupId=`.
- **Plus de surface** : le paramètre `surface` des cinq commandes, son garde
  dans `PromotionWriteGuard` et `PromotionWrongSurfaceError` sont retirés ;
  le garde ne juge plus que la source et le recouvrement.
- **La fiche d'un site ne parle plus de remises** : les cartes de remise et
  de promotions du point sont sorties de la page (Réglages › Sites).
- **Le droit qui bouge** : qui tenait `lfc_site_settings:write` sans
  `b2b_pricing:write` ne règle plus la remise de son point (perte assumée,
  pré-release) ; le droit des prix s'accorde à l'écran, jamais par
  migration. Rien ne s'ouvre à un droit qui ne l'avait pas.
- Aucune migration ; retour arrière par le code seul. Régression :
  `test/promotions-one-place.e2e-spec.ts`. Non fait au bâti : la lecture en
  production des rôles qui avaient `lfc_site_settings:write` sans
  `b2b_pricing:write`.

### 2.16 Les décisions qui restent utiles (résumé, datées)

Le plan du chantier (2026-10-30, supprimé le 2026-10-31) portait la
discussion ; voici ce qui en reste opposable.

- **Qui pose une promotion** (décision du 2026-09-03, document supprimé le
  2026-10-31) : la plateforme commerciale, pas le référentiel produit. La
  question était de faire tourner une même campagne sur l'ancien canal de
  vente en ligne et sur la plateforme ; ce canal est retiré depuis le
  2026-10-16, la question est close.
- **Un droit à part pour les promotions, quand il le faudra** (même
  décision, § 7, toujours vrai) : les promotions sont sous `b2b_pricing`,
  qui permet aussi de poser une mercuriale sur un compte. Un rôle qui doit
  poser des promotions publiques sans toucher aux prix négociés demandera
  une ressource `b2b_promotions` détachée de `b2b_pricing` — un droit ne se
  découpe pas dans l'écran seulement. Plus vrai encore depuis § 2.15 (un seul
  endroit, sous `b2b_pricing`).

- **Un modèle global** (Hugo, 2026-10-30) : la remise d'un point de retrait
  est une promotion comme une autre, pas un second système ; le modèle est
  **extensible** — chaque axe est un type somme, un critère neuf est une
  variante et son évaluateur ; les conditions sont une liste typée (seule
  `min_quantity` est bâtie ; panier minimum, jours et heures, première
  commande, code promo, limite d'usage sont prévus).
- **Vocabulaire** (Hugo, 2026-10-30) : _audience_ (particuliers, pros, tout
  le monde) ; _sous-audience_, ce que le serveur reconnaît seul (invités,
  inscrits ; pros actifs, en cours d'inscription, une société ± ses sites) ;
  _segment_, une liste entretenue par le staff — chantier séparé, rien en
  base.
- **Invité ou inscrit** (Hugo, 2026-10-30) : un particulier qui commande
  sans se connecter est invité, même si son adresse a un compte ; l'offre de
  connexion s'affiche à **tout** invité tant qu'une promotion « inscrits »
  vit, sans jamais révéler qu'une adresse a un compte.
- **Le pro en cours d'inscription** est un pro, pas un particulier (Hugo,
  2026-10-30) ; ses réglages vivent dans
  [`pros-en-cours-d-inscription.md`](../comptes-client/pros-en-cours-d-inscription.md).
- **Deux points d'application, cumul entre eux** (2026-10-30) : la ligne
  (l'étage `promotion`, scellable par la mercuriale, bornée par la limite de
  prix) puis le panier (sans scellement ni limite de prix). Dans un même
  point, la plus spécifique — **public > acheminement > portée** — puis la
  plus avantageuse, puis l'id. Une société nommée bat tout public de
  clientèle, même moins généreuse (Q5 : la négociation nominative prime).
- **Reproduire l'existant au centime** à la reprise : public
  `everyone_but_active_pros` pour l'ancienne remise « particuliers »
  (exactement `audienceOf`), `basket_amount_off` pour le montant fixe,
  `fixed_unit_price` pour une règle `replace` ; `increase` et `segment`
  arrêtaient la reprise en les nommant.
- **Pas de contrainte d'exclusion en base** : le recouvrement se juge à la
  pose sur la projection du catalogue (§ 2.5).
- **Au rayon**, une promotion de panier ne baisse jamais le prix affiché ;
  elle est mentionnée, sans barré.
- **Révision** (option b, 2026-10-30) : refuser un changement d'acheminement
  qui ajoute, retire ou remplace la promotion de panier, avec le geste de
  sortie (§ 2.6).
- **Plusieurs publics et libellés par audience** (L8b, Hugo, 2026-10-30) :
  un ensemble minimal non vide, « tout le monde » exclusif ; nom interne
  séparé des libellés ; libellés Particuliers et Pros, repli sur le commun.
- **Cumul sur demande** (Hugo, 2026-10-30) : non cumulable par défaut ;
  « Cumulable » enchaîne en successif ; la meilleure des deux formules, à
  égalité la non cumulable (§ 2.11).
- **Reprise des remises de panier** (mandat, 2026-10-30) : une commande en
  écart s'écrit `origin = 'frozen'` ; `--production` et le nom de la base
  retapé ; zéro écart **et** zéro désaccord avant de poser une cumulable de
  panier (§ 2.12). Q-M2 (2026-10-30) : une même promotion figée sous deux
  libellés sur une facture prend le libellé du bon le plus ancien.

### 2.17 L'origine des exclusions

La portée `all_except` / `only` vient de l'ancienne **remise de retrait par
clientèle** (plan du 2026-10-22, « une remise par clientèle, avec ses
exclusions par famille et par produit », supprimé le 2026-10-31) : ses
exclusions et son assiette éligible ont été reprises telles quelles par les
promotions à la bascule (L12), qui les ont remplacées.

### 2.18 Jours et heures

Une promotion peut ne valoir qu'à certaines heures et revenir d'elle-même
(« −50 % sur le pain, tous les jours de 17 h à 19 h » : l'anti-gaspi demandé
par Hugo le 2026-10-31). La récurrence s'inscrit **dans** la période : hors
période rien, dans la période seulement aux jours et heures dits.

**Le modèle.** Une condition `weekly_hours`
(`apps/lfd-api/src/lafoliecoffee/promotions/domain/promotion-weekly-hours.ts`,
variante de `promotion-condition.ts`) :

- `moment` — l'instant jugé, réglé par promotion : `ordered_at` (la
  passation) ou `handover_at` (le début du créneau choisi ; sa fin pour un
  créneau sans début ; sans créneau, la promotion ne s'applique pas —
  `orders/domain/services/handover-moment.ts`) ;
- `announceOutside` — hors des heures, la boutique dit les heures, ou se tait ;
- `windows` — des plages `{weekdays, start, end}` en `HH:MM`, heure murale
  d'Europe/Paris (une plage de 2 h à 3 h n'existe pas le dernier dimanche de
  mars et vaut deux fois le dernier dimanche d'octobre).

Refus à la pose (`domain/errors/promotion-hours-errors.ts`) : aucune plage,
aucun jour, heure mal formée, fin ≤ début, deux plages qui se chevauchent un
même jour. Une plage ne passe pas minuit (fin `24:00` admise ; une soirée
s'écrit en deux plages, Hugo, 2026-10-31). Les jours fériés sont ignorés : les
fermetures datées d'un point de retrait suffisent. **Une promotion à heures
est toujours une remise au panier** : refus à la pose au prix affiché, dont le
rayon ne connaît pas de créneau.

**Où elle vit.** Dans le JSONB `promotions.conditions` ; les heures se figent
aussi sur la remise de la commande (`order_discounts.weekly_hours`, migration
`20261101100000_les_heures_figees_des_remises`, `hours` dans
`orders/domain/services/frozen-discount-terms.ts`). Le juge de Paris est
partagé avec les suggestions :
`apps/lfd-api/src/lafoliecoffee/shared/weekly-clock/weekly-clock.ts`
(`clockRangeCovers`, `weeklyMomentOf`).

**Le calcul.** Le serveur ne met rien en cache qui expire aux bornes : la
promotion et ses heures se jugent à chaque requête. Le devis de la boutique
porte le créneau (`requestedDeliveryDate`, `requestedWindow`, facultatifs,
validés comme à la passation) et l'instant jugé sort de la même fonction
(`handoverMomentOf`) : une promotion `handover_at` est chiffrée au panier
comme à la caisse (parité éprouvée par
`apps/lfd-api/test/promotions-weekly-hours.e2e-spec.ts`). La boutique envoie
le créneau choisi et redemande le devis quand il change
(`cart/shop-quote.service.ts`). Un panier relu après la fin d'une plage porte
`endedDiscounts` (« a pris fin à 19 h »,
`orders/domain/services/ended-basket-promotions.ts`) plutôt qu'un total qui
change sans explication.

**Recouvrement** (`promotion-overlap.ts`, `weeklyHoursMeet`) : deux
promotions non cumulables de même `moment` se recouvrent si leurs plages se
croisent ; de `moment` différent, dès que leurs jours se croisent.

**Révision.** Une remise à heures acquise à la passation est rejouée comme
toute remise de panier (le prix verrouillé,
[`plan-remises-acquises.md`](plan-remises-acquises.md) § 10) : l'heure de la
révision ne la retire pas. Pour `handover_at`, un changement de créneau se
juge contre les heures figées (L9, § 2.6) ; hors des heures, il est refusé par
`SlotOutsidePromotionHoursError`
(`orders/domain/errors/fulfillment-promotion-errors.ts`,
`orders/domain/services/slot-promotion-hours.ts`), qui nomme la promotion et
ses heures.

**Écrans.** Back-office : dans la carte « Quand, et à quelles conditions ? »,
en « Remise sur le panier » seulement
(`targeted-promotions/promotion-hours-fieldset/`), une case « Seulement
certains jours et heures » ouvre l'heure jugée (« À la commande » / « Au
créneau de retrait ou de livraison »), des plages — jours à cocher, raccourcis
« Tous les jours » et « Du lundi au vendredi », heures de début et de fin,
case « Jusqu'à minuit » (`24:00`, que le contrôle d'heure ne sait pas dire) —
et la case « Hors des heures, la boutique dit les heures ». Les refus du
domaine sont dits avant l'envoi
(`apps/lfd-backoffice-frontend/src/app/targeted-promotions/promotion-hours.ts`) ;
le résumé dit « le mardi et le jeudi de 17 h à 19 h, à la commande ». Au prix
affiché, les heures restent au brouillon mais ne partent pas. Le brouillon
porte toutes les conditions, pour qu'une promotion ré-enregistrée garde ses
heures. Boutique : une offre de rayon active se dit comme les autres ; hors de
ses heures, elle se dit avec elles si `announceOutside`
(« −50 % en retrait, mardi et jeudi de 17 h à 19 h » ; « pour un créneau … »
quand l'heure jugée est le créneau,
`apps/lfc-ecommerce-frontend/src/app/client/shop/promotion-offers.ts`), sinon
elle se tait ; au panier, `endedDiscounts` s'affiche en encadré informatif
(`cart/ended-discounts-callout/`).

**Runbook — déploiement** : 🔴 une **nouvelle variante** de condition se livre
en deux temps (lecteur, puis écriture). Le lecteur refuse toute condition
inconnue et charge les promotions en bloc : une instance ancienne qui lit une
condition qu'elle ne connaît pas fait tomber **toutes** les promotions.

### 2.19 Livraison offerte

Un **troisième point d'application**, à côté de « Dans le prix affiché » et
« Au panier ». Il n'agit ni sur un prix ni sur le total des articles : il met
le frais de livraison à zéro pour le public qu'il cible.

Deux endroits seulement décident du frais : le réglage de livraison (tarif et
franco d'une clientèle) et cette promotion (un cadeau ciblé). Jamais les
conditions commerciales de la société (décidé par Hugo le 2026-11-20).

- **Acheminement** : `delivery_fee`, livraison seulement (toutes les zones ou
  celles cochées). Pas de retrait, pas de portée sur le catalogue.
- **Effet** : `free_delivery`, sans valeur. Une promotion offre la livraison
  ou ne fait rien : pas de réduction partielle.
- **Panier minimum** : la condition `min_basket`, en centimes HT, comptée sur
  les articles après leurs remises et avant le bon de fidélité. Absente, la
  livraison est toujours offerte. Elle est réservée à ce point : sur une
  remise, elle dépendrait du total qu'elle réduit.
- **Pas de cumul** : une promotion sur la livraison n'est jamais cumulable, et
  la base le refuse (`promotions_delivery_fee_not_cumulative`).
- **Public, période, jours et heures** : comme toute promotion.

Au calcul, le franco de la route et les promotions qui admettent l'acheteur
sont des candidats : le seuil le plus bas atteint l'emporte, et à seuil égal la
promotion, pour que le cadeau porte un nom. La commande fige la promotion qui
l'a offerte, son seuil et son libellé ; une révision rejuge au présent.

Le détail (calcul, figé, révision, documents, facture, écrans) vit dans
[`frais-et-livraison-offerte.md`](../livraisons/frais-et-livraison-offerte.md).

---

### 2.20 Le texte sur les vignettes

Décidé par Hugo le 2026-11-01 : la vignette dit un **texte réglé en admin**
plutôt qu'un prix net calculé (« pour éviter de rentrer dans des détails
calculés obscurs ») ; aucun calcul de prix n'en dépend.

- **Le champ** : « Texte sur les vignettes », facultatif, par promotion,
  remise au panier seulement — colonnes `tile_text_fr/en/it` (migration
  `20261101120000_le_texte_des_vignettes`), 60 caractères au plus
  (`PROMOTION_TILE_TEXT_MAX_LENGTH`,
  `apps/lfd-api/src/lafoliecoffee/promotions/domain/promotion-tile-text.ts`).
  Refus : trop long, texte non canonique, langue étrangère sans le français
  (`domain/errors/promotion-tile-text-errors.ts`).
- **Quand il s'affiche** : exactement quand la mention s'affiche — la
  promotion vise ce lecteur, cet article (portée `@lfd/contracts/promotion-scope`),
  un de ses acheminements lui est ouvert (`offerOpenTo`), et pour un pro sa
  mercuriale l'admet.
- **Ce qui s'affiche** : le texte dans la langue du rayon, repli sur le
  français ; vide, **la valeur seule** (« −20 % », « −5,00 € »), jamais
  l'acheminement. Le serveur choisit le texte
  (`apps/lfd-api/src/lafoliecoffee/catalog/application/shop-catalogue-offers.ts`,
  champ `text` de `packages/contracts/shared/src/promotion-offer.ts`) ; le
  front ne fabrique aucun libellé. Le prix de la vignette reste le prix
  affiché : la remise se chiffre au panier.
- **Où** : vignette et fiche produit de la boutique ; sur la page d'une
  promotion du back-office, le champ et l'aperçu de ce qui sera lu
  (`targeted-promotions/promotion-tile-text-fieldset/`,
  `targeted-promotions/promotion-tile-text.ts`).
- **Tests** : `apps/lfd-api/test/promotions-tile-text.e2e-spec.ts`,
  `catalog/application/__tests__/shop-catalogue-tile-text.spec.ts`.

### 2.21 Chaque audience ne reçoit que son information

Règle de Hugo du 2026-10-31 : « chaque audience n'a le droit qu'à son
information ».

- **Public par choix** : le tarif public et les remises des particuliers pour
  tous ; le tarif pro de liste et les remises pros pour qui demande la vue pro
  (`?audience=pro`, la vitrine, un lien donné aux prospects).
- **Une seule part par appel** : un appel ne reçoit que l'information de
  l'audience qu'il déclare (route publique) ou que son principal établit
  (route connectée), jamais les trois clientèles d'un coup.
- **Établi, jamais déclaré** : la clientèle « pros en cours d'inscription »
  ne sort que pour une personne connectée dont la société est en attente ;
  `?audience=pending` rend 400.
- **Jamais public** : ce qui est propre à un client (mercuriale, remise
  réservée à une société, conditions négociées).

La forme est toujours la même, **deux routes et une vue sans champ par
clientèle** — une route `@Public()` ne résout aucun principal :

| Sujet             | Route publique (audience déclarée)        | Route connectée (audience établie) | Vue servie                                                              |
| ----------------- | ----------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------- |
| Points de retrait | `GET /pickup-addresses` (`?audience=pro`) | `GET /pickup-addresses/mine`       | `AudiencePickupAddressView` (`packages/contracts/shared/src/pickup.ts`) |
| Carte de contact  | `GET /contact-settings` (`?audience=pro`) | `GET /me/contact-settings`         | `AudienceContactSettingsView` (`lafoliecoffee/contact/`)                |

La vue des points est fabriquée champ par champ par `audiencePickupAddressOf`
(`apps/lfd-api/src/lafoliecoffee/pickup-addresses/application/audience-pickup-address.ts`) ;
le back-office garde la vue complète (`PickupAddressView.discounts`, trois
clientèles) et celle des deux cartes. Une société en attente lit la remise
« en cours d'inscription » sur les points, mais la carte des particuliers
(`ContactSenderAudience`, la règle de ses messages). Le prix au kilo du rayon
ne sert que celui de son audience
(`catalog/application/shop-catalogue-price-per-kg.ts`). Côté boutique, le
magasin des points se vide au changement de lecteur.

Gardés par décision de Hugo (2026-11-01) : « Connectez-vous pour −X % » à
l'invité (une incitation qui n'annonce jamais plus que ce qu'il recevra), et
les horaires de retrait des pros visibles d'un visiteur (pas une condition
commerciale).

Tenue par des e2e qui sérialisent la réponse et y cherchent les clés
`b2b`, `b2bPending`, `b2c` : `apps/lfd-api/test/pickup-audience-information.e2e-spec.ts`,
`apps/lfd-api/test/contact-audience-information.e2e-spec.ts`. Aucune porte
statique : elle demanderait un analyseur de types.

---

## Limites connues et reste à faire

- **Bûches pros** (en production depuis le 2026-12-25) : 30 % décochée, sur quatre
  déclinaisons. Elle remplace les 20 % de la remise de base.
- **Galettes et cidre** (2026-12-25) : exclus de la remise de base, donc plein tarif
  pour les particuliers inscrits ; une promotion à part, décochée, rend 20 % aux pros.
  Les deux réglages vont ensemble : retirer l'un sans l'autre change le prix des pros.
- **L'offre de connexion se tait** quand l'invité a déjà, sur toutes les lignes
  touchées, un prix affiché qui lui fait concurrence (l'une cumulable, l'autre
  non) : `rivalledForGuest`, `domain/promotion-offers.ts`. Sous-annonce, jamais
  sur-annonce.

- **La règle de portée vit en une seule copie** (2026-10-31) :
  `packages/contracts/backoffice/src/promotion-scope.ts`, importée par le sous-chemin
  `@lfd/contracts/promotion-scope` (sans zod) ; le domaine des promotions la
  réexporte, le compteur du back-office (`targeted-promotions/scope-count.ts`)
  la rejoue avec le chemin de familles et l'unité de vente que le catalogue
  publié de l'admin sert désormais. Une déclinaison non vendue (`saleUnit`
  nul) ne compte au prix affiché que si une règle la nomme.
- **Un seuil en grammes par article au poids** (idée de Hugo, 2026-10-31,
  non bâtie) : « dès 500 g » posé article par article, en remplacement d'une
  quantité minimum qui n'a pas de sens au poids.

- **Production** : la reprise du § 2.12 est faite (simulée à zéro le
  2026-11-01) ; un seul endroit,
  page unique et acheminements à cocher attendent le prochain « pousse
  main ». Contrôle préalable non fait : les rôles qui avaient
  `lfc_site_settings:write` sans `b2b_pricing:write` (§ 2.15).
- **Remise par ligne vérifiable par le client, prix barré** :
  [`plan-remise-par-ligne.md`](plan-remise-par-ligne.md). Son § 18.6 est
  **bâti le 2026-11-01, non commité** (calcul inchangé) : la boutique pro
  affiche le prix HT exact (« 0,8184 € », `formatMillicents`) sur la
  vignette, la fiche, le panier, le tarif barré et le prix au kilo — 5 ×
  0,8184 = 4,09 €, la ligne ; la facture chiffre la remise d'une promotion
  « dans le prix affiché » (BT-148/BT-147, note BT-127, PDF) et ne fait plus
  de prix moyen (une ligne au prix des bons, l'arrondi dit à part) —
  [`facture-emise.md`](../comptabilite/facturation/facture-emise.md), « Le
  rendu Factur-X ». Reste du plan (§ 17) : option documentée, non bâtie.
- **Remises acquises** : [`plan-remises-acquises.md`](plan-remises-acquises.md).
- **Jours et heures** : la limite d'usage (« les 10 dernières
  baguettes ») est une autre condition, non bâtie.
- **Comparaison avec Salesforce B2C Commerce** (écarts classés par valeur et
  coût) : [`comparaison-salesforce.md`](comparaison-salesforce.md).
- **Annonce et offre de connexion** : une seule remise annoncée, même quand
  la caisse en cumule plusieurs (assumé : sous-annonce, jamais sur-annonce —
  § 2.13).
- **Dette du bon partiel, non aggravée** : un montant fixe est borné à
  l'assiette du premier bon ; si elle est plus petite, la somme des bons est
  inférieure à la remise de la commande.
- **Améliorations notées** : prix affiché remisé pour le mode déjà choisi
  dans le contexte de commande (§ 2.2) ; onglets dans Tarification ; promotions affichées
  dans la grille des règles de prix.
- **Limite actuelle** : cinq remises de panier au plus par commande ; une
  condition de chaque sorte (`min_quantity`, `weekly_hours`).
