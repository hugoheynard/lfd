# Les clés des billets, créées par le serveur

> 📝 **Plan, 2026-12-26. Rien n'est bâti.** À faire avant la mise en ligne
> ([`plan-mise-en-ligne.md`](plan-mise-en-ligne.md), étape 1) : aucune clé n'est posée, aucun vrai
> billet n'existe, il n'y a donc rien à reprendre. Contredit par `vitruve` le 2026-12-26 : ses onze
> objections, dont trois bloquantes, sont dans le texte.

# Partie 1 — L'explication simple

Deux clés protègent la billetterie : l'une signe le **QR** des billets, l'autre les **liens** envoyés
par e-mail (« mes billets », le lien d'un convive, le lien d'une invitation). Aujourd'hui, il faudrait
les fabriquer à la main et les coller dans GitHub.

**Demain, le serveur les crée lui-même**, à son premier démarrage, et les range chiffrées en base.

```mermaid
flowchart LR
  A["Premier démarrage"] --> B["Le serveur crée<br/>les deux clés"]
  B --> C["Elles servent"]
  C -->|"Changer la clé"| D["La nouvelle est prête,<br/>elle sert 48 h plus tard"]
  D --> E["L'ancienne reconnaît<br/>toujours ses billets"]
  C -->|"Clé volée"| F["Remplacée tout de suite,<br/>les téléphones refusent<br/>ses billets"]
```

| Geste au back-office | Quand                    | Ce qui arrive aux billets et aux liens déjà envoyés                                  |
| -------------------- | ------------------------ | ------------------------------------------------------------------------------------ |
| **Changer la clé**   | par précaution           | rien : ils marchent toujours                                                         |
| **Retirer la clé**   | elle a été volée, ou vue | ils ne marchent plus ; il faut renvoyer les billets, l'écran le dit avant de valider |

**Pourquoi 48 heures d'attente.** Un téléphone de la porte garde les clés avec sa liste, pour marcher
sans réseau. Une clé de QR neuve qui servirait aussitôt lui serait inconnue s'il n'a pas rechargé. La
clé des liens n'a pas ce problème : elle change tout de suite.

**Retirer une clé pendant une soirée.** Les téléphones connectés l'apprennent en trente secondes
environ. Un téléphone sans réseau l'ignore jusqu'à son retour. Les personnes déjà entrées restent
comptées : leur billet ne resservira pas.

**Rien ne change tout seul.** Une rotation automatique ajouterait un risque un soir d'événement.

## Le point faible à connaître

Les clés seront chiffrées avec `FIELD_ENCRYPTION_KEY`, celle qui protège déjà les coordonnées
bancaires. 🔴 **Hugo n'a plus sa valeur** : elle n'existe que dans GitHub, qui ne la rend pas
([`todo-cle-de-chiffrement-des-champs.md`](../todos/todo-cle-de-chiffrement-des-champs.md),
2026-11-22). Si elle disparaissait :

- **les QR déjà envoyés marcheraient toujours** : la moitié qui les vérifie n'est pas secrète, elle se
  range en clair ;
- les liens déjà envoyés cesseraient de marcher ;
- les inscriptions et les ventes s'arrêteraient, sans débiter personne, jusqu'à ce que tu cliques sur
  « Créer une clé neuve ». « Retrouver mes billets » renverrait alors de bons liens.

Le serveur ne se refait pas de clé tout seul dans ce cas : si la valeur est seulement fausse un moment,
il suffit de la corriger, et rien n'est perdu.

La billetterie s'en remettrait donc d'un clic. Les coordonnées bancaires, non : ce sujet reste le plus
pressé des deux, et il ne dépend pas de ce plan.

## Ce que Hugo doit trancher

| #   | Question                              | Proposition                                                                                                                                                           |
| --- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Combien de temps avant de servir ?    | **48 heures pour le QR, aussitôt pour les liens.** Un téléphone chargé avant et jamais reconnecté depuis verrait « signature non vérifiable » sur les billets récents |
| 2   | Qui peut changer ou retirer une clé ? | **Un droit à part**, accordé à l'écran, à toi seul au départ : retirer une clé annule des QR de toutes les sociétés                                                   |

