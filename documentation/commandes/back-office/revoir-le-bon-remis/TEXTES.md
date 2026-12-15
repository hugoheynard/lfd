# Libellés de l'écran

Entre accolades : valeurs dynamiques. Pluriels à gérer (1 croissant / 2 croissants).

## En-tête

- Revoir le bon remis
- {ORD} · {client} · {BL} · livré le {date}
- Enregistrement…
- Brouillon enregistré à {HH:MM}
- Brouillon non enregistré · Réessayer
- (croix) aria-label : Fermer

## Barre du haut

- Rechercher un article du bon
- Commandé {o} · parti {d}
- · remplacé
- - Ajouter en plus
- Aucun article ne correspond.
- Lignes modifiées seulement
- - Ajouter un article

## Section 1

- Ce qui est vraiment parti
- Corrigez la quantité partie. Un article remplacé par un autre : bouton [icône] en bout de ligne.
- En-têtes : Article · Commandé · Parti · Effet HT
- {prix} HT pièce
- {n} remplacés
- Motif différent pour cette ligne
- Motif propre
- Utiliser le motif commun
- {n} lignes sans changement masquées · Tout afficher
- aria-label icône : Remplacé par un autre article

## Bloc de remplacement

- Livré à la place
- Les {originaux} commandés sont-ils chez le client ?
- Non, il en manquait / ou ils ont été repris : ils ne sont plus facturés
- Oui, le client les garde / les deux articles sont facturés
- {Originaux} manquants
- À quel prix facturer les {n} {remplaçants} ?
- {montant} / ce que coûtaient les {originaux} : le client paie pareil
- {montant} / au prix des {remplaçants}, {prix} pièce
- {n} {originaux} non facturés
- {n} {remplaçants} à {prix}
- {n} {remplaçants}, au prix des {originaux}
- {n} {remplaçants} en plus des {originaux}
- Ce n'était pas un remplacement

## Gestes commerciaux d'une ligne

La maquette ne les dessine pas ; la règle est dans
[`plan-geste-sur-le-bon.md`](../../../comptabilite/facturation/plan-geste-sur-le-bon.md).

- aria-label icône : Geste commercial
- {n} partis : {n} au prix normal, {n} offerts, {n} à −{p} %
- {n} partis, dont {n} offerts (à l'ouverture, avant tout aperçu)
- déjà sur le bon · repris d'{ORD} · …, modifié
- Modifier · Retirer · Terminé · + Ajouter un geste
- Nombre de {articles} · Comment ? · Offert · Pourcentage · Prix par article
- Baisse (%) · Prix par article (€ HT) · Motif du geste · Précision du motif
- Cinq gestes au plus par article.
- Complétez le geste commercial : son nombre, sa valeur et son motif.

- Ce brouillon contient des gestes commerciaux : demandez à quelqu'un qui en a le droit de le valider, ou abandonnez le brouillon. (sans le droit du geste ; « Valider » désactivé)

## Commande de geste à ramener

- {n} × {article} en geste commercial sur {ORD}
- Facturé à part, {montant} HT. · Ramener sur ce bon
- Ramené sur ce bon : {ORD} sera annulée, et le geste s'écrira ici. · Laisser sur {ORD}
- livré rendu (sous « Parti »)
- dont {ORD}, ramenée ici (sous « Avant »)

## Section 2

- Livré en plus
- Un article parti hors commande.
- aria-label corbeille : Retirer cet article

## Section 3

- Motif
- Vaut pour toutes les lignes, sauf celles qui ont leur propre motif.
- (section absente quand la revue ne fait que des gestes commerciaux : chacun a son motif)
- Raison · Choisir une raison
- Précision, facultative · Ex. fournée du matin ratée

## Synthèse

- Ce que paiera le client
- Montants HT, sur la facture de {mois}
- Avant · Après · Écart
- {article} · {d} au lieu de {o}
- {n} {originaux} → {n} {remplaçants}
- {n} {remplaçants}, {originaux} gardés
- En plus · {n} {article}
- Aucun changement pour l'instant.
- Choisissez un motif pour valider.
- Valider la correction
- Le bon repasse au pointage, puis part en facturation.
- Abandonner le brouillon
- Abandonner les changements ? Le bon revient à son état d'origine. · Abandonner · Garder

## Barre mobile / iPad portrait

- Le client paiera {après} {écart}
- Voir le détail / Masquer le détail
- Valider

## Confirmation

- Correction validée
- Le bon {BL} repasse au pointage, puis part sur la facture de {mois}.
- Revenir à la saisie
