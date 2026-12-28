# Écrire un écran Angular — nos règles

> 🟡 **Règles validées par Hugo le 2026-12-24.** Elles valent pour tout code
> **neuf** des fronts du dépôt. L'existant ne se migre pas d'un bloc : un fichier touché se met
> à la règle. Le § 9 dit ce qu'une porte tient déjà, et ce qui ne repose que sur la relecture.

# Partie 1 — En simple

Dix règles. Le reste du document les explique.

1. **Un dossier par métier**, et deux métiers ne s'importent jamais l'un l'autre.
2. **Une page assemble, un bloc affiche, un service parle à l'API.** Jamais les trois ensemble.
3. **Une donnée a une seule source.** Le reste se calcule avec `computed`.
4. **`effect` ne recopie jamais un signal dans un autre.**
5. **Lire avec `httpResource`, écrire avec `HttpClient`.** Tout est typé par le contrat.
6. **Un écran a quatre états** : chargement, erreur, vide, rempli. Une panne ne s'affiche jamais comme une liste vide.
7. **Le serveur décide** : prix, droits, places. L'écran affiche.
8. **Ce qui change l'écran est dans l'adresse** : onglet, filtre, page.
9. **fold d'abord**, sans couleur ni espacement en dur.
10. **Chaque page se charge à la demande**, et se teste comme on s'en sert.

```mermaid
flowchart TB
  P["Page<br/>assemble, lit l'adresse"] --> B["Blocs<br/>entrées, sorties, rien d'autre"]
  P --> D["Service du métier<br/>lit et écrit"]
  D --> A["API"]
  B --> F["fold-ng"]
```

---

# Partie 2 — La technique

## 1. Ce que nos fronts nous ont appris

Mesuré le 2026-12-24, hors tests. Les deux fronts Folie Event sont sur leur branche.

| Mesure                                          | Boutique | Back-office | Folie Event, site | Folie Event, porte |
| ----------------------------------------------- | -------- | ----------- | ----------------- | ------------------ |
| Composants                                      | 191      | 1 268       | 31                | 9                  |
| Appels à `effect`                               | 139      | 426         | 5                 | 0                  |
| Composants qui injectent `HttpClient`           | 0        | 3           | 0                 | 0                  |
| Paires de dossiers qui s'importent l'un l'autre | 2        | 30          | 0                 | 0                  |

- **Ce qui a tenu** : `HttpClient` hors des composants, les signaux partout, aucun `ngClass`.
- **Ce qui a coûté** : au back-office, les commandes connaissent la comptabilité, qui connaît
  la fiche client, qui connaît les commandes. On ne peut plus en déplacer une seule. Rien ne
  l'interdisait, d'où la règle 1.
- **Ce qui se surveille** : environ six `effect` du back-office sur dix écrivent un signal à
  proximité (comptage de texte, approximatif). C'est souvent un `computed` ou un `linkedSignal`
  qui s'ignore.
- **Ce qui grossit sans bruit** : `product-form-store.ts` compte 2 563 lignes.

## 2. Ranger

```
src/app/
├── shell/       le cadre : menu, en-tête, connexion, routes racines
├── features/    un dossier par métier : venues/, tickets/, refunds/
│   └── venues/
│       ├── venues.routes.ts   ses routes, chargées à la demande
│       ├── data/              ses services et ses fonctions pures
│       ├── venues-page/       une page
│       └── venue-card/        un bloc
├── domain/      ce que plusieurs métiers lisent : le client, la session
└── shared/      ce qui n'a pas de métier : dates, formats, états de chargement
```

| Depuis ↓ vers → | `shell` | `features`           | `domain` | `shared` |
| --------------- | ------- | -------------------- | -------- | -------- |
| **`shell`**     | —       | ses routes seulement | ✓        | ✓        |
| **`features`**  | ✗       | **✗ entre elles**    | ✓        | ✓        |
| **`domain`**    | ✗       | ✗                    | ✓        | ✓        |
| **`shared`**    | ✗       | ✗                    | ✗        | ✓        |

- Deux métiers ont besoin de la même chose ? Elle monte dans `domain/` si elle a un sens
  métier, dans `shared/` sinon. Pour aller chez l'autre, on **navigue**.
- Deux codes qui se ressemblent mais divergeront restent en double.
- Pas de fichier fourre-tout (« utils », « helpers », « common ») : un fichier porte le nom de ce qu'il fait.
- Au-delà d'une vingtaine de dossiers, un métier se coupe en sous-métiers.
- Ce rangement vaut pour une app **neuve**. Une app en place garde ses dossiers, mais n'ajoute
  aucun import croisé.

