# Spécification : dialogue « Revoir le bon remis »

## 1. Objectif

Une boulangerie-café livre des clients professionnels. Le **bon remis** dit ce qui a été livré. S'il est faux, l'équipe le corrige dans ce dialogue **avant** que la facture du mois parte. Rien n'est facturé avant « Valider la correction ».

Trois corrections, souvent mêlées sur un même bon :

1. **Moins est parti** que commandé (35 croissants prévus, 31 partis).
2. **Un article a été remplacé** par un autre (des baguettes à la place des pains au chocolat). L'original est soit **absent ou repris**, soit **gardé par le client** (les deux sont alors facturés). S'il est absent, on choisit le prix du remplaçant : le prix de l'original (le client paie pareil) ou son propre prix.
3. **Un article est parti en plus**, hors commande.

Plus un **motif** obligatoire, commun à toutes les lignes, qu'une ligne peut remplacer par son propre motif.

Principe de design : on comprend sans aide **ce qu'on change, ce que ça fait, combien**. Corporate et sobre : une police, deux graisses (400 et 600), peu de tailles, chiffres tabulaires, filets fins plutôt que fonds gris, un seul accent (bleu marine).

## 2. Structure

```
Dialog (centré, 1200 px max, 820 px de haut max)
├─ En-tête : titre · référence · état d'enregistrement · croix
└─ Corps
   ├─ Colonne de saisie (défile)
   │  ├─ Barre collante : recherche · « Lignes modifiées seulement » · « + Ajouter un article »
   │  ├─ Section « Ce qui est vraiment parti » : en-tête de colonnes + une ligne par article commandé
   │  │   └─ Bloc de remplacement (déplié sous la ligne concernée)
   │  ├─ Section « Livré en plus »
   │  └─ Section « Motif »
   └─ Colonne synthèse, 340 px : « Ce que paiera le client » + pied avec Valider
       (sous 920 px : remplacée par une barre fixée en bas)
```

Découpage Angular suggéré (à ajuster à l'existant) :

| Composant                               | Rôle                                                            |
| --------------------------------------- | --------------------------------------------------------------- |
| `DeliveryNoteReviewDialog`              | Conteneur, état du brouillon, appels serveur                    |
| `ArticleSearchBar`                      | Recherche, case « modifiées seulement », ajout                  |
| `DeliveredLineRow`                      | Une ligne commandée                                             |
| `ReplacementBlock`                      | Le bloc déplié d'un remplacement                                |
| `ExtraLineRow`                          | Une ligne « livré en plus »                                     |
| `ReasonField`                           | Sélecteur de motif groupé (réutilisé pour le motif propre)      |
| `BillingSummaryPanel`                   | Colonne synthèse (ordinateur)                                   |
| `BillingSummaryBar`                     | Barre fixée en bas (iPad portrait, mobile)                      |
| `fold-choice-card` (nouveau, dans fold) | Carte radio sur deux lignes, voir `COMPOSANT-CARTE-DE-CHOIX.md` |

## 3. Modèle de données (brouillon)

```ts
interface ReviewDraft {
  orderId: string; // ORD-1159
  deliveryNoteId: string; // BL-1159-1
  lines: DraftLine[]; // une par article commandé, dans l'ordre du bon
  extras: ExtraLine[]; // articles livrés hors commande
  reason: ReasonCode | null; // motif commun, obligatoire pour valider
  reasonNote: string; // précision facultative, 400 caractères max
}

interface DraftLine {
  productId: string;
  ordered: number; // quantité commandée, lecture seule
  delivered: number; // quantité partie de l'article commandé
  replacement: Replacement | null;
  ownReason: ReasonCode | null; // motif propre, null = motif commun
}

interface Replacement {
  substituteProductId: string;
  substituteQty: number; // ≥ 1, pas de maximum
  originalKept: boolean; // true = le client garde les originaux
  missingQty: number; // si !originalKept : nb d'originaux non livrés, 1..delivered
  pricing: "original" | "substitute"; // si !originalKept
}

interface ExtraLine {
  productId: string;
  qty: number;
} // qty ≥ 1
```

## 4. Règles de saisie

### Ligne commandée

- Colonnes : Article (nom + prix unitaire HT en petit) · Commandé · Parti · Effet HT · action.
- **Parti** est un stepper : min 0, max `ordered`. Le « + » est désactivé à `ordered`, le « − » à 0.
- Ligne **inchangée** (`delivered === ordered` et pas de remplacement) : nom en `text-secondary`, effet « — » en `text-faded`.
- Ligne **modifiée** : nom en 600, stepper bordé de l'accent si la quantité diffère.
- **Effet HT** : montant signé de la ligne (venant du serveur), `warning-text` si négatif, `success-text` si positif, avec le signe « − » typographique (U+2212).
- Action en bout de ligne : bouton icône « remplacé » (deux flèches opposées), `aria-label="Remplacé par un autre article"`, couleur `text-muted`, accent au survol. **Pas de lien texte « Remplacé » sur chaque ligne.**
- Sous une ligne modifiée seulement : lien discret « Motif différent pour cette ligne ». Une fois choisi : « Motif propre [sélecteur] · Utiliser le motif commun ». Une seule ligne de texte, jamais de répétition du motif commun.

### Remplacement

Le clic sur l'icône déplie le bloc sous la ligne (et masque l'icône). Valeurs initiales : premier article du catalogue, `substituteQty = delivered`, `originalKept = false`, `missingQty = delivered`, `pricing = 'original'`.