# Partie 2 — La technique

## 1. Ce qui existe, ouvert le 2026-12-26

| Fait                                                                                                                                                                                    | Où                                                                                | Conséquence                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Quatre ports lisent les clés, **tous synchrones** : `TicketSigner`, `TicketVerificationKeys`, `AccessTokens`, `GuestLinkTokens` ; un cinquième, `OfferLinkTokens`, dans les invitations | `ticketing/keys/domain/`, `ticketing/invitations/domain/`                         | on garde ces ports : une vingtaine d'appelants ne changent pas    |
| Le QR porte le numéro de sa clé, `<kid>.<billet>.<signature>`, et plusieurs clés publiques sont déjà admises                                                                            | `ed25519-ticket-signer.ts`                                                        | le format du QR ne change pas                                     |
| Les trois jetons de lien n'ont pas de numéro de clé ; les liens de convive et d'invitation signent sous une clé dérivée                                                                 | `hmac-access-tokens.ts`, `hmac-guest-link-tokens.ts`, `hmac-offer-link-tokens.ts` | on essaie chaque clé admise : le format ne change pas non plus    |
| « Mes billets » signe le QR **à la lecture** ; un e-mail le fige à la demande                                                                                                           | `list-my-tickets.ts`, `folie-event-mails.ts`                                      | un renvoi réémet ; un e-mail en attente part avec l'ancien        |
| La porte, devant une clé inconnue, recharge la liste entière et rejuge une fois, **si elle a du réseau**                                                                                | `apps/folie-event-door/src/app/data/judge.ts`, `door.ts`                          | seul le hors réseau demande le délai                              |
| Un coffre AES-256-GCM scelle un champ, avec l'empreinte de sa clé                                                                                                                       | `platform/crypto/aes-gcm-field-cipher.ts`                                         | réemployé tel quel ; ni variable ni secret de plus                |
| Une seule instance de l'API, deux pendant un déploiement                                                                                                                                | `wrangler.jsonc` (`max_instances: 1`)                                             | la création se protège quand même d'une course                    |
| `TicketingKeysMissingInterceptor` ne couvre pas tout : ni les achats et sélections, ni les routes de l'équipe, ni les balayages, ni le webhook de paiement                              | `ticketing/keys/http/`                                                            | attendre le chargement au démarrage, pas seulement là (§ 4)       |
| `TICKET_MAIL_PROVIDERS` est monté dans **deux** modules, parce qu'il est sans état                                                                                                      | `ticketing.module.ts`, `ticketing-readings.module.ts`                             | le trousseau a son propre module, sinon il y en aurait deux (§ 4) |
| Le téléphone lit les changements régulièrement ; cette réponse ne porte **aucune clé**                                                                                                  | `list-door-changes.ts`                                                            | elle doit en porter, sinon un retrait ne l'atteint pas (§ 5)      |
| Un passage reçu garde son premier classement ; un QR qui ne se vérifie pas est `unknown`, et son billet **n'est pas marqué entré**                                                      | `record-door-passages.ts`, `door-passage.ts`                                      | le serveur doit savoir lire une clé retirée (§ 5)                 |

**Écarté : dériver les clés de `FIELD_ENCRYPTION_KEY`**, comme les liens d'annulation. Ce serait sans
table, mais son remplacement est déjà prévu, et il tuerait tous les QR. Une clé aléatoire scellée se
rescelle sans changer.

## 2. La table `folie_event.ticketing_key`

