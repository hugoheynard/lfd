# L'habillage du site de Folie Events

> 📝 **Plan, 2027-01-01. Les lots H1 (fold 0.43.0), H2 (le thème, les polices, le ton, le nom) H3 (la soirée, l'achat, le billet) H4 (la couleur d'une soirée, le prix suivant) et H5 (l'accueil) sont bâtis ; le site n'est toujours pas en ligne.** Il dit comment le site public prend le design « l'affiche est
> le billet », en gardant fold et en l'améliorant là où il manque quelque chose. Le design vient d'un
> export du 24 décembre 2026 (captures, couleurs, textes FR et EN). En cas de conflit,
> [`concept.md`](concept.md) l'emporte sur la maquette.

# Partie 1 — L'explication simple

**Chaque soirée est une affiche ; sous l'affiche, un talon de billet** porte le lieu, le prix et le
bouton. Cette forme revient sur l'accueil, à l'achat et sur le billet reçu.

```mermaid
flowchart LR
  F["fold-ng<br/>un thème de plus,<br/>la carte-billet,<br/>de grands titres"] --> S["Site public<br/>soirée, achat, billet"]
  A["API<br/>la couleur d'une soirée,<br/>le prix suivant"] --> S
  S --> H["Accueil"]
  H --> E["Anglais"]
```

**Décidé par Hugo le 2027-01-01 :**

1. **On garde fold, et on l'améliore.** Ce qui manque se corrige dans fold, pas à côté.
2. **Le site tutoie.**
3. **Le nom est « Folie Events »**, au pluriel. La maquette l'écrit au singulier : on ne la suit pas.

**Reste à trancher :**

| #   | Question                                     | Proposition                                                                           |
| --- | -------------------------------------------- | ------------------------------------------------------------------------------------- |
| 1   | Les e-mails des billets tutoient-ils aussi ? | **Oui**, sinon on change de ton entre le site et l'e-mail. Les textes légaux, **non** |
| 2   | Les affiches portent-elles déjà leur titre ? | Si oui, le site ne l'écrit pas dessus : il paraîtrait deux fois                       |
| 3   | Qui choisit la couleur d'une soirée ?        | La communication, sur le thème ; l'événement peut la changer                          |

# Partie 2 — La technique

## 1. Ce qui existe, ouvert le 2027-01-01

| Fait                                                                                                                | Où                                     | Conséquence                                                                           |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------- |
| Le site est sur le thème `poster`                                                                                   | `src/index.html`                       | bâti (H2)                                                                             |
| fold livre cinq thèmes ; un sixième est un bloc `[data-theme]` et ses couleurs, et un test refuse un bloc incomplet | fold-ng, guide et couleurs             | le contraste est éprouvé par les tests de fold                                        |
| Un thème change couleurs, rayons et ombres, **jamais** la police ni les tailles                                     | fold-ng, échelles                      | les polices se posent sur le `:root` du site                                          |
| Le bouton a des réglages de voix : police, graisse, hauteur minimale, coin                                          | fold-ng, bouton                        | le bouton de la maquette s'obtient sans le réécrire                                   |
| L'échelle de texte de fold s'arrête à 24 px ; aucun jeton pour une police de titre                                  | fold-ng, échelles                      | la maquette va de 44 à 84 px : à ajouter                                              |
| `fold-number-input` a déjà ses `−` et `+` à l'extérieur, et la page de soirée s'en sert                             | `event-page.html`                      | pas de compteur à bâtir                                                               |
| La politique de contenu n'admet de police que du site lui-même (`default-src 'self'`)                               | `content-policy.ts`                    | **pas de Google Fonts** : les deux polices s'hébergent avec le site                   |
| Aucun prix ni nombre de places dans le HTML rendu                                                                   | [`plan-front.md`](plan-front.md)       | le prix d'une carte d'accueil se lit dans le navigateur                               |
| L'API liste les soirées à venir : adresse, titre, affiche, date, lieu. Ni prix, ni couleur, ni catégorie            | `public-event.views.ts`                | l'accueil a sa source, à compléter                                                    |
| Le rendu ne peut demander qu'une page et la liste des adresses                                                      | `published-event-pages.ts`             | une troisième lecture, pour l'accueil                                                 |
| L'API donne le prix du moment et les places à ce prix, pas le prix passé ni le suivant                              | `public-event.ts`                      | un champ de plus pour « ensuite 35 € »                                                |
| Le navigateur garde une sélection **par soirée**                                                                    | `kept-selections.ts`                   | « Ma sélection » sur plusieurs soirées est un lot à part                              |
| Le site n'affiche que `title.fr` et `text.fr` ; l'anglais se saisit déjà pour une soirée                            | `event-page.html`, `localized-text.ts` | l'anglais est un travail du site, pas de l'API                                        |
| Le site tutoie, sauf une tablée entière                                                                             | `trial/wording.test.mjs`               | un test le tient ; **les refus écrits par l'API vouvoient encore**, à reprendre en H7 |

## 2. Ce qui va dans fold

| Ajout                    | Pourquoi dans fold                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| **Un thème `poster`**    | fond glacier, encre noire, cartes blanches, coins de 22 px, aucune ombre ; sans nom de marque           |
| **Des tailles de titre** | trois pas au-dessus de 24 px, fluides, et un jeton de police de titre qui vaut `inherit` par défaut     |
| **`fold-ticket`**        | affiche, perforation, encoches, talon ; en hauteur et en largeur. Accueil, achat et billet la partagent |
| **Un bouton `xl`**       | la taille de texte d'un bouton appartient à ses tailles : `lg` s'arrête à 16 px, la maquette va à 19    |

- 🔴 **Additif seulement.** Les autres applications lisent fold : aucune valeur existante ne change.
- L'encoche prend la couleur du **fond posé derrière** : elle se découpe par un masque. Un rond peint
  serait faux sur le fond bleu du billet reçu.
- La couleur d'une soirée est une **donnée** : elle passe en variable à `fold-ticket`, et l'encre se
  calcule avec `foldReadableInk`, à l'intérieur du composant. Personne ne choisit un texte illisible.
- **L'image se pose sous le titre**, pas derrière : aucune affiche ne peut le rendre illisible.
  `artPlacement="behind"` la met derrière, pour une affiche dessinée avec la place du titre.
- Couché, le billet se redresse sous 420 px de large.
- Le jaune vif de la maquette ne sert qu'en teinte de fond : en contour sur le fond glacier, il mesure
  1,2:1 et ne se voit pas.
- Chaque ajout a sa page de galerie et ses tests ; fold se publie, puis le catalogue pnpm monte d'une
  ligne.

## 3. Ce qui reste dans le site

- Les fichiers des polices Anybody (avec son axe de largeur) et Figtree, réduits au latin, et leur
  poids mesuré : l'objectif d'affichage de `plan-front.md` (2,5 s sur mobile) tient ou la police cède.
- Une police de secours à la largeur d'Anybody : les titres se coupent au même endroit avant et après
  son arrivée, et la page ne bouge pas.
- Le compte à rebours en pastille, l'en-tête ; pas de barre de paliers, une phrase la remplace.
- L'achat ne montre pas l'affiche : réduite à une bande, elle serait coupée.
- Un billet annulé, donné ou vendu perd sa couleur, pour ne pas être tendu à la porte.
- Le mouvement du billet à l'arrivée, coupé sous `prefers-reduced-motion`.

### La couleur d'une soirée

La communication la choisit **sur le thème** ; une soirée peut avoir la sienne. Le thème se lit **en
direct** : changer sa couleur change celle de toutes ses soirées, dates récurrentes comprises. L'affiche et
le texte, eux, restent recopiés. Donner sa couleur à une date ne la détache pas de son événement
récurrent, et celui-ci ne la lui reprend pas. Le billet reçu prend la couleur d'aujourd'hui.

Le prix suivant ne s'annonce que s'il dépend du **nombre de billets** : « Encore 43 à ce prix, ensuite
35 € ». Un prix qui changera à une date reste tu.

Revenir en arrière : le code d'abord, sans toucher la base, où l'ancien tourne ; les colonnes ensuite.

### L'accueil

La prochaine soirée en grand, les neuf suivantes en billets, le reste sur demande, puis les questions. Le
rendu lit la liste (`upcoming`, une minute de fraîcheur, une heure de secours) ; **les prix se lisent dans le
navigateur, en un seul appel** pour toutes les cartes (`/folie-event/public/event-sales`). S'ils ne
viennent pas, chaque billet mène quand même à sa soirée. Programme vide et programme illisible ne se
disent pas pareil ; le second répond 503.

Restent, pour ouvrir le site (`plan-mise-en-ligne.md`, étape 3) : l'anti-robots, `robots.txt` et le plan du
site.

## 4. Où l'on ne suit pas la maquette

| La maquette                                                                              | Le site                                                          |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Payer sans accepter de conditions                                                        | la case des conditions de vente reste, avant de payer            |
| Pas de facturation                                                                       | elle reste, et dépliée : l'adresse est obligatoire               |
| Apple Pay et Google Pay en boutons à nous                                                | affichés par Stripe, quand le téléphone les propose              |
| « Remboursé en entier, frais compris »                                                   | à faire relire avec les conditions de vente avant d'être écrit   |
| Folie Pass, Folie à la carte                                                             | absents : V2                                                     |
| Aucun dessin : erreurs, attente, plan de table, allergies, billet donné, vendu ou annulé | ces écrans existent et prennent le thème, sans composition neuve |

## 5. Les lots

| Lot | Contenu                                                                                                                       | Dépend de |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | --------- |
| H1  | ✅ fold : thème, tailles de titre, `fold-ticket`, bouton `xl` ; publiés en 0.43.0 le 2027-01-01                               | rien      |
| H2  | ✅ Site : le thème, les polices, le tutoiement, le nom ; **toutes** les pages relues au téléphone                             | H1        |
| H3  | ✅ Site : la page d'une soirée, l'achat, le billet reçu, à la forme de la maquette                                            | H2        |
| H4  | ✅ API : la couleur sur le thème et l'événement (colonnes ajoutées, `null` permis), le prix suivant ; écran de gestion ; site | H3        |
| H5  | ✅ L'accueil : la lecture du rendu, les cartes, les questions fréquentes, le pied de page                                     | H4        |
| H6  | L'anglais : adresses `/en/…`, textes, dates et prix par langue                                                                | H5        |
| H7  | Les e-mails des billets et les refus de l'API au même ton, et les e-mails aux mêmes couleurs                                  | H2        |

Sans couleur choisie, une soirée prend celle du thème `poster` : H3 n'attend pas H4. « Ma sélection » sur
plusieurs soirées et le filtre DJ ou fondue viennent après, s'ils servent encore.

**H5 est aussi la page d'accueil que demande l'étape 3 de**
[`plan-mise-en-ligne.md`](plan-mise-en-ligne.md). Rien ici n'empêche d'ouvrir la porte avant.

**Contrôles de chaque lot du site** : axe sans erreur, `trial/check.mjs` sous Chromium et WebKit, aucun
prix dans le HTML, captures comparées à la maquette à 390 et 1440 px.
