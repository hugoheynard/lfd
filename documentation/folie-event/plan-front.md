# Folie Event — plan des écrans

> 📝 **Plan, 2026-12-17.** Bâtis au 2026-12-23 : la gestion (FE2) et, en local
> seulement, le site public branché sur la vraie API (§ 9 bis à § 9 quater). Le site n'est ni déployé ni
> relié à la passerelle. Il complète
> [`concept.md`](concept.md), qui dit quoi faire : ici, **comment sont faits les
> écrans**, en Angular. Hugo a demandé « le top absolu des pratiques Angular ».
> Les choix ci-dessous sont des propositions ; les questions ouvertes sont au § 10.
> Contredit par `vitruve` le 2026-12-17 ; ses objections sont traitées dans le texte,
> et ce qui reste à prouver est au § 8.

# Partie 1 — En simple

## 1. Trois applications, parce qu'il y a trois usages

```mermaid
flowchart TB
  C["Le client<br/>sur son téléphone"] --> S["Le site public<br/>rendu par le serveur"]
  P["La porte<br/>parfois sans réseau"] --> D["L'application de scan<br/>installée sur le téléphone"]
  E["L'équipe, la compta"] --> B["Le back-office existant<br/>espace Folie Event"]
  S & D & B --> G["La passerelle"] --> A["L'API<br/>bloc folie-event"]
```

| Application     | Ce qui compte                                     | Forme                                                       |
| --------------- | ------------------------------------------------- | ----------------------------------------------------------- |
| **Site public** | s'ouvrir vite, se partager, se trouver sur Google | Angular avec rendu serveur (SSR), dans un Worker Cloudflare |
| **Scan**        | marcher sans réseau, toute la nuit                | Angular sans SSR, application web installable               |
| **Gestion**     | retrouver les outils de l'équipe                  | un espace de `lfd-backoffice-frontend`, comme la Folie Shop |

Les réunir ferait payer à chacune les contraintes des autres : le client
téléchargerait le scanner, et le mode hors ligne garderait de vieilles pages de vente.

**Aucun Docker** pour ces écrans : ce sont des fichiers, plus un petit programme de
rendu pour le site public.

## 2. Ce que le client doit ressentir

- La page de l'événement s'affiche **tout de suite**, même un soir d'ouverture.
- Le prix et les places sont ceux **du moment**, jamais ceux d'une page gardée.
- Trois écrans : choisir, payer, recevoir. Pas de compte.
- Un réseau qui coupe pendant l'achat ne lui fait rien perdre ni payer deux fois.

---

# Partie 2 — La technique

## 3. Ce qui existe, ouvert le 2026-12-17

| Fait                                                                                                                | Où                                                                        | Conséquence                                                          |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Aucune application en service ne fait de SSR                                                                        | `pnpm-workspace.yaml` (`overrides`), les deux `angular.json`              | tout est à éprouver : c'est l'objet de la maquette (§ 8)             |
| `@angular/ssr` et `platform-server` y figurent seulement en `overrides`                                             | `pnpm-workspace.yaml`                                                     | les ajouter au catalogue et aux dépendances de l'app                 |
| Angular 22.1.2 : `OnPush` est le défaut, l'hydratation incrémentale aussi ; `withIncrementalHydration` est déprécié | types de `@angular/core` et `@angular/platform-browser`                   | ne rien écrire pour les activer                                      |
| Signal Forms et `httpResource` sont publics depuis 22.0                                                             | types de `@angular/forms/signals` et `@angular/common/http`               | on peut s'appuyer dessus                                             |
| fold-ng 0.41.0 s'annonce « SSR-ready »                                                                              | son `package.json`                                                        | annoncé, **pas essayé** : il lit `window` à plusieurs endroits       |
| Le paiement de la boutique passe par Stripe dans la page                                                            | `apps/lfc-ecommerce-frontend/src/app/client/`                             | à reprendre seulement si la banque retenue est Stripe (concept, § 8) |
| Mesure et erreurs des fronts                                                                                        | `packages/front-ops`                                                      | à reprendre ; sa tenue côté serveur est à essayer                    |
| 21 scripts de portes nomment un front **en dur**                                                                    | `dev-toolbox/gates/`, plus les listes `watch` de `lint/lint-backend.json` | 🔴 un front neuf n'est pas gardé tant qu'on ne l'y ajoute pas        |
| Une page publique est déjà composée au bord, anonyme, avec un vrai 404                                              | `apps/lfc-ecommerce-frontend/functions/boutique/article/[sku].ts`         | le précédent à lire avant d'écrire le rendu                          |
| Sentry **garde l'adresse** de la page                                                                               | `strip`, dans `packages/front-ops/src/sentry.ts`                          | un lien secret y partirait : à corriger avant le premier billet      |
| Le registre d'intentions est unique par `(acteur, clé)` et n'a pas d'acteur pour un acheteur sans compte            | `documentation/ops/l-idempotence-des-ecritures.md`, § 2                   | le § 4.2 en définit un                                               |
| L'API compte 300 requêtes par minute et par IP                                                                      | `apps/lfd-api/wrangler.jsonc`, `RATE_LIMITER`                             | trop peu pour un lieu dont tout le public partage un wifi (§ 4.5)    |

