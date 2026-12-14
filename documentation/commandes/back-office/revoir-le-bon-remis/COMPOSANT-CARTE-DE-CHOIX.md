# Nouveau composant fold : carte de choix

Bouton radio sur deux lignes, pour les choix dont l'option a besoin d'une **conséquence** pour être comprise (« Oui, le client les garde » / « les deux articles sont facturés »). fold n'en a pas aujourd'hui. Le sélecteur segmenté actuel est trop petit et ne dit pas ce que chaque option implique.

Référence visuelle : `maquette/Carte-de-choix.dc.html`.

## API proposée

```html
<fold-choice-group
  [(value)]="kept"
  label="Les pains au chocolat commandés sont-ils chez le client ?"
>
  <fold-choice-card
    value="gone"
    title="Non, il en manquait"
    description="ou ils ont été repris : ils ne sont plus facturés"
  />
  <fold-choice-card
    value="kept"
    title="Oui, le client les garde"
    description="les deux articles sont facturés"
  />
</fold-choice-group>
```

- `fold-choice-group` : `value` (two-way binding), `label` ou `labelledBy`, `columns` (défaut 2, une colonne sous 620 px), `disabled`. Compatible `ControlValueAccessor` (formulaires réactifs).
- `fold-choice-card` : `value`, `title`, `description` (facultative), `disabled`. Slot pour un titre riche (ex. montant en chiffres tabulaires).

## Anatomie

- Carte : bordure 1 px `border-field`, rayon `radius-md` (6 px), fond `surface-card`, marge interne 12 × 14 px, hauteur minimale 48 px.
- Pastille 16 px à gauche, alignée sur la première ligne.
- Titre : `text-base` (14), 600, `text`.
- Conséquence : `text-sm` (12), 400, `text-secondary`.
- Espacement entre cartes : 8 px.

## États

| État          | Rendu                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------- |
| Repos         | Bordure `border-field`, pastille contour 1,5 px `text-faded`                                  |
| Survol        | Bordure plus foncée                                                                           |
| Sélectionnée  | Bordure `primary` + ombre interne 1 px `primary` ; pastille pleine (anneau de 5 px `primary`) |
| Focus clavier | Contour 2 px `primary`, décalage 1 px                                                         |
| Désactivée    | Opacité du texte réduite, curseur interdit                                                    |

## Accessibilité

- Groupe `role="radiogroup"` + `aria-labelledby` ; carte `role="radio"` + `aria-checked`.
- Tabindex itinérant : seule la carte sélectionnée est dans l'ordre de tabulation.
- Flèches ←/→/↑/↓ : changent la sélection et déplacent le focus. Espace : sélectionne.
- Toujours une carte sélectionnée dans le groupe.