| Colonne                        | Contenu                                                                           |
| ------------------------------ | --------------------------------------------------------------------------------- |
| `id`                           | ULID ; c'est le `kid` du QR                                                       |
| `purpose`                      | `ticket_qr` ou `access_link`                                                      |
| `secret_sealed`                | le secret scellé (§ 3)                                                            |
| `public_spki`                  | la clé publique, en clair ; obligatoire pour `ticket_qr`, absente sinon (`CHECK`) |
| `signs_from`                   | l'instant où elle commence à signer                                               |
| `created_at`, `created_by`     | `created_by` absent : créée par le serveur                                        |
| `withdrawn_at`, `withdrawn_by` | posés ensemble (`CHECK`) ; une clé retirée ne revient pas, sa ligne reste         |

**La clé qui signe** est, par usage, la dernière `signs_from` passée, non retirée et lisible ; **à
défaut, la plus ancienne qui attend**. Ce repli couvre deux trous : une requête dont l'heure, gelée à
son arrivée, précède la création de la clé ; et une clé en service retirée ou illisible pendant qu'une
autre attend.

| Clé                                   | Signe           | Vérifie un QR                             | Vérifie un lien |
| ------------------------------------- | --------------- | ----------------------------------------- | --------------- |
| en service, ou remplacée              | la dernière     | oui                                       | oui             |
| en attente                            | non, sauf repli | oui                                       | oui             |
| illisible (la clé du coffre a changé) | non             | oui, par sa partie publique               | non             |
| incohérente (§ 3)                     | non             | non                                       | non             |
| retirée                               | non             | **au dépôt des passages seulement** (§ 5) | non             |

Aucun état « courante » n'est écrit : rien à basculer à l'heure dite, donc rien à oublier.

Un agrégat `TicketingKeyRing`, un par usage, tient les règles : une seule clé en attente à la fois ;
une clé retirée ne revient pas ; retirer la dernière clé **lisible** en crée une autre dans la même
transaction. Il ne connaît pas les secrets, mais chaque clé lui arrive avec sa lisibilité. Les clés
neuves viennent d'un port `TicketingKeyMaker`, déjà scellées.

## 3. Le secret scellé

Le scellé contient `{ purpose, kid, secret }`, pas le secret nu : le coffre n'attache pas un scellé à
sa ligne, et une valeur recopiée d'une ligne à l'autre s'ouvrirait. À l'ouverture, on vérifie l'usage,
le `kid`, et que la clé publique rangée est bien celle de la privée. Un écart rend la ligne
« incohérente » : elle ne sert plus à rien, vérification comprise, et cela se journalise sans la valeur.
Un scellé qu'on ne sait pas ouvrir est autre chose : la ligne est « illisible », et sa partie publique
vérifie encore, sans pouvoir être confrontée à la privée.

**Ce que ça protège** : une copie de la base sans la clé du coffre ne fabrique aucun billet.
**Ce que ça ne protège pas** : le serveur compromis, et quelqu'un qui **écrit** dans la base. Ce
dernier pourrait y ajouter une clé publique, mais aussi bien un billet : la porte ne laisse entrer que
les billets de sa liste.

🔴 Ni un secret, ni un scellé dans une réponse, un journal ou un message d'erreur. L'écran montre la
date, l'auteur et les huit premiers caractères du `kid`.

## 4. En mémoire, et quand ça se relit

`TicketingKeyring` (infrastructure) garde les clés ouvertes ; les cinq ports le lisent, avec `Clock`
pour savoir laquelle signe. 🔴 **Il vit dans un module à lui, `TicketingKeysModule`, que les deux autres
importent** : un seul trousseau par processus, tenu par un test sur l'application montée. Deux
exemplaires, et un report de séance enverrait des QR signés d'une clé retirée.

- **Au démarrage**, on attend le chargement **cinq secondes au plus**, puis l'API sert quoi qu'il
  arrive. 🔴 Une panne ici n'empêche jamais l'API de démarrer : la boutique ne dépend pas de la
  billetterie. Tout ce qui signe hors d'une route publique trouve donc ses clés prêtes.
- **Si ce premier essai a échoué**, l'intercepteur réessaie avant de répondre, et couvre désormais aussi
  les achats, les sélections et les routes de l'équipe ; le balayage des sélections réessaie d'abord.
  Toujours sans clé : 503, sans rien écrire.