## 4. Le site public — `apps/folie-event-public-frontend`

### 4.1 Le rendu, route par route

| Route                                 | Rendu                  | Cache partagé                    |
| ------------------------------------- | ---------------------- | -------------------------------- |
| Accueil, événement, festival          | `RenderMode.Server`    | oui, **60 secondes**, sans purge |
| Mentions, conditions, confidentialité | `RenderMode.Prerender` | oui                              |
| Sélection, paiement                   | `RenderMode.Client`    | **`no-store`**                   |
| Billet, cession, revente d'un billet  | `RenderMode.Client`    | **`no-store`**, `noindex`        |

🔴 **Le rendu serveur est toujours anonyme.** Il ne lit ni cookie, ni jeton, ni code
promo. Une page gardée en cache est la même pour tous : elle ne contient rien qui
dépende de la personne. Un tarif caché ou une invitation se demande depuis le
navigateur, après le chargement.

🔴 **Une page gardée ne porte ni places restantes ni prix dynamique.** Elle porte le
nom, la date, le lieu, l'affiche, les conditions. Le prix et la disponibilité
arrivent par une lecture à part, dans un emplacement de taille réservée. Les données
structurées pour Google suivent la même règle : pas de prix dynamique dedans.

⚠️ **Angular l'y mettrait tout seul.** Une lecture faite pendant le rendu serveur est
recopiée dans le HTML, et le navigateur la reprend sans relire. La lecture du prix et
des places ne part donc **que dans le navigateur**, et un test cherche ces champs dans
le HTML rendu : contrôler les en-têtes ne le verrait pas.

Cette lecture sera la plus appelée un soir d'ouverture. Elle se garde quelques
secondes côté serveur, **une fois pour tous**. Elle informe ; seul le geste qui garde
la place fait foi, et il rend le prix figé.

**La clé de cache est fabriquée, jamais l'adresse reçue** : chemin canonique, langue et
**version du site**. Les paramètres (`utm_…`, `?x=1`) n'y entrent pas, sans quoi chacun
coûterait un rendu et une lecture de la base. La passerelle ne sait normaliser que
deux chemins exacts (`gateway/src/cache-key.ts`) : l'étendre à un chemin qui porte un
identifiant fait partie de FE3. La version dans la clé évite qu'une page gardée demande
les fichiers JavaScript d'un déploiement remplacé.

**Pas de purge en V1.** Soixante secondes de retard sur un texte sont acceptables, et
mettre en pause une vente agit tout de suite, puisque l'API refuse le geste. Purger
demanderait un appel de l'API vers le site, qui créerait un cycle entre les Workers.

Un événement inconnu ou retiré répond un **vrai 404**. Une API en panne rend la
dernière page gardée **de la même version et de moins d'une heure**, sinon un 503 jamais
gardé. La boutique répond 200 dans ce cas parce que son `index.html` reste utile ; ici,
sans l'événement, il n'y a rien à montrer.

### 4.2 L'achat

- **L'écran n'a aucune autorité.** Prix, places, échéance et total viennent de l'API.
  Le compte à rebours part de l'échéance rendue par l'API et de **son** heure, pas de
  l'horloge du téléphone.

> Bâti autrement le 2026-12-23 : le secret est dans `localStorage` et voyage dans un en-tête, pas
> dans un cookie. Le § 9 quater l'emporte sur les deux points qui suivent.

- **L'acheteur sans compte est identifié par sa sélection.** Le navigateur tire un
  secret aléatoire de 128 bits **avant** le premier appel ; l'API n'en garde que
  l'empreinte, unique. Rejouer la création rend la même sélection. Ce secret est ensuite
  l'acteur de chaque geste : jamais un acteur commun à tous les visiteurs.
