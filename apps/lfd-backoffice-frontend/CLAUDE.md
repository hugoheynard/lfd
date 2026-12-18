# lfd-backoffice-frontend — conventions

Back-office **staff** de La Folie Coffee : comptes clients, commercial,
commandes, réglages. Même stack que `lfc-ecommerce-frontend` (Angular 22
zoneless, signals, fold-ng, Vitest), et **les mêmes conventions** :

👉 [`../lfc-ecommerce-frontend/CLAUDE.md`](../lfc-ecommerce-frontend/CLAUDE.md)
est la source de vérité — un dossier par composant, fold d'abord, tokens fold
uniquement, zéro CSS morte, un composant ne pose jamais sa marge, toute page
routée dans un `fold-page-layout`.

Ce fichier ne répète pas ces règles. Il ne porte que ce qui est **propre au
back-office**.

## Travailler fold et l'app en même temps

Le catalogue épingle `fold-ng` à une version **publiée**. Tant qu'on dessine à
deux mains — un créneau dans le design system, son usage ici — chaque essai
coûterait un cycle `release → npm → catalog → install`, soit plusieurs minutes
et une version mineure brûlée pour un pixel.

```bash
node dev-toolbox/fold-local.mjs on      # construit fold-ng du disque et le branche
node dev-toolbox/fold-local.mjs sync    # après chaque modif de fold
node dev-toolbox/fold-local.mjs off     # retour à la version du catalogue
node dev-toolbox/fold-local.mjs status  # qui est branché, sur quoi
```

Trois choses à savoir, et elles comptent :

- **Rien n'est écrit dans un fichier suivi** — ni `package.json`, ni
  `pnpm-workspace.yaml`, ni le lockfile. Le seul état modifié vit dans
  `node_modules/`, donc la bidouille ne peut pas fuir en CI. Un `override`
  aurait été plus « propre » et c'est exactement le danger : il se commite, et la
  CI construirait alors contre un chemin qui n'existe que sur une machine.
- **Un `pnpm install` la balaie.** C'est le prix de la ligne précédente ;
  `status` le rappelle.
- **Redémarrer le serveur de dev** après `on` comme après `sync` : le pré-bundle
  Vite est jeté, pas rechargé à chaud.

**Avant de livrer, `off`** — puis la vraie release fold, la montée du catalogue,
et on vérifie que l'app construit contre le paquet publié. Ce que le pont permet,
c'est d'itérer, pas de se dispenser de publier.

## Les états d'une vue passent TOUS par fold

Rappel explicite parce que c'est la règle la plus souvent enfreinte ici — le
détail et le tableau des quatre cas sont dans le fichier ci-dessus. En résumé :
`fold-loading` pour le chargement, `fold-empty-state` (`tone="alert"`) pour
l'erreur, `fold-empty-state` pour le vide, `fold-callout` pour un échec partiel
qui laisse le contenu à l'écran. **Jamais** un `<p class="state">Chargement…</p>`
ni un `<div>` d'erreur maison, et **aucun nouvel état inventé**.

Balayage fait le 2026-08-14 : les onze écrans qui bricolaient encore le leur ont
été alignés, et le CSS correspondant supprimé. Toute réapparition est une
régression.

## L'état côté front : promesses, stores à signaux, et le vide qui ment

