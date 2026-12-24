# L'application de scan à l'entrée (lot FE4)

> **État** (2026-12-23) : **bâtie** sur `feat/folie-event`, `apps/folie-event-door`. Rien n'est en
> ligne. Contredit par `vitruve` avant d'être bâtie (quatre points bloquants), ses objections sont
> dans le texte. Reste **l'essai de nuit**, sur un iPhone et un Android, avant la première soirée.

# Partie 1 — L'explication simple

Un responsable ouvre un accès dans le back-office : un QR s'affiche. Le téléphone de la
porte le lit, charge la liste des billets, et scanne toute la soirée, **même sans réseau**.

```mermaid
flowchart LR
  A["Ouvrir l'accès<br/>lire le QR du responsable"] --> B["Écran « prêt »<br/>liste, caméra, stockage, heure, batterie"]
  B --> C["Scanner"]
  C -->|"valide"| V["VERT<br/>nom, tarif, table"]
  C -->|"refus"| R["ROUGE<br/>et pourquoi"]
  V --> C
  R -->|"on refuse"| C
  R -->|"faire entrer quand même"| C
  C -->|"fin de la séance"| F["La liste s'efface<br/>les passages restants partent"]
```

- **Vert** : la personne entre. L'écran revient seul au scan.
- **Rouge** : l'écran dit pourquoi, et reste jusqu'au geste. **La porte n'est jamais
  bloquée** : « Faire entrer quand même » existe toujours, et l'équipe le verra.
- **Sans billet** et **Sortie** : un geste chacun, pour le compteur.
- **Téléphone du client déchargé** : on cherche son nom, sans réseau aussi.
- **Le réseau revient** : les passages partent seuls.

| Ce que l'écran rouge dit           | Quand                                                               |
| ---------------------------------- | ------------------------------------------------------------------- |
| Déjà entré à 23 h 12, Porte B      | le billet a servi, ici ou à une autre porte                         |
| Billet annulé / donné / revendu    | il n'est plus valable ; donné ou revendu, un autre QR existe        |
| Pas dans la liste de ce soir       | une autre soirée, ou un billet vendu depuis la dernière mise à jour |
| Faux billet                        | la signature du QR ne vient pas de nous                             |
| Ce n'est pas un billet Folie Event | un QR quelconque                                                    |

**Les limites à dire à l'équipe.**

- Deux téléphones tous deux sans réseau ne se voient pas : une copie peut entrer une fois par
  porte, et le doublon est signalé au retour du réseau.
- Un téléphone sans réseau n'apprend pas qu'on a coupé son accès : il s'arrête à la fin de la
  séance.
- Les noms s'effacent à la fin, **si l'application est ouverte**, sinon à sa prochaine
  ouverture. Avant de rendre un téléphone prêté : « Rendre ce téléphone », qui efface tout.

**Pourquoi pas un onglet du back-office ?** Ce sont surtout des renforts qui scannent (Hugo,
2026-12-24) : ils n'ont pas de compte, le réseau peut tomber, et un téléphone prêté ne doit ouvrir
que la liste d'une soirée. Le responsable, lui, ouvre les accès et suit le compteur au back-office.

# Partie 2 — La technique

## 1. Les choix, tranchés

| #   | Question                    | Choix                                                                                                                                                                                                               |
| --- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Web ou application native ? | **Web, entièrement** (Hugo, 2026-12-23) : une page installée depuis Safari, sans version native. L'équipe a surtout des iPhone : l'essai de nuit commence par un iPhone, et ce qu'il montre se corrige dans la page |
| 2   | Les noms sur le téléphone ? | **Oui**, jamais l'e-mail (`plan-e3.md`, § 3) ; effacés à la fin de la séance                                                                                                                                        |
| 3   | Quel lecteur de QR ?        | **Le moteur ZXing déjà utilisé par le stock de la Folie Shop**, embarqué et gardé hors réseau. Le même sur tous les téléphones : `BarcodeDetector` peut demander un téléchargement                                  |
| 4   | Quel service worker ?       | **Le nôtre**, écrit au build. Celui d'Angular sert la version neuve à la prochaine ouverture de page : un téléphone rallumé en plein service changerait de version                                                  |
| 5   | Qui envoie quoi ?           | Seulement **les entrées qui ont eu lieu**. Un refus suivi d'effet n'est pas un passage : l'envoyer compterait un présent (`presenceDeltaOf`)                                                                        |
| 6   | La recherche par nom        | **Dans la liste du téléphone**, avec ou sans réseau. `GET search` reste au serveur, sans lecteur                                                                                                                    |

## 2. L'accès et ce que le téléphone garde