- **Il vit dans un cookie `HttpOnly`, `Secure`, `SameSite=Lax`**, posé par l'API et
  expirant avec la sélection. Il survit à une redirection bancaire et à un onglet tué.
  Jusqu'à cette réponse, le secret attend dans `sessionStorage`, effacé ensuite.
  ⚠️ Un retour de banque en `POST` ne porterait pas ce cookie : l'adresse de retour doit
  alors rediriger en `GET` avant de lire la sélection.
- **Ne pas payer deux fois se tient en base, pas à l'écran** : une seule tentative de
  paiement vivante par sélection. C'est une exigence posée au plan backend de E4 ;
  aujourd'hui rien ne la tient.
- **« Payé » se lit sur l'API**, jamais sur le retour du prestataire. L'écran de retour
  dit « paiement en cours de confirmation » et relit. Le billet part par e-mail même si
  la page est fermée.
- **Le paiement est derrière une interface du front** : un formulaire dans la page ou
  une redirection vers la banque donnent les mêmes états (en cours, confirmé, refusé,
  expiré). La banque n'étant pas choisie, le parcours ne doit pas en dépendre.
- **Un événement gratuit** saute le paiement.
- **La file d'attente** est un état du parcours : l'API répond « il faut un
  laissez-passer », l'écran montre le rang. Elle arrive au lot E7, mais l'état existe
  dès la sélection.

### 4.3 Les liens secrets

Le lien d'un billet **est** le billet. Le jeton est opaque et vit dans le **fragment**
de l'adresse (`#…`), que le navigateur n'envoie pas au serveur.

- **Il y reste.** L'effacer casserait le rechargement et le favori, au pire moment :
  devant la porte. On accepte donc qu'il figure dans l'historique du téléphone.
- Le billet ouvert est **gardé sur le téléphone** pour s'afficher sans réseau, jusqu'au
  lendemain de la séance. Un billet cédé peut alors encore s'afficher ; la porte le refuse.
- Il voyage vers l'API dans un en-tête, jamais dans une adresse.
- `Referrer-Policy: no-referrer`, et aucun script tiers sur ces pages.
- **Sentry** : retirer le fragment de l'adresse **et** des fils d'Ariane, dans
  `packages/front-ops`. Ce paquet sert deux fronts en service : modification à part,
  testée, avant FE3.
- **Resend** : vérifier que le suivi des clics est coupé ; il peut perdre ou journaliser
  le fragment.

### 4.4 L'hébergement : une seule origine

```mermaid
flowchart LR
  N["Navigateur"] --> G["lfd-gateway<br/>domaine Folie Event"]
  G -->|"/api/…"| A["lfd-api"]
  G -->|"le reste"| W["Worker folie-event-public-frontend<br/>assets + rendu"]
  W -->|"point d'entrée limité :<br/>lire un événement publié"| A
```

La passerelle reçoit le domaine, sert l'API d'abord, puis le site : la forme de
`lafoliecoffee.info` aujourd'hui. On y gagne trois choses :

- **pas de CORS** pour le site, et des cookies de première partie ;
- **la vraie IP du client** sur chaque appel du navigateur ;
- un site **sans adresse publique** à lui, donc pas de seconde porte.

C'est aussi ce qui impose un **Worker avec assets** : un projet Pages ne peut pas être
la cible d'une liaison interne.

🔴 **Le rendu ne repasse pas par la passerelle.** Il arriverait sans IP de client, et
tout le rendu partagerait un compteur ; accepter une IP recopiée ouvrirait le trou que
la passerelle ferme. Le Worker de l'API expose donc un **point d'entrée nommé** qui ne
sait que lire un événement publié et une liste d'événements, sans en-tête relayé. Ce
n'est pas un second chemin public. Son appel jusqu'à Nest, et le compteur qu'il y
consomme, sont à décrire dans le plan backend de E2.

Une liaison se résout à la publication, d'où l'ordre **API, site, passerelle**, sans
cycle.

- **Hôtes autorisés** : Angular refuse en 400 un hôte absent de `allowedHosts`. La
  liste nomme le domaine public et celui d'essai, jamais un joker.
- **Sécurité du contenu** : `autoCsp` ne marche pas avec le SSR (doc Angular), et un
  nonce dans une page gardée serait le même pour tous. À éprouver : des empreintes des
  scripts en ligne.

### 4.5 La limite de débit

Trois cents requêtes par minute et par IP suffisent à une personne, pas à mille
derrière le wifi du lieu ou l'adresse d'un opérateur. Il faut des limites **propres à
Folie Event** avant FE4 : par sélection pour l'acheteur, et
une limite par IP plus haute, réservée aux routes qui n'ont pas encore d'identité. Les
chiffres sortent de l'essai de charge. Pour la porte : `plan-scan.md`, § 5. Ne pas relever la limite de toute l'API.