- 🔴 **On ne débite personne sans pouvoir faire son billet** : `PaySelectionHandler` appelle
  `assertReady()` avant de créer le paiement, comme l'inscription le fait déjà. Un paiement confirmé
  pendant une panne relit les clés, sans en créer ; s'il n'y en a toujours pas, il échoue en entier et
  le rejeu de Stripe le reprend.
- **Après un geste**, le gestionnaire relit lui-même, **hors transaction, et attend** : `AfterCommit`
  avale les échecs. Si la relecture échoue, l'écran dit « enregistré, pas encore appliqué :
  recommencez », et recommencer relit.
- **Un `kid` inconnu** fait relire la base une fois avant d'être jugé, hors transaction, et au plus une
  fois toutes les dix secondes : un faux QR ne doit pas coûter une lecture à chaque passage.
- **Toutes les cinq minutes**, avec le balayage des sélections : le filet.

⚠️ **Pendant un déploiement**, l'instance qui s'éteint peut garder une clé retirée jusqu'à son arrêt : le
balayage n'atteint que l'autre. Ne pas retirer une clé pendant un déploiement ; le runbook le dira.

**Créer au premier démarrage** : dans une transaction, un verrou consultatif par usage, relire, insérer
**seulement s'il n'existe aucune ligne** pour cet usage. S'il y en a mais qu'aucune n'est lisible, rien
ne se crée : erreur au journal, alerte sur l'écran, et le geste « Créer une clé neuve ». Une clé du coffre
fausse le temps d'un déploiement ne laisse ainsi ni clé parasite ni lien mort.

## 5. Les gestes

| Route (sous `/folie-event/admin`)     | Effet                                                                                                                                   |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `GET ticketing-keys`                  | par usage : les clés, leur état (sert, prête le…, reconnaît encore, retirée, illisible)                                                 |
| `POST ticketing-keys/:purpose/rotate` | une clé neuve : 48 h plus tard pour le QR, aussitôt pour les liens ou si aucune n'est lisible ; refusé si une attend déjà, avec sa date |
| `POST ticketing-keys/:id/withdraw`    | retire la clé ; s'il n'en reste aucune lisible, une neuve signe aussitôt                                                                |

Les deux `POST` portent l'identifiant de la demande : rejouée, elle relit les clés et ne crée rien.

**À la porte, quand une clé est retirée**

- La séance **et** la réponse des changements portent `verificationKeys` et `withdrawnKids`, deux champs
  en plus. Le téléphone remplace ses clés à chaque lecture. Un QR d'une clé retirée s'affiche « billet à
  faire renvoyer », sans recharger la liste à chaque scan.
- 🔴 **Le serveur, lui, vérifie encore ces QR quand on lui dépose un passage** : la personne est déjà
  entrée, il doit marquer son billet. Sinon, le QR réémis ferait entrer quelqu'un d'autre. Refuser est le
  travail du téléphone, avant ; enregistrer est celui du serveur, après.
- Un téléphone hors réseau accepte la clé retirée jusqu'à son retour. L'écran le dit.

**Le reste**

- Un droit neuf, `folie_event_keys`, ajouté **sans être accordé**. Les clés servent toutes les sociétés :
  le mur par société ne s'y applique pas, d'où le droit à part.
- Deux faits au journal, `folie_event.ticketing_key.rotated` et `.withdrawn` : auteur, usage, `kid`.
- **Retirer demande de recopier un mot**, après lecture des conséquences : pour le QR, « tous les billets
  signés par cette clé seront refusés à l'entrée » ; pour les liens, les trois sortes de liens meurent.
- ⚠️ **Les e-mails déjà demandés gardent l'ancien QR** et peuvent repartir jusqu'à 23 heures après. Après un
  retrait, l'écran dit de renvoyer aussi les billets des dernières vingt-quatre heures.