IndexedDB, base `folie-event-door` : `access` (jeton, porte, `scanUntil`, `depositUntil`,
**curseur**), `session` (séance, tarifs, clés, portes, compteur), `tickets`, `seats`,
`passages`. Le schéma ne fait que s'étendre ; aucune version n'efface `passages`.

- **Une séance à la fois** par téléphone. « **Rendre ce téléphone** » envoie, puis efface tout,
  à tout moment ; s'il reste des passages, il dit combien seront perdus et demande de confirmer.
- **Un seul onglet** : un verrou (`navigator.locks`) ; le second onglet le dit et s'arrête.
- **Le jeton** ne va que dans l'en-tête `x-folie-event-door-token`, jamais dans une adresse ni un journal.
- Sur iPhone, l'application installée et Safari ont **deux stockages** : l'écran d'ouverture
  demande d'installer avant d'ouvrir l'accès.

| Moment                                                                | Ce qui s'efface               | Ce qui reste                                      |
| --------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------- |
| `scanUntil` atteint, ou démarrage après lui, **avant tout affichage** | séance, billets, tables, noms | jeton, curseur et passages non reçus, sans nom    |
| tout est reçu après la fin                                            | tout                          | rien                                              |
| accès coupé (`folie_event.door.access_refused`)                       | séance, billets, tables, noms | le nombre de passages perdus, effacé sur un geste |

Seul ce **code d'erreur** éteint l'accès, jamais un 403 nu : le portail d'un wifi public en
rend aussi. Une réponse 200 qui n'a pas la forme attendue compte comme « pas de réseau ».

**L'heure.** L'application corrige l'horloge du téléphone par l'en-tête `Date` des réponses
**reconnues comme les nôtres**, pour juger la fin et dater les passages. Plus de deux minutes
d'écart : l'écran « prêt » le dit.

## 3. Décider

Une fonction pure, `judge`, sur la liste en mémoire. Dans l'ordre :

1. le texte n'est pas `<kid>.<billet>.<signature>`, ou dépasse 512 caractères → « pas un billet » ;
2. clé inconnue, ou navigateur sans Ed25519 → « signature non vérifiable » ;
3. signature fausse → « faux billet » ;
4. billet absent de la liste → « pas dans la liste » ;
5. annulé, donné, revendu ;
6. déjà entré : **les passages de ce téléphone l'emportent toujours** sur la liste reçue, qui peut
   encore dire « valide » ;
7. valide → le passage est **écrit dans IndexedDB** (`durability: strict`), puis l'écran passe au vert.

Pour une clé inconnue ou un billet absent, si le réseau répond en 3 s, on rafraîchit et on
rejuge **une** fois (la liste entière pour une clé).

Deux billets créés ensemble ont des identifiants **voisins** (ULID monotones) : la liste seule ne
prouve rien. Sans Ed25519 (WebCrypto, Safari 17, Chrome 137), l'écran « prêt » demande de mettre
le téléphone à jour.

**« Faire entrer quand même »** envoie le billet (`qr` ou `ticketId`), que le serveur classe et
signale ; pour un QR qui n'est pas un billet, une entrée sans billet.

**L'écriture échoue** (stockage plein) : la personne entre, le passage reste en mémoire et
part au serveur, et un bandeau dit de ne pas fermer l'application.

**Le même QR tenu devant la caméra** ne compte qu'une fois : il doit quitter l'image 2 s. La
lecture continue pendant le vert, pour le savoir.

## 4. Envoyer et recevoir

Un seul moteur, `DoorSync`, **un échange à la fois**.

- Des passages attendent : un envoi au plus toutes les 5 s, **100 au plus**. Sinon, `changes`
  toutes les 30 s, page visible seulement. Échec : 5, 10, 20, puis 60 s, ou `Retry-After`.
- Un échec serveur ou un délai dépassé **réduit le lot de moitié**, jusqu'à un, et ne met jamais
  un passage de côté.
- Un 400 : on renvoie un lot **vide** avec le même curseur. S'il échoue aussi, la faute n'est pas
  dans les passages : on garde tout, on le dit. Sinon le lot se coupe jusqu'au passage fautif, mis
  de côté, **montré**, et renvoyable d'un geste.
- Les `changes` se lisent jusqu'à `complete: true`.
- Curseur, compteur, billets reçus et passages réglés s'écrivent dans **une transaction**.
- Les **tables** se relisent toutes les 5 minutes, et quand un billet nouveau arrive.
- Un vert que le serveur classe `duplicate`, `cancelled`, `foreign` ou `unknown` devient un
  signalement sur le téléphone.

**Le compteur** = celui du serveur, au curseur, plus **nos passages pas encore vus dans les
`changes`**. Un passage est « réglé » (classé par le serveur) et « vu » (revenu dans les `changes`)
**séparément** : un gros lot est réglé avant d'être vu, et une réponse perdue laisse un passage vu
avant d'être réglé.