## 5. L'application de scan — `apps/folie-event-door`

> Le plan du lot, tel que bâti : [`plan-scan.md`](plan-scan.md).

- **Angular sans SSR**, installée sur l'écran d'accueil, avec un service worker à nous pour
  ouvrir sans réseau : celui d'Angular passe seul à la version neuve.
- **Elle est servie par la passerelle sur son propre sous-domaine**, avec l'API sur la
  même origine : ni CORS, ni stockage partagé avec le site public.
- **L'accès est celui d'un appareil, pour une séance.** Un responsable l'ouvre par un QR
  code à usage unique. Il donne **deux droits distincts** :

  | Droit                               | S'éteint                                                                            |
  | ----------------------------------- | ----------------------------------------------------------------------------------- |
  | **scanner** et lire la liste        | à la fin du service, vérifié aussi sans réseau                                      |
  | **déposer** les passages déjà faits | sept jours après ; il n'écrit que pour cet appareil et cette séance, et ne lit rien |

  Sans le second, un renfort dont l'accès expire avant le retour du réseau perdrait ses
  passages. Un passage fait après la fin du service est gardé mais signalé.

- ⚠️ **La limite à dire à l'équipe** : un téléphone sans réseau n'apprend pas qu'on lui a
  retiré son accès. Il s'arrête seul à l'heure de fin, pas avant.
- **IndexedDB** garde la séance chargée et les passages. Un passage est écrit
  **avant** d'afficher le vert : un téléphone qui s'éteint ne le perd pas.
- Chaque passage porte un identifiant créé sur le téléphone ; l'API accepte deux fois
  le même lot sans compter deux entrées.
- **Le stockage du navigateur peut être effacé** sous pression. L'application demande
  un stockage durable (`navigator.storage.persist()`), que Safari accorde selon ses
  propres critères, et **affiche** la réponse. Avant l'ouverture, un écran « prêt »
  contrôle billets chargés, caméra, stockage, heure et batterie.
- **Le téléphone ne garde que le nécessaire** : identifiants de billets, état, nom si
  la recherche par nom est ouverte. Jamais d'e-mail. Tout est effacé à la fin du
  service, **sauf** les passages pas encore reçus par l'API.
- **Aucune mise à jour pendant un service** : une version neuve se télécharge, mais ne
  s'applique que sur un geste, refusé tant qu'une séance est ouverte. Un déploiement ne
  touche donc pas un téléphone en plein scan.
- **Lire le QR code** : l'API native du navigateur est expérimentale et n'est pas
  partout. On embarque un décodeur, chargé avec l'application et non à la demande.
- ⚠️ **La vibration** promise par le concept (§ 4.4) n'est pas disponible dans tous les
  navigateurs courants, et à notre connaissance pas sur iPhone. Le résultat doit se
  comprendre **sans elle** : plein écran, mot, icône et son distincts.

La porte reste **entièrement web** (Hugo, 2026-12-23) : ce que l'essai de nuit montre
(caméra lente, stockage effacé) se corrige dans la page.

## 6. La gestion

Un dossier `apps/lfd-backoffice-frontend/src/app/folie-event/`, route `/folie-event`,
suivant les règles de ce front. Aucun code n'y est partagé avec le site par copie.

## 7. Les règles Angular

| Sujet       | Règle                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| Détection   | zoneless, `OnPush` par défaut, jamais `Eager`                                                                       |
| État        | `signal` et `computed` ; `effect` seulement vers l'extérieur (stockage, caméra) ; pas de bibliothèque d'état        |
| Lecture     | `httpResource`, réponse typée par le contrat ; prix, places et tout ce qui est personnel : **navigateur seulement** |
| Écriture    | `HttpClient`, par une méthode nommée du service de la fonctionnalité                                                |
| RxJS        | pour les vrais flux (annulation, reprises)                                                                          |
| Formulaires | Signal Forms ; l'API revalide tout                                                                                  |
| Découpage   | un dossier par fonctionnalité, une route chargée à la demande, aucun import entre fonctionnalités                   |
| Chargement  | `@defer` sous la ligne de flottaison et pour le paiement ; jamais sur le bouton d'achat                             |
| Navigateur  | `window`, caméra et stockage derrière un service ; `afterNextRender` pour le DOM                                    |
| Serveur     | aucun état dans une variable de module : deux visiteurs le partageraient                                            |
| Images      | `NgOptimizedImage`, dimensions fixées, l'affiche en priorité                                                        |
| Argent      | lu en centimes, formaté, jamais calculé                                                                             |
| Dates       | affichées à l'heure du lieu, rendues identiques par le serveur et le navigateur                                     |
| Composants  | fold-ng d'abord ; un manque se corrige dans fold-ng                                                                 |