## 3. Composants

| Rôle        | Il fait                                                   | Il ne fait pas                           |
| ----------- | --------------------------------------------------------- | ---------------------------------------- |
| **Page**    | lit l'adresse, appelle le service, tient les quatre états | de mise en forme fine                    |
| **Bloc**    | `input()`, `output()`, affichage                          | injecter un service de données, naviguer |
| **Service** | lit, écrit, garde l'état partagé                          | connaître un composant                   |

- `input.required()` dès qu'une valeur est nécessaire. `model()` pour un vrai aller-retour.
- `inject()`, pas de paramètre de constructeur.
- `protected` pour ce que seul le gabarit lit ; `readonly` sur `input`, `output` et les signaux.
- **Ne pas écrire `ChangeDetectionStrategy.OnPush`** : c'est le défaut depuis Angular 22.
- L'hôte se règle par `host: {}`, jamais par `@HostListener` ni `@HostBinding`.
- `[class.x]` et `[style.x]`, jamais `ngClass` ni `ngStyle`.
- Pas de calcul dans le gabarit : un `computed` porte un nom et se teste.
- `@for` suit un identifiant, jamais `$index` si la liste peut bouger.
- Pas de `[innerHTML]` ni de `bypassSecurity…` sans une raison écrite au-dessus.
- Fichiers séparés, un dossier par composant ; 300 lignes au plus, 40 par fonction.

## 4. État

```ts
// ❌ deux sources, et un instant où elles se contredisent
readonly total = signal(0);
constructor() {
  effect(() => this.total.set(this.lines().length));
}

// ✅ une source, une dérivée
readonly total = computed(() => this.lines().length);
```

| Besoin                                                          | Outil                                      |
| --------------------------------------------------------------- | ------------------------------------------ |
| Une valeur qui change                                           | `signal`, privé, exposé par `asReadonly()` |
| Une valeur déduite                                              | `computed`                                 |
| Une valeur déduite que la personne peut modifier (un brouillon) | `linkedSignal`                             |
| Agir **dehors** : stockage, caméra, carte, journal              | `effect`, avec `onCleanup`                 |
| Lire ou mesurer le DOM                                          | `afterRenderEffect`, `afterNextRender`     |
| Un vrai flux, qui émet plusieurs fois                           | RxJS, puis `toSignal`                      |

- L'état vit **au plus bas** : dans la page, puis dans un service fourni par la route, et dans
  un service global seulement si plusieurs métiers le lisent.
- Un signal se remplace, il ne se modifie pas sur place : `update((l) => [...l, x])`.
- Pas de bibliothèque d'état.
- Un service global neuf s'écrit `@Service()`. `@Injectable({ providedIn: 'root' })` reste valable.

## 5. Parler à l'API

```ts
readonly venue = httpResource<VenueView>(
  () => `/api/lfd/admin/venues/${encodeURIComponent(this.venueId())}`,
);
```

| Cas                                          | Outil                                                              |
| -------------------------------------------- | ------------------------------------------------------------------ |
| Un écran lit une donnée selon l'adresse      | `httpResource` : il annule et relit seul                           |
| Une liste partagée, relue après une écriture | un service à signaux, `firstValueFrom`, `ListLoadState`            |
| Une écriture                                 | `HttpClient`, dans une méthode qui nomme le geste : `reopenSale()` |

