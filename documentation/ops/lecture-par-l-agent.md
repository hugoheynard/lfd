# L'agent lit tout le back-office

> **État : bâti (2026-12-16), éprouvé en local dans Chrome.** Décidé par Hugo :
> « que tu puisses tout lire quand je pose une question, écrire dans un second
> temps ». L'écriture n'est pas bâtie (§ 6).

## En bref

Quand Hugo pose une question, l'agent lit la réponse sans parcourir les écrans.
L'écran `/outils-agent` porte deux outils : l'un cherche quelle lecture existe,
l'autre la fait. Ils passent par la session de Hugo, donc par ses droits. Ils ne
savent pas écrire.

```mermaid
flowchart LR
  Q["Question de Hugo"] --> F["read_find<br/>quelle lecture répond ?"]
  F --> G["read_get<br/>GET seulement, route de l'annuaire"]
  G --> A["API · droits du compte"]
  A --> T["Réponse réduite aux champs demandés"]
```

## 1. Les deux outils

Code : `apps/lfd-backoffice-frontend/src/app/agent/read-agent-tools.ts`,
l'adresse composée dans `agent-read-request.ts`, le texte rendu dans
`agent-read-text.ts`.

| Outil       | Entrée                                      | Ce qu'il rend                                                                        |
| ----------- | ------------------------------------------- | ------------------------------------------------------------------------------------ |
| `read_find` | des mots, en français ou ceux du chemin     | les lectures qui les portent tous : ce que chacune rend, ses paramètres, ses filtres |
| `read_get`  | un chemin de l'annuaire, paramètres, champs | la réponse, réduite aux champs demandés, 50 éléments par liste sauf demande          |

- **Ce qui manque se dit** : liste coupée, lecture non montrée, champ absent.
  Coupé en silence, l'agent répondrait faux.
- **Une réponse trop longue rend sa forme** (les champs et leur type) au lieu
  d'un morceau, pour que l'appel suivant demande les bons champs.
- **Les autres trousses restent** : leur texte est meilleur pour leur domaine.
- **Un appel à la fois**, pas de balayage : chaque lecture de production coûte.

## 2. L'annuaire ne peut pas dériver du code

`GET /admin/agent-reads` (`apps/lfd-api/src/platform/agent-reads/`) ne lit aucun
fichier généré : l'API décrit ses propres contrôleurs, tels que Nest les a
montés. Chemins, droits, et le schéma **même** que `ZodQuery` applique, converti
en JSON Schema. Un filtre ajouté au schéma est dans l'annuaire au démarrage
suivant, et l'annuaire servi est toujours celui de l'API en ligne.

**Chaque lecture dit ce qu'elle rend**, en une phrase posée sur la route :
`@AgentRead("Les factures et avoirs d'un client")`. L'agent choisit là-dessus, et
la recherche porte sur ces mots. La porte `agent-reads` refuse une lecture sans
phrase, une phrase trop courte, et deux phrases identiques. Elle ne sait pas si
la phrase est **vraie** : qui change ce qu'une route rend relit sa phrase.

Il faut aussi que chaque filtre ait un schéma : la porte `query-schema` le
tient. La réponse ne contient que les lectures permises au compte qui demande.

**Vide veut dire « rien », jamais « inconnu ».** Une lecture qui désigne un sujet
par son identifiant dans l'adresse répond 404 s'il n'existe pas (`CLAUDE.md`,
§ 4). `apps/lfd-api/test/unknown-subject-reads.e2e-spec.ts` appelle chaque
lecture de l'annuaire avec un identifiant inconnu : une route neuve qui répond
200 échoue. Le test ne juge pas les filtres : `/admin/orders?companyId=…` rend
une liste vide pour un client inconnu.

## 3. Ce qui empêche d'écrire

1. `read_get` n'a pas de paramètre de méthode : il n'émet que des `GET`.
2. Il refuse une route absente de l'annuaire. L'adresse est composée depuis le
   gabarit, chaque valeur encodée, `.` et `..` refusés : une valeur ne peut pas
   viser une autre route.
3. **Un `GET` n'écrit pas.** La porte `agent-reads` refuse un `@Get` qui exécute
   une commande, même par une autre méthode du contrôleur, et un handler de
   lecture qui reçoit de quoi écrire. Sortir un fichier bancaire ou imprimer un
   bon laisse une trace : ce sont des `POST`, qui tracent puis rendent le
   fichier. Le cockpit dit lui-même ce qu'il a affiché (`POST
/admin/cockpit/shown`).

⚠️ Ces gardes évitent une **erreur** de l'agent. Elles n'arrêtent pas un agent
hostile : la session de Hugo, elle, sait écrire (même limite que
[`outils-agent-droits.md`](../droits-et-permissions/outils-agent-droits.md)).

## 4. Ce qui sort vers l'agent

Une réponse lue entre dans la conversation, donc chez Anthropic : noms,
adresses, téléphones et montants des clients compris. C'est déjà vrai d'un écran
lu dans Chrome, mais l'outil en rend plus, plus vite.

- **Les fichiers sont hors de l'annuaire**, exports bancaires compris.
- **Les données de santé aussi** : une route marquée `@HealthDataRead` (la fiche de
  service du plan de table, qui porte des allergies) n'y entre pas, et la porte
  `agent-reads` lui refuse une phrase. Aucune autre raison n'écarte une lecture.
- **Les IBAN** : les lectures de l'équipe n'en rendent que les quatre derniers
  chiffres. `read_get` masque en plus tout IBAN entier qu'une note porterait.
- **Les jetons** : un champ dont le nom porte `token`, `secret` ou `password` est
  masqué — lire un jeton de retrait suffit à s'en servir.
- **Les liens de paiement**, eux, sont rendus : ils s'envoient à des clients.

- **Un champ demandé qui n'existe pas** est signalé en tête avec le nom de ceux
  qui existent (« CHAMPS INCONNUS »), jamais leurs valeurs : se corriger ne
  demande pas de relire la réponse entière.

## 5. S'en servir dans Chrome

Aucun navigateur ne fournit WebMCP : l'agent pose une passerelle dans la page.
La recette est la skill du dépôt
[`lire-le-back-office`](../../.claude/skills/lire-le-back-office/SKILL.md).

## 6. Ce qui reste

- **Deux lectures répondent encore 200 à un identifiant inconnu**, nommées dans
  le même test : les décisions de prix d'une référence (le commerce ne connaît
  pas un article en brouillon), et la fiche produit, qui rend `null`. Cette
  dernière bascule en 404 une fois en production l'écran qui sait le lire.
- Les PDF et CSV, et les lectures servies par un `POST`.
- **L'écriture**, dans un plan à part : des gestes nommés un par un, jamais un
  « écrire n'importe quelle route ».