**Les contrats** : `packages/folie-event-contracts`, un paquet à part, pour que le site
n'embarque pas les types de la boulangerie. Les écrans ne chargent pas `zod`.

### Ce que la CI refuse

| Contrôle                                                         | Seuil                                                 |
| ---------------------------------------------------------------- | ----------------------------------------------------- |
| Poids du JavaScript de la page événement                         | fixé après la maquette, sur la mesure                 |
| Accessibilité (axe) sur chaque écran                             | zéro erreur                                           |
| Parcours d'achat sous Playwright, Chromium **et** WebKit         | gratuit, payé, refusé, expiré, réseau coupé           |
| Erreur d'hydratation dans la console                             | zéro                                                  |
| Deux visiteurs simultanés, données croisées                      | zéro                                                  |
| `no-store` et cache, route par route                             | conforme au § 4.1                                     |
| Prix, places ou jeton dans le HTML rendu ou dans un envoi Sentry | zéro                                                  |
| Page gardée d'une version, ouverte après un déploiement          | s'hydrate, bouton d'achat actif                       |
| Scan, réseau coupé puis rendu, accès expiré entre-temps          | aucun passage perdu, aucun **envoi** compté deux fois |

**Objectifs en usage réel**, au 75ᵉ centile sur mobile : contenu principal en moins de
2,5 s (LCP), réaction sous 200 ms (INP), décalage sous 0,1 (CLS).

## 8. La maquette d'abord

Une page d'événement fictive, sur un Worker d'essai non référencé, **sans donnée
réelle ni paiement**. Elle ne touche ni à la passerelle ni à l'API de production : un
**second Worker d'essai** joue l'API, avec le même point d'entrée nommé. Elle répond à
six questions :

1. fold-ng se rend-il sur le serveur et s'hydrate-t-il sans erreur ?
2. Angular tourne-t-il dans un Worker, sous la limite d'une seconde au démarrage ?
3. Le cache tient-il, **avec la version dans la clé**, quand on déploie par-dessus ? Il
   est propre à chaque centre de données : combien de rendus en fait-on vraiment ?
4. Quelle politique de sécurité du contenu tient avec ce cache ?
5. Le Worker sert-il ses fichiers quand c'est un autre Worker qui l'appelle ?
6. Combien pèse la page, et en combien de temps s'affiche-t-elle sur un vrai téléphone ?

⚠️ La doc de Cloudflare ne dit pas si ce cache marche sur `workers.dev`. S'il n'y marche
pas, la question 3 demande un sous-domaine d'essai sur une zone que nous avons déjà.

Un **second essai**, séparé, porte sur le scan : un iPhone et un Android, dans le noir,
en mode avion, pendant plusieurs heures.

**Si fold-ng échoue**, on le corrige. **Si Angular échoue dans un Worker**, le repli est
le rendu au build des pages d'événement, refait à chaque publication.

### 8.1 Ce que la maquette a répondu (2026-12-23)

Elle vit dans `apps/folie-event-public-frontend` : le site, et sous `trial/` une passerelle et une API
d'essai. `pnpm --filter folie-event-public-frontend build` puis `trial:check` rejoue l'essai.
**Essayé en local seulement**, dans le moteur de Cloudflare (`wrangler dev`) ; rien n'a été
déployé.

| Question                              | Réponse                                                                                                                                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. fold-ng au serveur                 | **Oui**, pour les quatre composants essayés (carte, bouton, badge, encadré) : rendus dans le HTML, hydratés sans erreur en console sous Chromium. Les champs de saisie et les fenêtres restent à essayer      |
| 2. Angular en Worker                  | **Oui.** 376 Ko compressés, 29 ms de démarrage sur ce poste. `xhr2`, qu'Angular importe et qui demande Node, est remplacé par un module qui refuse. La vraie limite se vérifie au premier déploiement d'essai |
| 3. Cache avec la version              | La règle tient en test (fraîcheur, secours, version, paramètres ignorés). Le nombre de rendus par centre de données **reste à mesurer** en ligne                                                              |
| 4. Politique de contenu               | **L'empreinte de chaque script en ligne**, calculée au rendu et gardée avec la page. Les styles en ligne restent permis                                                                                       |
| 5. Fichiers à travers un autre Worker | **Oui**                                                                                                                                                                                                       |
| 6. Poids et vitesse                   | **100 Ko** compressés au départ, 2 Ko pour la page. Aucun décalage. La vitesse sur un vrai téléphone **reste à mesurer**                                                                                      |

