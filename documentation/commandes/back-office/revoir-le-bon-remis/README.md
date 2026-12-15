# « Revoir le bon remis » — la maquette de Claude Design

> 📝 **Cible de présentation, en cours de bâti** (reçue de Hugo le 2026-12-14,
> « exactement pareil »). Le comportement métier reste celui de
> [`le-pointage-et-les-rattrapages.md`](../../../comptabilite/facturation/le-pointage-et-les-rattrapages.md)
> et du plan [`plan-revoir-le-bon-remis.md`](../../../comptabilite/facturation/plan-revoir-le-bon-remis.md).

| Fichier                                                      | Rôle                                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| [`SPEC.md`](SPEC.md)                                         | comportements, montants, états, responsive, accessibilité, critères d'acceptation |
| [`TEXTES.md`](TEXTES.md)                                     | tous les libellés, mot pour mot                                                   |
| [`COMPOSANT-CARTE-DE-CHOIX.md`](COMPOSANT-CARTE-DE-CHOIX.md) | le composant fold `fold-choice-group` / `fold-choice-card` à créer                |
| `maquette/Main.dc.html`, `maquette/Carte-de-choix.dc.html`   | les maquettes de référence (couleurs en dur : le code prend les jetons fold)      |

## Écarts assumés avec la maquette

- **Les routes** restent celles du geste `delivered_review` (`…/orders/:id/delivered-review/preview`, `…/proposal`, le brouillon) : la maquette en propose d'autres « à adapter ».
- **« Valider la correction »** se dit « Proposer la correction » quand la validation à quatre yeux est allumée : la maquette ne connaît pas ce réglage.
- **Les motifs** : la liste groupée de la maquette remplace les quatre motifs d'aujourd'hui, par une migration additive (les valeurs écrites restent lisibles).
- **Les gestes commerciaux** ne sont pas dans la maquette. Chacun tient en une ligne de texte sous l'article et s'ouvre un à la fois ; ceux du bon se lisent sans droit particulier, et se changent avec `b2b_accounting_adjustments_gesture:write`. Une commande de geste restée à part se ramène par un encart en haut de la saisie ; « Parti » est alors celui du serveur, et ne se saisit pas.
