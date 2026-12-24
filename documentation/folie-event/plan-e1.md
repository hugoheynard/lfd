# Folie Event — plan du lot E1 : préparer sa saison

> 🟦 **Plan, 2026-12-17.** E1.0 (les droits), E1.1 (le schéma, le mur entre
> sociétés, le module branché), E1.2 (lieux, thèmes, affiches), E1.3 (l'événement en
> brouillon), E1.4 (publier, suspendre, annuler), E1.5 (les rendez-vous et leur
> calendrier), E1.6 (modifier un rendez-vous) et E1.7 (les écrans) sont bâtis : le lot E1
> est complet. Il met en œuvre le lot E1 du
> [`concept.md`](concept.md). Les questions pour Hugo sont au § 3.
> Contredit par `vitruve` le 2026-12-17 ; ses objections sont traitées dans le texte.

# Partie 1 — En simple

## 1. Ce que l'équipe pourra faire

- Créer un lieu, un thème, un événement avec ses séances et ses tarifs.
- Régler un **rendez-vous** (« tous les jeudis à 18 h, de décembre à avril »), y poser
  des thèmes, voir toutes les dates dans un calendrier, puis les préparer d'un geste.
- Sauter une date, en ajouter une, changer le thème d'une semaine.
- Publier une date ou plusieurs, tout de suite ou avec une date d'ouverture.

Rien n'est visible du public avant le lot E2 : « publier » prépare, sans rien
montrer. On ne vend rien non plus.

```mermaid
flowchart LR
  T["Thèmes"] --> R["Rendez-vous<br/>jour, heure, tarifs, période"]
  L["Lieu"] --> R
  R --> C["Calendrier<br/>on saute, on ajoute"]
  C -->|"préparer les dates"| B["Événements en brouillon"]
  B -->|"publier"| P["Événements publiés"]
  X["Événement unique"] --> B
```

## 2. Les règles à retenir

- **Chaque date est un événement complet.** Elle reçoit une copie des réglages du
  rendez-vous, puis vit sa vie.
- **Modifier un rendez-vous** ne change que les dates en brouillon que personne n'a
  retouchées. L'écran montre lesquelles avant de valider.
- **Une soirée qui finit à 4 h** appartient au jour où elle commence.
- **Une date publiée ne change jamais toute seule**, quoi qu'on fasse au rendez-vous.
- **Chaque événement a son numéro**, par exemple `EV-2026-0042`, jamais réattribué, même
  s'il est sauté ou annulé.
- **Rien ne s'efface** : on archive, on annule, on saute une date.
- **Un tarif payant se prépare, mais ne se publie pas** avant le lot qui encaisse.

## 3. Ce que Hugo a tranché

Le 2026-12-17 :

| #   | Question                                                           | Réponse                                                            |
| --- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| 1   | Chaque équipe ne voit-elle que les événements de ses sociétés ?    | **Oui** (§ 6)                                                      |
| 2   | Les lieux et les thèmes sont-ils communs à toutes les sociétés ?   | **Non** : chacun appartient à une société                          |
| 3   | Le choix du compte d'encaissement passe-t-il du lot E1 au lot E4 ? | **Oui**                                                            |
| 4   | Jeudi et samedi, est-ce un rendez-vous ou deux ?                   | **Un**, à deux créneaux (2026-12-24, [`creneaux.md`](creneaux.md)) |
| 5   | Le Journal et la médiathèque suivent-ils le mur entre sociétés ?   | **Oui, dès maintenant** (§ 6)                                      |
| 6   | Où se range l'espace dans le back-office ?                         | La Folie Coffee, Folie Shop, Folie Events                          |

---

# Partie 2 — La technique

## 4. Ce qui existe, ouvert le 2026-12-17

| Fait                                                                                                             | Où                                                                                              | Conséquence                                                                          |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Le modèle à copier : un fichier par cas, `IntentKey` à la création, `Idempotent` sur les poses de valeur         | `src/folie-shop/catalogue/collection/`                                                          | même forme                                                                           |
| L'heure de Paris se convertit déjà, changements d'heure compris : une heure inexistante rend `null`              | `packages/contracts/shared/src/paris-time.ts`, `localToInstant`                                 | ne rien réécrire                                                                     |
| Le calendrier d'un panier récurrent est pur et testé                                                             | `src/recurring/basket/domain/services/occurrence-calendar.ts`                                   | **s'en inspirer, ne pas l'importer** : `recurring` est un autre bloc                 |
| Les sociétés en service et leurs noms se lisent                                                                  | `src/legal-entities/channels/readings/`                                                         | ouvrir `folie-event → legal-entities : port uniquement`                              |
| La suppression d'une image n'est retenue que par les porteurs déclarés, sans clé étrangère                       | `src/media/channels/carriers/media-carriers.ts`                                                 | 🔴 répondre « qui affiche cette image » dans le **même lot** que la première affiche |
| Un accès du personnel porte des permissions, **aucune notion de société**                                        | `StaffAccess`, `src/platform/auth/staff-principal.ts`                                           | le mur par société est à construire dans le bloc (§ 6)                               |
| Le préfixe des modèles et les sous-contextes d'un bloc sont tenus par des portes qui nomment `folie_shop` en dur | `dev-toolbox/gates/lib/prisma-model-prefix.mjs`, `dev-toolbox/gates/folie-shop-subcontexts.mjs` | étendre la première ; la seconde attend un deuxième sous-contexte (E2)               |