**WebKit**, le moteur de Safari, passe tout l'essai du site (2026-12-23, sur ordinateur).
**Non essayés** : un vrai iPhone ; le scan de nuit.

Le branchement à la vraie API, et ce que l'essai a changé, sont au § 9 bis.

## 9. Les lots

| Lot | Contenu                                                                                                                                                                 | Dépend de |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| FE0 | La maquette et l'essai de scan (§ 8)                                                                                                                                    | rien      |
| FE1 | Les 21 portes, le pre-push, le calcul de périmètre de la CI, axe et les contrats, étendus aux nouvelles applications ; `front-ops` (§ 4.3). **Un vrai lot**, à découper | FE0       |
| FE2 | Gestion : événements, séances, tarifs                                                                                                                                   | E1        |
| FE3 | Site : page événement, inscription gratuite, billet ; passerelle : domaine, liaison, clé de cache                                                                       | E2        |
| FE4 | Scan, accès par appareil ; **bâti le 2026-12-23** (`plan-scan.md`)                                                                                                      | E3        |
| FE5 | Site : sélection, paiement, prix du moment ; mesure du parcours                                                                                                         | E4        |
| FE6 | Gestion : remboursement, annulation, bilan ; site : report                                                                                                              | E5        |
| FE7 | Cession et revente                                                                                                                                                      | E6        |
| FE8 | File d'attente, essai de charge page comprise                                                                                                                           | E7        |
| FE9 | Pass et packages                                                                                                                                                        | E8        |

**FE1 avant tout écran** : une porte qui nomme ses dossiers en dur ignore un dossier
neuf sans rien dire.

**Déploiement** : l'API, puis le site et le scan, puis la passerelle **quand elle
change**. Le site et le scan ont chacun leur workflow et se déploient seuls.

**Ce que ce plan demande au backend**, à reprendre dans les plans de E2 à E4, qui
passeront par `vitruve` : la sélection comme acteur, une seule tentative de paiement
vivante, le point d'entrée de lecture, l'accès par appareil et ses deux droits.

## 9 bis. Le branchement à l'API (lot FE3.0, 2026-12-23)

La page d'une soirée lue sur la vraie API. Sans mise en ligne : ni domaine, ni passerelle, ni
workflow de déploiement dans ce lot. Contredit par `vitruve` le 2026-12-23 ; ses objections
sont dans le texte.

**Trois lectures publiques.** Aucune n'est déployée.

| Lecture                                           | Qui la lit                    | Ce qu'elle porte                                                                                        |
| ------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| `GET public/events/:slug`                         | le Worker du site, au rendu   | la page, **sans prix ni places** : son type n'a pas de champ pour eux                                   |
| `GET public/events/:slug/availability` (no-store) | le navigateur, par `/api/lfd` | l'état, les places, et par tarif le prix de la prochaine place, combien partent à ce prix, « en vente » |
| `GET public/event-addresses`                      | le Worker du site             | les adresses qui répondent, anciennes comprises                                                         |

- **Un tarif caché n'est dans aucune**, et l'inscription gratuite le refuse : il ne s'ouvre que
  par un code, à la sélection.
- **Le prix est celui que la garde facturera** : la même échelle, au même rang
  (`GREATEST(high_water, sold)`, publié par `TakenSeats`), pour la place suivante. Prendre plus
  de places qu'il n'en part à ce prix coûte davantage : seule la sélection dit le total.
- **La liste des adresses est publique**, comme les pages qu'elle nomme. Une page pas encore
  ouverte n'y est pas : elle ne dit rien de ce qui se prépare.

**Le point d'entrée nommé** `PublishedEventPages` de `lfd-api` : `find(slug)` et `addresses()`,
rien d'autre. Il **fabrique** sa requête (`container/published-event-pages.ts`, sous tests) et ne
relaie rien de reçu. Une adresse mal formée rend `null` sans appel ; un 404 rend `null`, toute
autre erreur lève. ⚠️ Une liaison qui oublierait `entrypoint` atteindrait l'API entière : un test
du site lit son `wrangler.jsonc`.

Ces deux lectures sortent du compteur de Nest : sans IP, tous les visiteurs partageraient un
seul compteur, et trois cents rendus par minute fermeraient le site. Par la passerelle, elles
restent bornées par IP au bord. Ce qui borne le Worker est son cache :