**Recharger la liste entière** se fait **après** avoir vidé la file : le compteur reçu contient alors
tous nos passages réglés, et eux seuls. La file ne se vide pas : pas de rechargement.

## 5. Ce qui change au serveur

- 🔴 **Déposer ne donne rien à lire.** Après la fin, `POST passages` rend les classements et des
  `changes` vides : ils portent des noms.
- **Les entrées d'un lot s'écrivent en un seul `UPDATE`** : 500 écritures en série dépasseraient le
  délai de la transaction, et le lot rejoué échouerait toujours.
- **La porte et l'heure d'une première entrée** : `doors` (id, nom) dans `GET session`,
  `firstEntryAccessId` et `firstEntryDeviceAt` sur le billet. `firstEntryAt` est l'heure de
  **réception** : une entrée de 23 h 12 déposée à 1 h s'afficherait « 1 h ».
- **Le compteur lu dans le même instantané que la liste.**
- **La limite par IP** passe de 120 à **300 par minute et par route**. La bordure coupe déjà une
  adresse à 300 toutes routes confondues : 25 téléphones au plus derrière un même wifi, moins si le
  public le partage. À revoir avec la mise en ligne.
- **Les contrats** du téléphone passent dans `@lfd/folie-event-contracts` (`door.ts`).

Aucune migration.

## 6. L'application

Angular sans SSR, zoneless, fold-ng ; Worker de fichiers statiques, `_headers` avec la
politique de contenu (`script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self'`), l'API sur
la même origine sous `/api/lfd`. Aucun script tiers.

**Le service worker** garde tous les fichiers du build, moteur compris, un cache par version. Un
**pointeur** gardé à part dit laquelle servir, et **tout** worker le lit : un worker neuf qui
s'active seul, au redémarrage du téléphone, sert donc encore la version choisie. « Mettre à jour »
déplace le pointeur ; il n'est proposé que sans séance ouverte. Version choisie incomplète
(navigateur qui a fait de la place) : une autre version complète la remplace. `/api/` n'y passe
jamais. L'écran « prêt » n'est vert que si la page est tenue par le worker et le cache complet.

**Le résultat** se comprend sans la couleur, le son ni la vibration : plein écran, icône, mot.
La lampe quand l'appareil la donne ; l'écran reste allumé (`wakeLock`).

## 7. Ce qui est éprouvé

- **Unitaires** : `judge`, le moteur d'envoi, l'horloge, le QR tenu, l'effacement.
- **`trial/check.mjs`**, dans Chromium et WebKit en CI, sous le serveur de fichiers de Cloudflare : l'application construite, sa politique
  de contenu, une API d'essai qui signe de vrais QR. Sous Chromium, une **fausse caméra** montre
  un vrai QR. Réseau coupé puis rendu ; rechargée hors réseau ; liste rechargée entre deux scans ; accès fini hors réseau ; réponse
  perdue ; version neuve pendant une séance ; axe sur chaque écran.
- **Contre la vraie API**, une fois, au navigateur (2026-12-23) : le QR du responsable et deux
  billets signés par le serveur, lus par la fausse caméra, un troisième trouvé par son nom ; trois
  entrées en base, aucune en double.
- **WebKit**, le moteur de Safari, sur ordinateur (2026-12-23) : tout l'essai, et un QR lu sur une
  toile filmée.
- **Non éprouvé** : un iPhone et un Android, dans le noir, plusieurs heures. **À faire avant la
  première soirée** ; il demande deux téléphones et une adresse en ligne.

## 8. Hors du lot

La mise en ligne ([`plan-mise-en-ligne.md`](plan-mise-en-ligne.md)) ; les zones et le retour d'une personne (V2) ;
le parcours d'un renfort qui n'a pas de téléphone à lui.

## Venir de « Scanner »

Le back-office ouvre un accès au nom de la personne, puis mène à la porte dans le même onglet :
`#ouvrir=<code>&seance=<id>` (`data/arrival.ts`). Le code est derrière le `#`, que le navigateur
n'envoie à aucun serveur ; la porte l'efface de l'adresse avant de s'en servir. Il ne sert qu'une
fois et expire en quinze minutes, comme un code tapé.

- Le téléphone tient déjà cette soirée : il continue, le code neuf expire sans servir.
- Il en tient une autre : il la garde et le dit. Ses passages partent d'abord.
- **Limites** : chaque appui ouvre un accès de plus dans la liste de la soirée. Sur iPhone, l'accès
  s'ouvre dans Safari, pas dans l'application posée sur l'écran d'accueil : les deux ne partagent rien.