## 5. Le domaine — `src/folie-event/programme/`

Cinq agrégats, chacun avec l'invariant qui le justifie.

| Agrégat          | Il tient                                                                                                  | Il refuse                                                                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `Venue`          | société, nom, adresse, nombre maximum de présents                                                         | un maximum nul ; changer de société ; être choisi une fois archivé                             |
| `Theme`          | société, nom, affiche, texte                                                                              | changer de société ; être choisi une fois archivé                                              |
| `Event`          | textes, affiche, lieu, société, thème, séances, tarifs, adresse web, ouverture, état, date d'origine      | une transition illégale ; changer de société ; être publié **ou le rester** en étant incomplet |
| `RecurringEvent` | société, lieu, cadence, période, horaires, modèle de tarifs, rotation des thèmes, jours sautés ou ajoutés | une période de plus de 366 jours ; un jour ajouté déjà prévu ; changer de société              |
| `CompanyAccess`  | les sociétés qu'une personne de l'équipe gère                                                             | l'ajout d'une société inconnue ou archivée                                                     |

**Copié ou lu en direct ?** L'affiche et le texte d'un thème sont **copiés** dans
l'événement : modifier un thème ne change jamais un événement existant. Le nom, l'adresse et le maximum d'un lieu sont **lus en
direct** : une adresse corrigée doit l'être partout. L'identifiant du thème reste sur
l'événement, pour grouper et filtrer.

### 5.1 L'état d'un événement

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> published: publier
  published --> draft: retirer
  published --> paused: suspendre
  paused --> published: reprendre
  paused --> draft: retirer
  draft --> archived: archiver
  archived --> draft: restaurer
  published --> cancelled: annuler, avec un motif
  paused --> cancelled: annuler, avec un motif