- `httpResource` **n'est encore utilisé nulle part** chez nous : le premier usage sert d'essai.
- ⚠️ Lire `value()` d'un `httpResource` en erreur **lève**. Toujours passer par `hasValue()`.
- Jamais de `POST` dans un `httpResource` : il annule une demande en cours.
- Aucun `subscribe()` dans un composant.
- Après une écriture, on **relit**. L'écran ne devine pas ce que le serveur a décidé.
- Un geste qui ne doit pas se jouer deux fois porte une clé
  ([l'idempotence](../ops/l-idempotence-des-ecritures.md)).
- Un refus du serveur s'affiche avec ses mots, et ce qui a été saisi reste.
- Montants en centimes, formatés et jamais calculés. Dates à l'heure de Paris.
- Cacher un bouton n'est pas une sécurité : l'API refuse de son côté.

## 6. Les quatre états

L'ordre compte : l'erreur passe avant le vide.

```html
@if (venue.hasValue()) {
<app-venue-card [venue]="venue.value()" />
} @else if (venue.error()) {
<fold-empty-state tone="alert" title="Le lieu n'a pas pu être chargé" />
} @else {
<fold-loading message="Chargement du lieu…" />
}
```

Pour une liste, « rempli » se coupe en deux : des éléments, ou un vrai vide qui dit quoi faire.
Les composants à employer sont dans
[les conventions de la boutique](../../apps/lfc-ecommerce-frontend/CLAUDE.md).

## 7. Routes, formulaires, vitesse, accessibilité

- **Routes** : `loadComponent` ou `loadChildren`, un fichier de routes par métier. Les
  paramètres arrivent en `input()` par `withComponentInputBinding()`. Un filtre, un onglet ou une
  page de liste vit dans l'adresse, pour que « précédent » et le partage marchent.
- **Formulaires neufs** : Signal Forms, publics depuis Angular 22. « Enregistrer » ne s'active
  que si quelque chose a changé. L'API revalide tout.
- **Vitesse** : `@defer` pour le lourd et le hors-écran, jamais pour l'action principale.
  `NgOptimizedImage` pour les images à adresse fixe. Un import de **type** depuis les contrats,
  sans quoi `zod` part dans la page.
- **Accessibilité** : un vrai `button`, un vrai lien, un libellé visible, tout au clavier.
  Jamais la couleur seule. axe à zéro erreur sur un écran neuf.
- **Rendu serveur** (site public) : rien de personnel dans le HTML, `window` seulement après le
  rendu, aucun état dans une variable de module.

## 8. Tester

| Ce qu'on teste                              | Comment                                                     |
| ------------------------------------------- | ----------------------------------------------------------- |
| Un calcul, un tri, une phrase               | une fonction pure dans `data/`, sans Angular                |
| Un service                                  | `provideHttpClientTesting()`, jamais le réseau              |
| Une page                                    | ce que la personne voit et clique, les quatre états compris |
| Un parcours qui touche l'argent ou la porte | Playwright, Chromium et WebKit                              |

- Un spec par composant neuf qui porte de la logique. Un bloc d'affichage pur s'en passe.
- On cherche un rôle ou un texte, pas une classe CSS. On attend `fixture.whenStable()`.
- ⚠️ `tsc` ne lit pas les gabarits : seul le **build AOT** les vérifie. Et un attribut fold
  inconnu passe même le build : il faut **regarder l'écran**.

## 9. Ce qui tient la règle

| Règle                                                                     | Tenue par                                                          |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Appels typés par le contrat                                               | porte `api-types`                                                  |
| Montants jamais calculés                                                  | porte `front-money-reads`                                          |
| Jour à l'heure de Paris                                                   | porte `business-day`                                               |
| Tokens et attributs fold                                                  | portes `fold-tokens`, `fold-typography`, `fold-unknown-attributes` |
| Liens internes vers une route réelle                                      | porte `router-links`                                               |
| Tests sans réseau                                                         | porte `spec-http-offline`                                          |
| Pas de `any`, pas d'échappatoire de type                                  | ESLint, porte `no-type-escapes`                                    |
| Pas de cycle entre dossiers ; aucun import entre métiers sous `features/` | porte `front-domain-imports`, **Folie Event seulement**            |
| **`HttpClient` hors des composants**                                      | 🔴 rien (trois écarts au back-office)                              |
| **Pas de `subscribe()` dans un composant**                                | 🔴 rien                                                            |
| **`effect` qui recopie un signal**                                        | 🔴 rien                                                            |

Les deux premières lignes rouges peuvent devenir des portes, avec l'existant en dette comptée.
La troisième demande une relecture : un script ne distingue pas une copie d'un effet légitime.
Les fronts de Folie Event n'ont pas de dossier `features/` : un écran peut y en assembler un autre, sans
jamais former un cycle. La boutique et le back-office n'entrent pas encore dans cette porte.
⚠️ Une porte nomme ses fronts : une app neuve n'est gardée qu'une fois ajoutée à chacune.

## 10. Les sources

Doc d'Angular 22, lue le 2026-12-24 :
[bonnes pratiques](https://angular.dev/assets/context/best-practices.md),
[guide de style](https://angular.dev/style-guide),
[`effect`](https://angular.dev/guide/signals/effect),
[`httpResource`](https://angular.dev/guide/http/http-resource),
[Signal Forms](https://angular.dev/guide/forms/signals/overview),
[tests](https://angular.dev/guide/testing). `@Service`, `httpResource` et Signal Forms sont
marqués publics dans les types d'Angular 22.1.2 installés ici. Le découpage du § 2, la limite de
300 lignes et les quatre états sont **nos** choix, tirés de nos fronts.