- **une adresse absente de la liste répond 404 sans lire l'API ni rendre de page** propre. La
  liste se garde soixante secondes ; une soirée publiée à l'instant peut donc répondre 404
  pendant une minute. Illisible, la dernière connue sert, une heure au plus ; sans aucune
  liste, la page gardée ou un 503, jamais une lecture directe ;
- **un chemin non canonique** (`;a=1`, une lettre écrite `%61`) répond la même page 404 ;
- **un seul rendu à la fois par page** dans un même Worker ;
- **un retrait efface la page gardée** : elle ne revient pas de secours ;
- **une ancienne adresse** redirige en 302 vers la courante, gardé soixante secondes au bord et
  jamais par le navigateur : un événement peut reprendre une adresse qu'il a déjà portée.

⚠️ **Prix et places se lisent en base à chaque visite.** La garde « quelques secondes, une fois
pour tous » du § 4.1 n'est pas bâtie : à faire avant une vente à fort trafic (E7).

**Les contrats** vivent dans `packages/folie-event-contracts`, des types seuls, sans `zod`. La
porte `contracts-audiences` refuse au site ceux de la boutique et de l'équipe. Le site affiche le
**français** ; l'anglais est servi par l'API et attend la question 3 du § 10.

## 9 ter. L'inscription gratuite et « mes billets » (FE3, 2026-12-23)

- **Réserver** (`registration-form/`) : le nombre de places par tarif gratuit, puis un nom et une
  adresse. La réponse est la même que l'adresse soit neuve ou déjà inscrite. L'écran tire un
  identifiant **par contenu** : un double appui ou un réessai après une coupure n'inscrit pas deux
  fois. Un tarif payant montre son prix ; l'achat arrive avec FE5.
- **Mes billets** (`/billets#<jeton>`) : le HTML est le même pour tous et ne sait rien du jeton ; le
  navigateur le lit dans le fragment et ne l'envoie que dans un en-tête. Page `no-store` et
  `noindex`. Un billet gratuit ou offert se rend ; un billet payé se rembourse sur demande, et la
  facture se télécharge.
- **Retrouver mes billets** (`/billets/retrouver`) : les liens repartent par e-mail, sans dire si
  l'adresse en a.
- **Essayé** le 2026-12-23 sur la vraie API, en local, sous Chromium : réserver, ouvrir le lien,
  relire le QR affiché avec un lecteur, rendre le billet, retrouver la place à la vente.

⚠️ **Reste pour FE3** : le domaine, la passerelle et le déploiement ; **le billet sans réseau**
(§ 4.3), qui demande un service worker ; les mentions légales et la confidentialité ; une page
d'accueil ; l'anglais (§ 10, question 3) ; une protection contre les robots avant une grosse soirée
gratuite (`plan-e2.md`, § 3, question 3).

## 9 quater. L'achat payant (FE5, 2026-12-23)

**En simple** : on choisit ses places sur la page de la soirée, avec un nom et une adresse
e-mail ; les places sont gardées, au prix figé. Une page `/achat` montre le total et le temps
qui reste, demande l'adresse de facturation, puis la carte. Payé, les billets partent par e-mail.

```mermaid
sequenceDiagram
  participant V as Visiteur
  participant P as Page de la soirée
  participant A as Page /achat
  participant API
  V->>P: places, nom, e-mail
  P->>API: ouvrir la sélection, garder les places
  P->>A: chargement complet de /achat
  A->>API: relire la sélection (prix figés, échéance)
  V->>A: code promo, adresse de facturation
  A->>API: facturation, puis payer
  API-->>A: instruction de collecte
  A->>A: la carte est-elle déjà débitée ?
  V->>A: carte
  A->>API: relire jusqu'à « payé »
```

Contredit par `vitruve` le 2026-12-23 ; ses objections sont dans le texte.

**Le serveur décide de tout** : prix, places, total, remise, échéances, « payé ». L'écran
n'additionne rien. Des places toutes gratuites restent l'inscription du § 9 ter.

**L'argent se lit avant l'état.** Une sélection `expired` peut avoir été débitée : paiement trop
tardif, soirée annulée pendant le paiement, ou places reprises et billets émis. La relecture rend
donc `payment` (`none`, `engaged`, `paid`, `without_tickets`, `refunded`), lu sur la commande.
« Recommencer » n'apparaît que si rien n'a été débité.

**Jamais de seconde carte.** Avant de montrer le formulaire, et après chaque essai, l'écran relit
l'intention chez le prestataire (`card-desk.ts`). Débitée, ou si on ne sait pas : plus de carte, une
attente, et « ne payez pas de nouveau ». Une erreur de confirmation n'est pas un refus : le réseau
peut tomber après le débit. L'attente relit l'API à cinq secondes, puis toutes les dix.