- Le renvoi reste celui d'aujourd'hui, inscrit par inscrit. Un renvoi à toute une soirée n'existe pas :
  hors de ce plan, à bâtir si le cas se présente.

Écran : une carte dans les réglages de Folie Events, visible avec le droit seul.

## 6. Ce qui disparaît

`FOLIE_EVENT_TICKET_KEYS` et `FOLIE_EVENT_ACCESS_KEY` étaient absentes de GitHub au 2026-12-24
(`plan-mise-en-ligne.md`, § 1) : **le revérifier au début de K1**, puis les retirer **en un seul
commit**, que la porte `runtime-keys` confronte :

- `platform/config/folie-event-keys.ts` et ses tests, `app-config.ts`, `container/worker.ts`,
  `deploy_lfd_api.yml`, `capability-audit.ts`, `startup-report.service.ts`, `test/setup-env.ts`,
  `.env.example` ;
- `secrets-et-variables.md`, la section du runbook **et** son paragraphe « Si l'API refuse de démarrer en
  citant `FOLIE_EVENT_…` », le geste 1 de `plan-mise-en-ligne.md` ;
- le message de `key-errors.ts`, qui renvoie au bulletin de démarrage.

L'API ne peut donc plus refuser de démarrer à cause d'une clé de billet mal formée.
`FOLIE_EVENT_SITE_URL` reste.

## 7. Migration et retour en arrière

Deux migrations additives : la valeur du droit, seule ; puis l'enum, la table et ses contraintes.
Aucune donnée existante n'est touchée. L'ancien code ignore la table. Le droit neuf rejoint la recette
« Revenir avant Folie Events » : elle garde les paquets partagés, donc elle doit encore compiler — **à
réessayer**, comme le 2026-12-26.

[`todo-cle-de-chiffrement-des-champs.md`](../todos/todo-cle-de-chiffrement-des-champs.md) gagne une
ligne : `ticketing_key.secret_sealed` est à resceller avec le reste.

## 8. Les tests

- **Domaine** : une seule clé en attente ; retirer celle qui signe, avec une suivante lisible ou non ; la
  bascule à l'heure dite ; une requête arrivée avant la création.
- **Adaptateurs** : un QR et les trois jetons signés avant un changement s'ouvrent après ; refusés après
  un retrait ; un scellé déplacé d'une ligne à l'autre est refusé ; clé du coffre changée : le QR se
  vérifie toujours, rien ne se crée ; clé du coffre remise : tout resert.
- **e2e** : première création, deux créations simultanées n'en laissent qu'une par usage ; droit exigé ;
  aucun secret dans les réponses ; base en panne au chargement : 503 sur la billetterie, `/health` et la
  boutique répondent ; pas de clé, pas de paiement créé ; un seul trousseau dans l'application montée ;
  un report de séance après un retrait signe sous la clé neuve.
- **La porte** : clé retirée, le téléphone connecté refuse au changement suivant ; un passage déposé
  ensuite marque le billet entré, et le QR réémis dit « déjà entré ».
- **Le harnais** garde `ticketing_key` d'un test à l'autre (`PRESERVED_TABLES`) ; seule la suite des clés la
  vide. Les autres e2e de la billetterie passent sans modification, sauf
  `folie-event-registration-keys`. Les tests unitaires bâtis sur les clés d'aujourd'hui changent de
  construction, pas d'attente : `ticket-keys`, `verification-keys`, `guest-link-tokens`,
  `hmac-offer-link-tokens`, `capability-audit`.

## 9. Les lots

| Lot | Contenu                                                                                                           | Dépend de      |
| --- | ----------------------------------------------------------------------------------------------------------------- | -------------- |
| K1  | Table, agrégat, création, trousseau, cinq ports, garde avant paiement ; les variables et leurs docs disparaissent | la question 1  |
| K2  | Changer, retirer, droit, journal, écran ; les clés dans les changements de la porte                               | K1, question 2 |
| K3  | Runbook des gestes, essai du retour ; `lecteur-de-migrations`                                                     | K2             |