Repris le 2026-10-05 de l'ancien document « architecture de l'état front »
(retiré ce jour-là ; il reste dans l'historique git), dont seules les règles
valaient encore.

- **Transport en `Promise` (`firstValueFrom`), état dans un store à `signal`,
  écran qui lit le signal.** Un appel HTTP émet une fois puis complète : un
  `subscribe()` y demanderait une désinscription pour rien. La réactivité vit
  dans le store — une mutation fait `await this.reload()`, et tout écran qui lit
  le signal se recompose. Aucun composant ne fait `subscribe()`. `toSignal` est
  réservé aux **vrais** flux, qui émettent plusieurs fois (l'état Auth0).
- **Le vide qui ment.** Une liste vide parce que le serveur n'a pas répondu ne
  doit jamais afficher « Aucun élément — créez-en un » : on inviterait à
  recréer ce qui existe. `ListLoadState` retient la raison ; l'état vide la lit
  (`loadError() !== null` → `fold-empty-state` `tone="alert"`, cf. section
  précédente).
- **L'échec est relancé, pas absorbé.** Une mutation qui recharge derrière elle
  doit voir le refus ; seul le chargement automatique du démarrage l'absorbe,
  sciemment.
- **Rien n'est appliqué en cas d'échec** : la liste garde ce qu'elle avait.
- **Une liste tenue par un store n'a pas d'état « chargement »** : elle part
  vide et se remplit, et une bannière sur un appel de 40 ms clignoterait pour
  rien. Seul l'échec change le sens de la page. (`fold-loading` reste la règle
  pour un écran qui attend sa donnée avant de pouvoir s'afficher.)
- **`httpResource`** n'est utilisé nulle part (vérifié le 2026-10-05). Il vaut
  pour un écran de détail piloté par un paramètre de route ; il ne remplace pas
  les stores, qui doivent se rejouer après une mutation faite ailleurs.

## Zéro `<select>` natif, zéro carte maison

Deux autres règles du fichier ci-dessus, rappelées parce qu'elles viennent
d'être appliquées ici : le contrôle de choix est **`fold-listbox`** (API
`[options]`, libellé **visible**), et une carte est **`fold-card`** +
**`fold-element-title`** — jamais un `<article>` stylé à la main.

Balayage fait le 2026-08-14 : plus aucun `<select>` dans l'app (les quatre
derniers étaient dans Croissance), et cette page ne dessine plus ni carte, ni
en-tête, ni pastille de portée, ni encadré d'aparté.

## Une page, ou un panneau ? (2026-09-16)

La règle **« Saisir »** du fichier ci-dessus — toute saisie dans un panneau
fold, pas de panneau de détail intermédiaire — a été décidée le 2026-09-14 pour
la **boutique** (commit `6902e7a8`, `feat(boutique)`), où ce qu'on saisit tient
en un formulaire : une adresse, un RIB, une identité.

Le back-office a des objets qui n'y tiennent pas, et il leur ouvre une **page
de détail** avec `fold-back-link` : entités juridiques, fiche produit, fiche
catégorie, rendez-vous, révisions. Le critère n'est pas le type d'objet, c'est
le **nombre de sujets** :

|                | Panneau                                         | Page de détail                                                        |
| -------------- | ----------------------------------------------- | --------------------------------------------------------------------- |
| Ce qu'on règle | un sujet, lu de haut en bas                     | plusieurs, dont on va droit à un seul                                 |
| Ce qu'on garde | la liste visible derrière                       | une adresse partageable, un retour nommé                              |
| La forme       | `fold-panel-*`, pied avec Annuler / Enregistrer | `fold-page-layout`, une `fold-card` par sujet, actions dans l'en-tête |

Le **point de retrait** a basculé le 2026-09-16 pour cette raison : il porte
l'adresse, le rang par défaut, les heures, la réduction, ses clientèles et sa
suppression — et recevra les créneaux publics, leurs badges, leurs capacités et
les fermetures datées
([`les-creneaux-de-retrait-public.md`](../../documentation/commandes/passation/les-creneaux-de-retrait-public.md)).

⚠️ Ce qui ne change pas en basculant : **supprimer reste une `fold-danger-zone`**
(`appearance="section"`), et ses mots de confirmation viennent du fournisseur
global d'`app.config.ts` — sans lui, fold les dirait en anglais.

## Deux arbres de navigation (dette connue)

Une entrée de menu doit être ajoutée **deux fois** : au rail `fold-menu-item`
_et_ aux tuiles `fold-nav-launcher` (le menu mobile). Les deux ne partagent pas
leur modèle. (Les tuiles ont désormais un `badge`, comme le rail — vérifié dans
`node_modules/fold-ng/types/fold-ng.d.ts` le 2026-09-15 ; cette ligne disait le contraire.) Une entrée ajoutée d'un seul
côté est invisible sur l'autre — c'est arrivé pour « Accès à remettre ».
L'unification est un chantier fold, pas applicatif.

## Surfaces admin

Les contrôleurs backend consommés ici sont marqués `@AdminSurface(...)` et
vivent sous `/admin`. Le mur staff n'est pas encore appliqué route par route
(cf. `documentation/todos/`) — ne pas supposer qu'une route admin est
autorisée par le simple fait d'exister.