Ordre des questions dans le bloc :

1. **Livré à la place** : [sélecteur d'article] + stepper `substituteQty`, aligné sur la colonne Parti.
2. **« Les {originaux} commandés sont-ils chez le client ? »** : deux cartes de choix.
   - « Non, il en manquait » / « ou ils ont été repris : ils ne sont plus facturés »
   - « Oui, le client les garde » / « les deux articles sont facturés »
3. Seulement si **Non** :
   - « {Originaux} manquants » + stepper `missingQty` (1..delivered), aligné sur la colonne Parti.
   - **« À quel prix facturer les {n} {remplaçants} ? »** : deux cartes de choix dont le titre est le montant total :
     - « {missingQty × prix original} » / « ce que coûtaient les {originaux} : le client paie pareil »
     - « {substituteQty × prix remplaçant} » / « au prix des {remplaçants}, {prix} pièce »
4. **Détail chiffré** (petit, filets fins) :
   - Gardés : « {n} {remplaçants} en plus des {originaux} » → +montant
   - Non gardés : « {missingQty} {originaux} non facturés » → −montant, puis « {n} {remplaçants} à {prix} » ou « …, au prix des {originaux} » → +montant
5. Lien « Ce n'était pas un remplacement » : referme le bloc et supprime le remplacement.

**Colonne Parti d'une ligne remplacée non gardée** : elle n'affiche plus de stepper, mais la quantité réellement facturée `delivered − missingQty` en 600 et, dessous, « {missingQty} remplacés ». Le chiffre de la ligne doit toujours dire la même chose que le bloc.

### Livré en plus

- Une ligne = [sélecteur d'article] · Commandé « 0 » · stepper qté (min 1) · effet (+) · bouton corbeille `aria-label="Retirer cet article"`.
- Bouton « + Ajouter un article » sous la section, et le même dans la barre du haut : ajoute une ligne et fait défiler jusqu'à la section.

### Motif

- **Raison** : sélecteur obligatoire, valeur vide par défaut « Choisir une raison », options groupées (`<optgroup>`) :
  - Qualité : Qualité non conforme, retiré avant départ · Refusé par le client à la livraison (qualité) · Abîmé pendant le transport
  - Production : Fournée incomplète
  - Préparation : Manque non déclaré au départ · Erreur de préparation
  - Saisie : Article remplacé non saisi · Article en plus non saisi
  - Autre : Autre
- **Précision, facultative** : champ texte, 400 caractères max.
- Les codes des motifs sont à aligner sur l'existant côté serveur. Les motifs qualité sont distincts pour pouvoir, plus tard, alimenter un suivi qualité par article.

### Recherche

- Champ « Rechercher un article du bon », insensible à la casse et aux accents.
- Résultats en liste déroulante :
  - articles **du bon** : nom (partie trouvée en 600) + « Commandé {o} · parti {d}[ · remplacé] ». Choisir → vide la recherche, désactive « modifiées seulement », fait défiler jusqu'à la ligne (centrée) et la surligne en `primary-surface` pendant 1,8 s ;
  - articles **du catalogue absents du bon** : nom + « + Ajouter en plus » en accent. Choisir → ajoute une ligne « livré en plus » et fait défiler jusqu'à la section ;
  - aucun résultat : « Aucun article ne correspond. »
- Clavier : ↓/↑ parcourent, Entrée choisit, Échap vide. Motif ARIA combobox (`role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`, options `role="option"`).

### « Lignes modifiées seulement »

Case à cocher dans la barre. Cochée : seules les lignes modifiées s'affichent, suivies de « {n} lignes sans changement masquées · Tout afficher ».

## 5. Montants

- **Tout est HT**, comme la fiche commande. Aucune mention TTC dans ce dialogue.
- **Tous les montants viennent du serveur** (remises client, prix à la date de commande, arrondis). Le client envoie le brouillon et reçoit un aperçu.
- Contrat proposé (à adapter à l'API existante) :

```http
PUT  /orders/{id}/delivery-notes/{bl}/review-draft          ← ReviewDraft (enregistrement auto)
POST /orders/{id}/delivery-notes/{bl}/review-draft/preview  ← ReviewDraft
     → { before, after, diff,
         lines:   [{ productId, effect, ledger: [{ label, amount }] }],
         extras:  [{ index, effect }],
         changes: [{ label, amount }] }
POST /orders/{id}/delivery-notes/{bl}/review-draft/validate
DELETE /orders/{id}/delivery-notes/{bl}/review-draft
```

- Appeler `preview` après chaque modification (anti-rebond ~250 ms). Pendant l'attente, garder les anciens montants affichés (pas de spinner sur les chiffres).
- Règles de calcul, pour les tests serveur et la démo :
  - écart de quantité : `(delivered − ordered) × prix`
  - remplacement gardé : `+ substituteQty × prix remplaçant`
  - remplacement non gardé : `− missingQty × prix original` puis
    `+ missingQty × prix original` (pricing `original`) ou `+ substituteQty × prix remplaçant` (pricing `substitute`)
  - en plus : `+ qty × prix`

## 6. Synthèse « Ce que paiera le client »

Colonne de droite, fond `surface-raised`, filet gauche.

- Titre « Ce que paiera le client », sous-titre « Montants HT, sur la facture de {mois} ».
- Avant (secondaire) · **Après** (24 px, 600) · Écart (signé, coloré, 600). Filet.
- Une ligne par changement, 12 px : libellé à gauche, montant signé à droite. Exemples :
  « Croissant · 31 au lieu de 35 −1,36 € », « 10 pains au chocolat → 25 baguettes tradition +22,45 € », « En plus · 2 chaussons aux pommes +1,90 € ».
- **Aucune note technique** (remises rejouées, date de prix, TTC…) : seulement des chiffres.
- Quand « Après » change, bref surlignage de la valeur (`primary-surface` → transparent, 0,9 s, désactivé si `prefers-reduced-motion`).
- Pied fixe : si pas de motif, « Choisissez un motif pour valider. » (« motif » est un lien vers le champ) ; bouton « Valider la correction » pleine largeur, désactivé tant qu'il n'y a pas de motif **ou** pas de changement ; « Le bon repasse au pointage, puis part en facturation. » ; lien « Abandonner le brouillon ».
- Zone `aria-live="polite"`.

## 7. États

| État                    | Affichage                                                                                                                                                                                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Enregistrement en cours | En-tête : « Enregistrement… »                                                                                                                                                                                                                               |
| Enregistré              | En-tête : « Brouillon enregistré à HH:MM »                                                                                                                                                                                                                  |
| Échec d'enregistrement  | En-tête, `warning-text` : « Brouillon non enregistré · Réessayer » (`role="alert"`)                                                                                                                                                                         |
| Abandon demandé         | Encart dans le pied : « Abandonner les changements ? Le bon revient à son état d'origine. » + [Abandonner] [Garder]                                                                                                                                         |
| Validé                  | Le corps est remplacé par une confirmation : icône, « Correction validée », « Le bon {BL} repasse au pointage, puis part sur la facture de {mois}. », mini-tableau Avant / Après / Écart, bouton « Revenir à la saisie » (ou fermeture, selon le flux réel) |
| Aucun changement        | Synthèse : « Aucun changement pour l'instant. », Valider désactivé                                                                                                                                                                                          |

**Fermeture : uniquement par la croix.** Pas de clic à l'extérieur, pas d'Échap. Le brouillon s'enregistre au fil de l'eau, donc fermer ne perd rien.

## 8. Responsive

| Largeur du viewport                 | Comportement                                                                                                                                                                                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| > 920 px (ordinateur, iPad paysage) | Deux colonnes, synthèse à droite (340 px).                                                                                                                                                                                                         |
| ≤ 920 px (iPad portrait)            | Une colonne. La synthèse devient une **barre fixée en bas** du dialogue : « Le client paiera {après} {écart} Voir le détail » + bouton « Valider ». « Voir le détail » déplie au-dessus de la barre la liste des changements et le lien d'abandon. |
| ≤ 620 px (mobile)                   | Dialogue plein écran, sans coins arrondis. Colonne « Commandé » masquée. Cartes de choix empilées. Barre du haut repliée sur plusieurs lignes.                                                                                                     |

## 9. Accessibilité

- Cartes de choix : `role="radiogroup"` avec `aria-labelledby` sur la question ; chaque carte `role="radio"`, `aria-checked`, tabindex itinérant (0 sur la sélectionnée, −1 sur les autres), flèches pour changer.
- Tous les boutons icônes ont un `aria-label`. Cibles d'au moins 36 px dans le tableau, 44 px pour les boutons principaux.
- Focus visible : contour 2 px accent, décalage 1 px.
- Contrastes : textes secondaires `slate-650` (7:1), montants négatifs `amber-700` (4,8:1), positifs `green-700` (6:1).
- Les couleurs des montants sont doublées par le signe (+ / −), jamais la couleur seule.

## 10. Jetons (maquette → fold navi)

| Maquette  | Jeton                                       |
| --------- | ------------------------------------------- |
| `#1a1d23` | `--fold-color-text`                         |
| `#4a5468` | `--fold-color-text-secondary`               |
| `#5f6b7a` | `--fold-color-text-muted`                   |
| `#7b8496` | `--fold-color-text-faded`                   |
| `#ffffff` | `--fold-color-surface-card`                 |
| `#fafbfc` | `--fold-color-surface-sunken` / `raised`    |
| `#f3f5f8` | `--fold-color-surface-hover`                |
| `#e6e9ef` | `--fold-color-border-subtle`                |
| `#d3d8e2` | `--fold-color-border-field`                 |
| `#2643aa` | `--fold-color-primary-text` (accent unique) |
| `#eef2fc` | `--fold-color-primary-surface`              |
| `#8f6508` | `--fold-color-warning-text`                 |
| `#146b48` | `--fold-color-success-text`                 |

Typographie : `--fold-font-sans`, tailles `--fold-text-sm` (12), `--fold-text-base` (14), `--fold-text-lg` (16), `--fold-text-xl` (20), `--fold-text-2xl` (24). Rayons navi : 4 / 6 / 8 px.

## 11. Critères d'acceptation

- [ ] Le libellé « Parti » n'apparaît qu'une fois, en en-tête de colonne.
- [ ] Aucun lien texte « Remplacé » répété ; une icône discrète par ligne.
- [ ] Le bloc de remplacement suit l'ordre : remplaçant → originaux chez le client ? → (manquants + prix) → détail chiffré.
- [ ] Une ligne remplacée non gardée affiche dans « Parti » la quantité facturée et « {n} remplacés ».
- [ ] La synthèse ne contient que des montants HT, sans note technique.
- [ ] Un seul motif commun ; motif propre optionnel par ligne, sur une seule ligne de texte.
- [ ] Valider est désactivé sans motif ou sans changement, avec l'explication visible.
- [ ] La recherche mène à la ligne et la surligne ; un article hors bon s'ajoute « en plus ».
- [ ] Sous 920 px la synthèse est une barre en bas ; sous 620 px le dialogue est plein écran.
- [ ] Fermeture par la croix seule ; le brouillon survit à la fermeture.
- [ ] Navigation complète au clavier (recherche, steppers, cartes de choix, validation).
- [ ] Aucune couleur en dur dans le code : uniquement des jetons fold.