**Un réseau qui coupe** (`seat-keeping.ts`).

- _Ouvrir_ : le secret, 32 octets, est tiré par l'écran et rangé **avant** l'appel. Renvoyé, il
  rend la même sélection, sans compter une ouverture de plus ; un nom corrigé est repris. Terminé,
  ou envoyé pour une autre adresse, il est refusé (409) et l'écran en tire un autre. Un secret n'ouvre
  qu'une sélection : `selection_secret_hash_key`.
- _Garder_ n'est pas rejouable : chaque appel garde de nouvelles places. L'écran relit donc toujours
  la sélection avant, et compare après ce qui a vraiment été gardé. L'API se tait quand une adresse
  a son maximum ; l'écran dit alors que les places n'ont pas pu être gardées.
- _Payer_ se rejoue : il rend la même intention.

**La sélection dans le navigateur** : `localStorage`, par soirée, l'identifiant et le secret, jamais
l'adresse e-mail. Elle survit à un onglet tué et s'efface au bout d'un jour. Même payée, elle reste
jusque-là : c'est elle qui dit, page rechargée, qu'il ne faut pas payer de nouveau. Une fois la
sélection fermée, le secret ne rouvre plus l'adresse de facturation.

**Changer d'avis** : la page de la soirée propose de reprendre l'achat en cours, et prévient que
d'autres places remplaceront celles qui sont gardées.

**La sécurité du contenu, page par page.** `/achat` seule admet Stripe : `js.stripe.com` et
`*.js.stripe.com` en `script-src` et `frame-src`, `hooks.stripe.com` en `frame-src` (3-D Secure),
`api.stripe.com` en `connect-src` ([doc de Stripe](https://docs.stripe.com/security/guide), lue le
2026-12-23). La politique est celle du document chargé : on entre et on sort de `/achat` par un
**chargement complet**, jamais par le routeur.

**Le parcours** : `viewed` et `selected`, une fois par séance et par page, sans attendre la réponse.

⚠️ **À faire avant une vente réelle** :

- **un vrai essai avec une carte de test Stripe**, 3-D Secure compris, sous la vraie politique de
  sécurité : l'essai du site joue le script de Stripe, il ne prouve rien du prestataire ;
- **les conditions de vente**, qui n'existent pas, et que l'acheteur doit accepter avant de payer ;
- **Apple Pay et Google Pay** : déclarer `folie-events.com` chez Stripe, sur **chaque** compte qui
  encaisse ;
- les tarifs cachés ouverts par un code : l'API ne rend pas leur nom ;
- le virement (E5.9).

## 10. Ce que Hugo doit trancher

| #   | Question                                              | Proposition                                                                                                                                     |
| --- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Quel domaine ?                                        | Un domaine propre à Folie Event ; le nom n'est pas choisi. La maquette n'en a pas besoin                                                        |
| 2   | L'équipe de scan a-t-elle surtout des iPhone ?        | **Oui**, et la porte reste **entièrement web** (Hugo, 2026-12-23 ; `plan-scan.md`, § 1)                                                         |
| 3   | Le site est-il en plusieurs langues ?                 | Français et anglais dès FE3, une adresse par langue : l'ajouter après change toutes les adresses                                                |
| 4   | La banque est-elle Stripe ?                           | Question 3 du concept ; nécessaire avant FE5                                                                                                    |
| 5   | Le téléphone de la porte garde-t-il les **noms** ?    | Oui si la recherche par nom doit marcher sans réseau, effacés à la fin du service ; c'est une donnée personnelle sur un téléphone parfois prêté |
| 6   | Un renfort peut-il utiliser son téléphone personnel ? | Oui, avec un accès d'un soir ; on accepte qu'il ne soit pas révocable hors ligne                                                                |

## 11. Les sources

Lues le 2026-12-17 : Angular, [SSR](https://angular.dev/guide/ssr) et
[sécurité](https://angular.dev/best-practices/security) ; Cloudflare,
[assets](https://developers.cloudflare.com/workers/static-assets/) et
[limites](https://developers.cloudflare.com/workers/platform/limits/) ; MDN,
[vibration](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate) et
[lecture de codes](https://developer.mozilla.org/en-US/docs/Web/API/Barcode_Detection_API) ;
WebKit, [stockage](https://webkit.org/blog/14403/updates-to-storage-policy/). Les
tableaux de compatibilité de MDN n'ont pas pu être lus : l'absence sur iPhone reste à
confirmer par l'essai.
