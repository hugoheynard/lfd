# TODO — le geste commercial sur une ligne remise

> ✅ **Bâti et en production le 2026-12-15** : voir
> [`plan-geste-commercial.md`](plan-geste-commercial.md), dont le § 9 bis dit ce qui reste. Sorti du chantier
> [`plan-revoir-le-bon-remis.md`](plan-revoir-le-bon-remis.md) par décision de
> Hugo le 2026-12-14 : il demande une conception du moteur de prix à lui seul.

## Ce qu'on veut

Sur une ligne déjà remise, dire « il est parti, on ne le facture pas, ou
moins » pour **N articles** : offerts, un pourcentage, ou un montant par
article, avec un motif obligatoire. Le remplaçant **offert** d'un article
laissé au client passe par le même geste.

## Ce qui est décidé

- **Le mur de la comptabilité tient** (voie A, décidée par Hugo le
  2026-12-14) : le geste est un étage du prix, borné par le plancher dur des
  limites de prix ([`limites-de-prix.md`](../prix/limites-de-prix.md)), jamais
  une remise de document posée après coup.
- Le geste suit le réglage « Validation à quatre yeux » comme les autres
  rattrapages d'argent.
- Un droit à lui : `b2b_accounting_adjustments_gesture:write`.

## Pourquoi ce n'est pas encore faisable (ouvert le 2026-12-14)

La forme essayée — le geste comme un remplacement de l'article par lui-même,
le complément tarifé par `SupplementPricing` avec une règle `geste` ponctuelle
injectée dans `LoadedPricer` — a été contredite par `vitruve`, et ses trois
blocages se vérifient dans le code :

1. **L'étage `geste` est déjà occupé** (`PRICE_STAGES`,
   `pricing/domain/price-rule.ts`) : `resolvePrice` ne garde qu'un gagnant par
   étage. Une règle `geste` déjà posée pour le client écraserait le geste
   ponctuel, ou l'inverse, ou lèverait `AmbiguousPriceRulesError`. Un étage
   neuf change le format de toutes les traces de prix figées.
2. **« Offert » ment dès qu'un plancher existe** : le plancher remonte le prix
   après toute la chaîne. Il faut refuser un geste amputé, ou libeller le
   montant réel ; et un geste à 0 € fait un complément à total nul, que
   personne n'a défini.
3. **Les paliers du complément** additionnent le déjà remis et le demandé
   (`supplement-basis.ts`) : selon l'ordre d'écriture, les N articles comptent
   deux fois.

S'y ajoutent : le repli au prix du jour quand aucun tarif n'existait au jour
de la commande, la comparaison d'étiquette d'une commande composée en TTC,
l'écart d'un centime entre `lineTotalCents(Q)` et la somme des deux lignes,
le cumul avec les remises de panier rejouées, et la place du geste quand une
revue porte déjà deux compléments.

## Ce qu'un plan devra trancher

- l'étage (le `geste` existant, partagé ; ou un étage neuf, et la migration
  des traces) ;
- le sort d'un geste que le plancher ampute ;
- où vivent les N articles remisés (complément ou ligne de la commande
  d'origine, malgré `order_lines` UNIQUE(order_id, sku)) ;
- l'égalité au centime de la facture.

Le plan passe par `vitruve` avant Hugo : il touche l'argent.