```

- 🔴 **« Publiable » est un invariant, pas un contrôle au moment de publier.** Une
  société en service, un lieu, une séance, un tarif, une affiche, une adresse web, et
  **aucun tarif payant**, jusqu'à E4 (`entities/publishability.ts`). L'agrégat le vérifie à
  chaque écriture sur un événement publié ou suspendu : on ne publie pas en gratuit pour
  passer ensuite en payant. Le refus donne tous les manques d'un coup.
- **Publier et reprendre** exigent en plus une séance à venir, et relisent que la société
  et le lieu sont en service.
- **La société ne change jamais** : le lieu et le thème lui appartiennent. Pour passer un
  événement ailleurs, on le duplique dans l'autre société. Le lieu et les horaires ne
  changent qu'en brouillon. Les textes, l'affiche
  et les tarifs changent aussi une fois publié, sous l'invariant ci-dessus.
- **Un lieu archivé après la publication** ne retire pas l'événement de la vente : il se
  relit à la prochaine publication ou reprise.
- **Annuler** demande un motif, gardé sur l'événement et au journal. Un brouillon ne
  s'annule pas, il s'archive.
- **La publication groupée** prend 100 événements au plus. Un refus cite chacun par son
  numéro et son premier jour, puisque les dates d'un rendez-vous ont le même titre.
- **Retirer** vaut tant qu'aucun billet n'existe ; E2 ajoutera ce refus.
- `cancelled` est final.

**L'ouverture programmée est une date, pas une tâche de fond.** `opens_at`, facultatif,
dit quand la page devient visible ; il se compare à l'horloge à la lecture, sans cron. La
vente d'un tarif s'ouvre au plus tard des deux : `opens_at` ou sa propre ouverture. Le
rendez-vous porte la forme relative, « tant de jours avant », convertie à la création.

**Deux repères, chacun son rôle** (décidé par Hugo le 2026-12-17) :

|             | Identifiant                                  | Numéro                                               |
| ----------- | -------------------------------------------- | ---------------------------------------------------- |
| Exemple     | un ULID                                      | `EV-2026-0042`                                       |
| Pour qui    | la machine : clés, liens, billets, paiements | l'équipe : écran, recherche, bilan, échanges         |
| Il fait foi | **oui**                                      | non : aucune autre table ne le garde comme référence |

- Les deux sont donnés à la création, brouillon compris, et ne changent plus. Une date
  sautée puis reprise retrouve les siens ; une date annulée les garde pour toujours.
- Le numéro suit **une seule suite pour toutes les sociétés**, remise à un chaque année ;
  l'année est celle de la **création**, à l'heure de Paris, pas celle de la soirée. Des
  trous sont normaux : ce n'est pas un numéro de facture.
- Il ne dit pas le rang (« 7ᵉ jeudi »), qui bouge dès qu'on saute une date. Une « 7ᵉ
  édition » affichée au public est un texte écrit par l'équipe.
- **Refaire une soirée le jour d'une date annulée** crée un événement isolé, avec un
  nouvel identifiant et un nouveau numéro. L'ancienne date garde sa place dans le
  calendrier, et ses billets ne sont pas reportés.

### 5.2 Les séances

La saisie est locale : un jour, une heure de début, une **durée**, et les portes en
**minutes avant le début**. La base garde les instants calculés par `localToInstant`.

- La durée évite l'ambiguïté du « fin à 4 h », et les minutes permettent d'ouvrir à
  23 h 30 pour un début à 0 h 30.
- Une heure qui n'existe pas, la nuit du passage à l'heure d'été, est refusée en nommant
  le jour. Dans un rendez-vous, le calendrier la signale **avant** la préparation.
- Une jauge supérieure au maximum du lieu est admise et signalée : on peut ouvrir plus de
  places que de présents. Le maximum se tient à la porte (E3).

🔴 **Le nombre de places prises n'entrera jamais dans `Event`.** Il vivra dans
`ticketing` (E2), avec une écriture conditionnelle. Sinon chaque vente verrouillerait la
fiche que l'équipe est en train de corriger.

### 5.3 Les tarifs

Nom, prix en centimes (zéro admis), quota facultatif, maximum par commande, ouverture et
fermeture de la vente. Un quota ne dépasse pas la jauge totale des séances ;
tant qu'il n'y a pas de séance, il se saisit librement. Dans un
rendez-vous, les bornes sont relatives au début. Aucun taux de TVA dans ce lot : il
arrive avec la vente, en colonne ajoutée.

🔴 **Séances et tarifs gardent leur identifiant.** L'écran renvoie la liste avec les
identifiants ; l'agrégat compare, ajoute, modifie, et **archive** ce qui manque. Jamais
« tout supprimer et recréer » : les billets d'E2 pointeront dessus.

### 5.4 Le rendez-vous et son calendrier

**Le calendrier est un calcul pur** : cadence (toutes les N semaines, de 1 à 4), période,
jours sautés, jours ajoutés, thèmes. Il rend pour chaque jour son thème et son état.

**Le thème d'un jour** : celui posé à la main, sinon celui de la rotation, sinon aucun.
🔴 La rotation compte les **semaines de la cadence**, pas les dates tenues : sauter un
jeudi ne décale pas les suivants.

**Deux dates distinctes sur un événement issu d'un rendez-vous** :

- `origin_day` : le jour du calendrier qui l'a créé. Immuable, il porte l'unicité ;
- le jour réel : celui de ses séances. Déplacer un brouillon au vendredi ne libère pas
  son jeudi, qui ne sera donc pas recréé. Le calendrier affiche « déplacé au vendredi ».

**Lieu, thèmes, rendez-vous et dates sont d'une même société.** Des clés étrangères
composites le tiennent en base.

🔴 **Tous les gestes du rendez-vous passent un par un.** Préparer, sauter, reprendre,
ajouter, imposer un thème et modifier chargent d'abord la ligne `recurring_event` en
`FOR UPDATE`, puis seulement les événements, toujours dans l'ordre de leurs identifiants,
comme la publication groupée (`EventRepository.loadAll`). Sans ce
verrou, quelqu'un saute un jeudi pendant qu'un autre le prépare, et un brouillon reste
sur un jour sauté. L'unicité en base n'est que le filet.

**Les jours et les heures sont ceux des créneaux** ([`creneaux.md`](creneaux.md)). Un jour ajouté l'est dans la
période, et prend le thème de la semaine où il tombe. Le calendrier ne se change qu'à
partir de demain.

**Les délais se comptent en minutes avant le début**, les jours entiers au calendrier :
« trois semaines avant 22 h » reste 22 h malgré le changement d'heure
(`services/before-start.ts`).

**L'affiche et le texte d'une date** viennent de son thème, sinon de son créneau, sinon du
rendez-vous. Une date qui n'en trouve nulle part naît sans affiche, et il lui en faut une pour
la publier.

**Une nuit où l'heure de début n'existe pas** bloque la préparation en nommant le jour :
on le saute, et les autres se préparent.

**Préparer les dates** crée les brouillons manquants, de demain à la fin de la période,
320 au plus par rendez-vous. Sous le verrou, les jours déjà pourvus sont lus et passés. Les écritures
partent en lots (`createMany`), quinze opérations pour 53 dates comme pour une (mesuré le
2026-12-17, tenu par `test/folie-event-recurring.e2e-spec.ts`),
avec un délai propre et une erreur qui dit de recommencer. L'adresse web est
`<rendez-vous>-<jour>` ; si elle est prise, un suffixe est ajouté, sans échec.

### 5.5 Ce que fait chaque geste, selon l'état de la date

| État de la date      | Sauter                             | Imposer un thème                   | Modifier le rendez-vous | Raccourcir la période         |
| -------------------- | ---------------------------------- | ---------------------------------- | ----------------------- | ----------------------------- |
| pas encore créée     | noté sauté                         | noté                               | rien à faire            | disparaît                     |
| brouillon intact     | archivé                            | recopie affiche et texte           | mis à jour              | archivé                       |
| brouillon retouché   | archivé, après confirmation        | noté ; contenu gardé, sauf demande | **pas touché**, signalé | **refus**, la date est nommée |
| publiée ou suspendue | refus : retirer ou annuler d'abord | refus : se change sur l'événement  | pas touchée, signalée   | refus, la date est nommée     |
| annulée              | refus : déjà annulée               | refus                              | pas touchée             | reste visible, hors période   |
| passée               | refus                              | refus                              | pas touchée             | reste visible, hors période   |

- Un jour archivé l'est pour une **raison** : `skipped` ou `out_of_period`. Reprendre un
  jour sauté, ou rallonger la période puis préparer, ranime **le même** événement et lui
  remet les réglages du moment, sauf s'il avait été retouché : il revient alors tel quel,
  et c'est signalé.
- Une date de rendez-vous ne s'archive que par « sauter » : `/archive` la refuse en le
  disant. Le calendrier et l'événement ne peuvent pas se contredire.
- **« Retouchée »** est un fait noté (`hand_edited_at`), posé par tout geste qui change un
  réglage copié, jamais déduit d'une comparaison.

- **« Hors période » vaut pour tout jour qui sort du calendrier** : période raccourcie,
  autre jour de semaine, autre cadence.
- **Le jour d'une date passée ne compte plus** : elle ne figure pas dans l'aperçu.
- **Un thème inchangé ne se recopie pas.** La date garde l'affiche et le texte qu'elle a
  déjà, même si le thème a été modifié depuis.
- **Une annulée sortie du calendrier y reste visible**, marquée hors période.

**Modifier le rendez-vous** se fait en deux temps :

1. **L'aperçu** (une lecture) rend la version du rendez-vous, les dates touchées avec la
   leur, et celles qui ne bougeront pas, avec la raison.
2. **La validation** renvoie toutes ces versions. Sous le verrou, la liste se recalcule ;
   si une date a changé, est apparue ou a disparu, tout est refusé (409) et l'aperçu se
   rejoue.

L'aperçu ne cite que les dates que le changement concerne. Lui et la validation passent
par le même calcul (`recurring/application/recurring-change.ts`) : ils ne peuvent pas se
contredire. Une vingtaine d'opérations pour 53 dates, tenues par le même test.

## 6. Le mur entre sociétés

Décidé par Hugo le 2026-12-17.

**Deux ressources de droit**, accordées à l'écran, jamais par la migration :

| Ressource               | Lecture                                                          | Écriture                             |
| ----------------------- | ---------------------------------------------------------------- | ------------------------------------ |
| `folie_event_programme` | les événements, rendez-vous, lieux et thèmes **de ses sociétés** | les créer, les modifier, les publier |
| `folie_event_settings`  | qui gère quelle société                                          | régler ces accès                     |

Avoir `folie_event_settings` ne fait pas voir toutes les sociétés : on se les ajoute, et
l'ajout est au journal. **Sans ligne, on ne voit rien** : l'oubli ferme, il n'ouvre pas.

- Le périmètre se lit en base à chaque requête, à partir du `staffUserId` que le garde a
  résolu. Pas de cache au début : une personne retirée perd l'accès à la requête suivante.
- 🔴 **Il est dans la requête SQL** (`legal_entity_id IN (…)`), listes et comptes compris.
- **Il est structurel** : les ports de lecture et d'écriture des événements, rendez-vous, lieux
  et thèmes prennent un `CompanyScope`, que seul `CompanyScopes.of(staffUserId)`
  fabrique. L'oublier ne compile pas.
- L'événement d'une autre société répond **404**. Dupliquer vers une autre
  société exige les deux, celle de départ et celle d'arrivée.
- Une société archivée **après** l'accès reste visible : son passé se consulte. Elle ne
  se choisit plus.
- Une adresse web déjà prise se refuse **sans nommer** l'événement qui la tient s'il est
  hors périmètre.

**Les images sont la seule exception, et elle porte un nom.** La médiathèque demande
« qui affiche cette image ? » sans dire pour qui ; un périmètre partiel laisserait
supprimer l'affiche d'une autre société. Un port à part, `PosterCarriers`, compte, nomme
et repointe les affiches **sans périmètre**. Il ne rend que l'identifiant et le nom, et un
test de porte refuse tout appelant autre que l'adaptateur de `media/channels/carriers/`.

**Le Journal suit le mur** (✅ bâti). Le droit `activity` ouvre tous les modules, sauf les
faits `folie_event_…` des sociétés que la personne ne gère pas, administrateur compris.
Pages, total et recherche tiennent la même règle. Chaque fait porte donc `legalEntityId` ;
un fait qui ne le porterait pas reste caché à tous, et un test du contrat le refuse. Le
journal déclare `CompanyWalls`, Folie Event y répond, `appBootstrap/` les relie.

**La médiathèque le suit aussi** (✅ bâti). Pour
une affiche hors périmètre :

- la liste « qui affiche cette image ? » la compte en « Accès réservé », **sans nom ni
  lien** ;
- la suppression reste refusée : le compte, lui, ignore le mur ;
- le remplacement est refusé : il changerait l'affiche d'une autre société.

⚠️ Le fonds d'images, lui, reste commun : qui a `media_library` voit l'image elle-même,
son nom de fichier et ses mots-clés. Un fonds par société reste à étudier avant d'ouvrir
à des tiers.

### 6.1 Garder la porte ouverte à d'autres maisons

Hugo envisage de proposer un jour l'outil à des tiers (2026-12-17). **Rien ne se
construit pour cela maintenant** ; trois règles évitent seulement de s'en priver :

1. **Chaque donnée porte sa société**, sans exception. Un étage « organisation »
   pourra se poser au-dessus sans refaire les tables.
2. **Aucun nom de maison en dur dans le bloc.** Nom, logo et conditions viennent de la
   société de l'événement.
3. **L'ULID est la seule référence entre tables.** La suite `EV-…`, commune à tous
   aujourd'hui, pourra alors devenir propre à chaque maison.

Ce qu'un tel service demanderait en plus (annuaire et fonds d'images cloisonnés,
encaissement pour le compte d'un tiers) n'est pas étudié ici.

## 7. Les données — schéma `folie_event`

| Table                   | Contraintes portées par la base                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `venue`                 | `legal_entity_id` ; unique `(id, legal_entity_id)` ; `max_attendance > 0` ; `version`                                                                                                                                                                                                                                                                                                                              |
| `theme`                 | `legal_entity_id` ; unique `(id, legal_entity_id)` ; `version` ; nom unique parmi les thèmes en service **de la société**                                                                                                                                                                                                                                                                                          |
| `event`                 | `number` unique et non nul ; un déclencheur refuse de le changer et refuse tout `DELETE` ; unique `(recurring_event_id, origin_day)` ; les deux nuls ou aucun ; clés étrangères composites vers le rendez-vous, le lieu et le thème, `legal_entity_id` compris ; motif si et seulement si annulé ; lieu et affiche si publié ou suspendu ; raison si une date de rendez-vous est archivée ; `opens_at` ; `version` |
| `event_number_counter`  | l'année en clé primaire, le dernier numéro donné                                                                                                                                                                                                                                                                                                                                                                   |
| `event_slug`            | adresse en clé primaire ; une seule courante par événement (index partiel). Les anciennes restent                                                                                                                                                                                                                                                                                                                  |
| `session`               | `capacity > 0`, `doors_at <= starts_at < ends_at`, `archived_at`                                                                                                                                                                                                                                                                                                                                                   |
| `ticket_type`           | `price_cents >= 0`, `quota IS NULL OR quota > 0`, fermeture après ouverture, `archived_at`                                                                                                                                                                                                                                                                                                                         |
| `recurring_event`       | unique `(id, legal_entity_id)` ; `ends_on >= starts_on` ; `every_weeks` entre 1 et 4 ; clé composite vers le lieu ; `version`                                                                                                                                                                                                                                                                                      |
| `recurring_event_day`   | unique `(recurring_event_id, day)` : sauté, ajouté, ou thème imposé ; clés composites, société comprise                                                                                                                                                                                                                                                                                                            |
| `recurring_event_theme` | unique `(recurring_event_id, position)` : la rotation ; une seule ligne, c'est le thème unique ; clés composites, société comprise                                                                                                                                                                                                                                                                                 |
| `recurring_ticket_type` | comme `ticket_type`, bornes en minutes avant le début                                                                                                                                                                                                                                                                                                                                                              |
| `company_access`        | clé primaire `(staff_user_id, legal_entity_id)`                                                                                                                                                                                                                                                                                                                                                                    |

- Modèles `FolieEvent…`. Clés étrangères **dans** le schéma seulement, en `RESTRICT`.
  `legal_entity_id`, `staff_user_id` et l'URL de l'affiche sont opaques.
- Le nom d'un lieu ou d'un thème est un texte simple. Le texte d'un thème se range par
  langue, français obligatoire et anglais facultatif, pour ne pas fermer la question des
  langues du site, encore ouverte.
- Une clé composite ne s'applique pas quand sa référence est nulle (événement isolé, ou
  sans thème) : c'est le comportement voulu.
- Le compteur avance dans la transaction qui crée l'événement, en **une** écriture qui
  réserve tout le lot (« 53 de plus »). Il se prend toujours après le verrou du
  rendez-vous, pour que deux préparations ne se bloquent pas.
- Montants et jauges en entiers ; jours en `date` ; instants en `timestamptz`.
- **Migrations additives** : un schéma, des tables, deux valeurs de `StaffResource`, dans
  une migration **à part**. Aucune donnée existante n'est lue ni modifiée.

🔴 **Le retour arrière n'est pas sans effet dès qu'un droit est accordé.** Une version
ancienne de l'API ne connaît pas ces ressources, et un rôle qui en porte une devient
illisible **en entier** : ses porteurs perdent tous leurs droits
(`packages/contracts/backoffice/src/staff-access.ts`, le commentaire de `b2b_catalog` ;
`held-role.ts`). Donc :

1. les deux ressources partent dans **un premier déploiement**, avant le reste du bloc et
   sans rien accorder (✅ en production depuis le 2026-12-17) ;
2. elles ne s'accordent à l'écran qu'une fois ce déploiement stable ;
3. **avant tout retour vers une version plus ancienne que lui, on les retire à l'écran**,
   rôles et dérogations. Cette phrase va au runbook avec E1.0.

## 8. Les routes

Toutes sous `/folie-event/admin`. Les créations portent une `IntentKey`, scellée dans la
transaction ; les autres gestes sont `Idempotent`, avec leur raison.

| Adresse                                                                                   | Gestes                                                                       |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `venues`, `themes`                                                                        | lister, lire, créer, modifier, archiver, restaurer                           |
| `events`                                                                                  | lister (société, état, période, rendez-vous, numéro), lire, créer, dupliquer |
| `events/:id/details`, `/sessions`, `/ticket-types`                                        | modifier                                                                     |
| `events/:id/publish`, `/withdraw`, `/pause`, `/resume`, `/cancel`, `/archive`, `/restore` | une transition chacun                                                        |
| `events/publish`                                                                          | plusieurs d'un coup, **tout ou rien**, manques nommés par date               |
| `recurring-events`                                                                        | lister, lire, créer                                                          |
| `recurring-events/:id/calendar`                                                           | le calendrier, états et alertes compris                                      |
| `recurring-events/:id/prepare`                                                            | créer les dates manquantes (`Idempotent`)                                    |
| `recurring-events/:id/slots/:slotId/days/:day/skip`, `/resume`, `/add`, `/theme`          | sauter, reprendre, ajouter, imposer un thème                                 |
| `recurring-events/:id/preview`, `recurring-events/:id`                                    | voir l'effet d'un changement, puis le valider                                |
| `company-access`                                                                          | qui gère quoi                                                                |

- **Chaque écriture porte la version vue**, transitions comprises : on ne publie pas un
  contenu qu'on n'a pas lu. Une version dépassée rend un 409 qui propose de recharger.
- **Un envoi rejoué** après une réponse perdue trouve sa version dépassée. Si l'état ou
  le contenu demandé est déjà en place, la réponse est un succès sans écriture ; le 409
  ne sert qu'à un vrai désaccord.
- **L'adresse web** est proposée d'après le titre. Déjà prise, celle du nouvel événement finit
  par son numéro, unique : `annees-80-ev-2026-0042`. Elle se change ensuite à la main.
- **Dupliquer** copie textes, affiche, lieu, thème, horaires et tarifs, jamais l'origine :
  la copie est un brouillon isolé, à une date que l'appelant donne. Dates de vente décalées d'autant,
  mêmes heures ; l'ouverture de la page ne suit pas, ni un lieu ou un thème archivé. Vers une autre
  société, le lieu et le thème ne suivent pas : on donne un lieu de l'autre société.
- **Un thème se duplique aussi** vers une autre société, pour ne pas le ressaisir.
- Les contrats naissent avec l'écran qui les lit (`pnpm gate contracts-audiences`) : en
  E1.7, dans le paquet du back-office. D'ici là, les vues vivent dans l'API, à côté de
  leurs lectures. Un paquet public naîtra en E2, avec le site.

## 9. Où le bloc s'enregistre

Relevé là où la Folie Shop s'inscrit, le 2026-12-17.

| Où                                                                                              | Ajout                                                                                         | Lot          |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------ |
| `prisma/schema/datasource.prisma` et un fichier à côté de `folie_shop.prisma`                   | le schéma                                                                                     | E1.1         |
| `prisma-model-ownership.mjs`, liste des blocs                                                   | 🔴 `folie-event`, **avant le premier modèle** : sans elle, la porte ignore le bloc en silence | E1.1         |
| `prisma-model-prefix.mjs`, `schema-ops.counter.ts`                                              | le préfixe `FolieEvent`, les modèles                                                          | E1.1         |
| `context-boundaries.mjs`, matrice **et** `PORT_SURFACE` ; `CLAUDE.md` § 3, tableau **et** prose | `folie-event → legal-entities` et `→ media` : port uniquement                                 | E1.1, E1.2   |
| `staff-access.ts` (valeur, libellé, graine), `staff-resource-scopes.ts`                         | les deux ressources                                                                           | E1.0         |
| `activity-journal.ts`, `activity-module.ts`, faits du journal                                   | le module et ses préfixes                                                                     | E1.1         |
| `audiences.json`                                                                                | chaque fichier de contrat                                                                     | à chaque lot |
| `AppModule` ; liens d'`appBootstrap/`                                                           | le module ; « ces images existent-elles ? » et les porteurs                                   | E1.1, E1.2   |
| `MEDIA_CARRIER_KINDS` et `carrier-destinations.ts`                                              | événement, thème ; le rendez-vous n'a pas d'affiche                                           | E1.2         |
| `test/write-replay/`, `test/e2e-durations.json`                                                 | scénarios et durées                                                                           | à chaque lot |
| `app-spaces.ts` : La Folie Coffee, Folie Shop, Folie Events, puis les autres espaces            | ✅ l'espace « Folie Events » ; Folie Shop remonte en deuxième                                 | E1.7         |
| Back-office : `src/app/folie-event/`, routes sous `/folie-event`, contrats `folie-event/*.ts`   | ✅ les écrans (§ 13)                                                                          | E1.7         |

**L'ordre de déploiement diffère selon la valeur** :

- **Journal : l'API d'abord.** Le back-office en ligne masque un module inconnu ; l'inverse
  donnerait un refus 400 (`activity-journal.ts`).
- **Porteurs d'images : le back-office d'abord.** `carrier-destinations.ts` lit l'entrée
  de chaque nature sans repli : une nature inconnue casserait le panneau « qui affiche
  cette image ».

Aucun fait n'entre dans la boîte d'envoi : personne n'écoute encore. Aucune route de
cron, aucun e-mail, aucun secret, aucun appel réseau.

## 10. Les tests

- **Domaine** : chaque transition permise et refusée ; **chaque case du tableau 5.5** ;
  publié en gratuit puis passé en payant, refusé ; calendrier sur l'année, deux
  changements d'heure, rotation avec un jour sauté ; portes avant minuit, début après.
- **Application** : aperçu puis validation avec une date changée, **apparue**, ou
  disparue ; publication groupée dont une date échoue ; envoi rejoué.
- **E2E**, sur le vrai Postgres :
  - en même temps : préparer et préparer, **préparer et sauter**, **préparer et
    modifier** ;
  - sauter puis reprendre, raccourcir puis rallonger : le même identifiant revient ;
  - **le mur** : pour chaque route, une personne d'une autre société reçoit 404 ou une
    liste vide, comptes compris. Le test parcourt les routes déclarées du bloc : une
    route neuve y entre seule ;
  - une image affichée par un événement d'une autre société ne se supprime pas ;
  - deux préparations simultanées de rendez-vous différents : aucun numéro en double ;
  - le numéro survit au saut, à la reprise et à l'annulation ; la base refuse de le
    changer et de supprimer l'événement ;
  - 312 dates préparées, avec le nombre de requêtes mesuré ;
  - le rejeu de chaque création, dans `test/write-replay/`.
- Les dates des tests sont relatives. Seules exceptions : le calcul pur du calendrier et
  les changements d'heure, où la date **est** le sujet.

## 11. Les sous-lots

| Lot  | Contenu                                                                         | Dépend de  |
| ---- | ------------------------------------------------------------------------------- | ---------- |
| E1.0 | Les deux ressources de droit, **déployées seules**, par `dev` puis `main` (§ 7) | rien       |
| E1.1 | Schéma, mur par société, module monté, enregistrements (§ 9)                    | E1.0       |
| E1.2 | Lieux et thèmes ; affiches et porteurs d'images                                 | E1.1       |
| E1.3 | Événement en brouillon : textes, séances, tarifs, adresse, duplication          | E1.2       |
| E1.4 | Publier, retirer, suspendre, annuler ; publication groupée                      | E1.3       |
| E1.5 | Rendez-vous : calendrier, thèmes, préparation, jours sautés et ajoutés          | E1.3       |
| E1.6 | Modifier un rendez-vous : aperçu et validation                                  | E1.5       |
| E1.7 | Écrans du back-office (le lot FE2 du plan des écrans)                           | E1.4, E1.6 |

L'ordre est voulu : un événement unique marche avant qu'un rendez-vous en fabrique
cinquante. E1.7 vit dans le back-office existant, donc n'attend ni la maquette ni les
portes des nouvelles applications.

## 12. Travailler sur la branche

- **Une base à part.** Migrer la base de développement commune depuis cette branche
  empêcherait l'API de `dev` de démarrer. Le dossier de la branche vise ses propres bases
  de développement et de test ; les noms sont à régler en E1.1, avant la première
  migration.
- **Fusionner `dev` dans la branche souvent**, au moins à chaque sous-lot : `CLAUDE.md`,
  le schéma Prisma et le journal bougent tous les jours.
- **Une migration peut vieillir.** Tant qu'elle n'a été jouée nulle part ailleurs, on
  redate les migrations de la branche après les dernières de `dev`, juste avant la
  fusion. Après, plus jamais.
- **La CI** ne tourne sur cette branche que par une pull request : en ouvrir une en
  brouillon dès E1.1.

## 13. Les écrans — `apps/lfd-backoffice-frontend/src/app/folie-event/`

L'espace « Folie Events », troisième après La Folie Coffee et Folie Shop. À ne pas
confondre avec `/evenements`, les journées d'événement du café.

| Adresse                                 | Ce qu'on y fait                                                                         | Droit                       |
| --------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------- |
| `/folie-event/evenements`               | la liste par semaine, 30 à la fois ; chercher ; créer ; publier des brouillons ensemble | `folie_event_programme`     |
| `/folie-event/evenements/:id`           | un bandeau (état, remplissage, scanner), puis six onglets ; copier                      | `folie_event_programme`     |
| `/folie-event/rendez-vous`              | la liste des rendez-vous                                                                | `folie_event_programme`     |
| `/folie-event/rendez-vous/nouveau`      | régler un rendez-vous ; aucune date n'est créée                                         | `folie_event_programme` (é) |
| `/folie-event/rendez-vous/:id`          | le calendrier : préparer, ajouter un jour, publier ensemble, régler un jour             | `folie_event_programme`     |
| `/folie-event/rendez-vous/:id/modifier` | modifier : l'aperçu, puis enregistrer                                                   | `folie_event_programme` (é) |
| `/folie-event/lieux`, `/themes`         | les fiches, dans un panneau ; un thème se copie vers une autre société                  | `folie_event_programme`     |
| `/folie-event/societes`                 | qui gère quelle société, une case par société                                           | `folie_event_settings`      |

(é) : l'écriture. Sinon, lire ouvre l'écran, et les gestes demandent l'écriture.

- **Les contrats** vivent dans `packages/contracts/backoffice/src/folie-event/` ; l'API
  les importe, et ses schémas d'entrée les tiennent (`satisfies z.ZodType<…>`).
- **Chaque carte s'enregistre seule** et l'événement est relu ensuite ; une saisie en
  cours dans une autre carte reste, tant que ce qu'elle montre n'a pas changé.
- **Un refus reste sous les yeux**, dans la carte ou le panneau qui l'a reçu : la liste
  de ce qui manque pour publier, les dates qui bloquent une modification.
- **Modifier un rendez-vous** : toucher à la saisie efface l'aperçu ; on n'enregistre
  que ce qu'on a vu.
- **Les délais d'un rendez-vous** se saisissent en jours (page, ouverture de la vente)
  et en heures (fermeture), et partent en minutes.
