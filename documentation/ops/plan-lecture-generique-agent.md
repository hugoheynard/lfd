# L'agent lit tout le back-office — plan

> **État : décidé dans son but (Hugo, 2026-12-16 : « que tu puisses tout lire
> quand je pose une question, écrire dans un second temps »), pas bâti.**

## En bref

Quand Hugo pose une question, l'agent doit pouvoir lire la réponse sans
parcourir les écrans. L'écran `/outils-agent` gagne deux outils : l'un cherche
quelle lecture existe, l'autre la fait. Ils passent par la session de Hugo,
donc par ses droits. Ils ne savent pas écrire.

```mermaid
flowchart LR
  Q["Question de Hugo"] --> F["read_find<br/>quelle route répond ?"]
  F --> G["read_get<br/>GET seulement, route du manifeste"]
  G --> A["API · droits du compte"]
  A --> T["Réponse réduite aux champs demandés"]
```

## 1. Ce qui existe (vérifié le 2026-12-16)

- Neuf trousses WebMCP sur `/outils-agent`, chacune bornée à un domaine
  ([`outils-agent.md`](outils-agent.md)). Les commandes et les factures ne s'y
  lisent que **par un compte client** (`account_orders`, `account_invoices`) :
  rien ne liste les commandes d'un jour, ni ne lit la comptabilité, le fournil
  ou le colisage.
- `staff-auth.interceptor.ts` attache le jeton à tout appel vers notre API :
  un outil de la page en hérite, et l'agent ne voit aucun jeton.
- `StaffAccessGuard` refuse une route que le compte n'a pas le droit de lire.

Relevé par lecture syntaxique des `*.controller.ts` :

| Lectures (`@Get`)                                       | Nombre |
| ------------------------------------------------------- | ------ |
| en tout                                                 | 630    |
| sous `@AdminSurface` ou `@AdminSelfSurface`             | 549    |
| dont celles qui exécutent une commande (elles écrivent) | 5      |
| dont celles qui rendent un fichier                      | 84     |
| restantes, en données : **le périmètre du lot 1**       | 464    |

Les cinq qui écrivent tracent un téléchargement bancaire ou une impression :
trois fichiers bancaires de la comptabilité, le compte bancaire d'un essai de
prélèvement, et le bon de transport du comptoir.

## 2. Les deux outils

| Outil       | Entrée                                             | Ce qu'il rend                                                    |
| ----------- | -------------------------------------------------- | ---------------------------------------------------------------- |
| `read_find` | des mots, une ressource de droit                   | les routes qui correspondent, leurs paramètres, leur description |
| `read_get`  | une route du manifeste, ses paramètres, des champs | la réponse, réduite aux champs demandés et bornée en taille      |

- **Une réponse coupée le dit**, avec le nombre d'éléments omis : une liste
  tronquée en silence ferait répondre faux.
- **Les trousses existantes restent** : leur texte est meilleur pour leur domaine.
- **Un appel à la fois**, pas de balayage : chaque lecture de production coûte.

## 3. Ce qui empêche d'écrire

1. `read_get` n'a pas de paramètre de méthode : il n'émet que des `GET`.
2. Il refuse une route absente du **manifeste**, généré depuis les contrôleurs.
   Le chemin est composé depuis le gabarit, chaque paramètre encodé : une
   valeur ne peut pas viser une autre route.
3. La génération écarte toute lecture qui exécute une commande.
4. Une porte, `agent-read-manifest`, échoue si le manifeste ne dit plus les
   contrôleurs.

⚠️ Ces gardes évitent une **erreur** de l'agent. Elles n'arrêtent pas un agent
hostile : la session de Hugo, elle, sait écrire (même limite que
[`outils-agent-droits.md`](../droits-et-permissions/outils-agent-droits.md)).

### Ce qui empêche l'annuaire de dériver du code

Personne n'écrit l'annuaire à la main, et il ne recopie aucun paramètre :

1. **Les filtres viennent du schéma que le serveur applique.** Le générateur
   suit `ZodQuery(adminOrdersQuerySchema)` jusqu'au schéma importé et le
   convertit. Un filtre ajouté au schéma est dans l'annuaire.
2. **La porte régénère et compare**, au pre-push et en CI : un contrôleur ou un
   schéma changé sans régénérer est refusé. Elle doit donc lire aussi les
   paquets de contrats, pas seulement les contrôleurs.
3. **L'API sert son propre annuaire.** Embarqué dans le front, il pourrait
   décrire une autre version que l'API en ligne, puisque les deux se déploient
   séparément. Servi par l'API, il part avec le code qu'il décrit. Cela coûte
   une route de lecture.
4. **Ce que le générateur ne sait pas lire le fait échouer**, jamais un
   paramètre omis en silence. Les quarante `@Query("nom")` sans schéma y sont
   inscrits « texte, non décrit ».

## 4. Ce qui sort vers l'agent

Une réponse lue entre dans la conversation, donc chez Anthropic : noms,
adresses, téléphones et montants des clients compris. C'est déjà vrai d'un
écran lu dans Chrome, mais l'outil en rend plus, plus vite.

Proposition : le lot 1 écarte les fichiers (dont les exports bancaires), et une
liste écrite dans le générateur écarte les routes qui rendraient un secret ou
un IBAN entier. **À vérifier route par route en bâtissant**, en commençant par
`/admin/companies/:companyId/bank-account`, `/mandate`, `/admin/export-keys` et
`/admin/accounting/payment-links`.

## 5. Les lots

1. **Le manifeste** : générateur, porte, exclusions.
2. **Les deux outils** sur `/outils-agent`, leurs tests, et la garde de l'écran.
   Une route d'API neuve, qui sert l'annuaire ; aucune migration.
3. **L'essai** en local dans Chrome avec le pont, puis sur de vraies questions.
   Le pont se pose encore à la main à chaque session : sa recette devient une
   skill du dépôt.
4. **Plus tard** : les PDF et CSV, les lectures servies par un `POST`.
5. **L'écriture**, dans un plan à part : des gestes nommés un par un, jamais un
   « écrire n'importe quelle route ».

## 6. Pas encore vérifié

- Qu'aucun _handler_ de lecture n'écrit ni n'appelle un tiers : le relevé ne
  lit que les contrôleurs.
- La taille réelle des réponses, qui fixe la borne de `read_get`.
- L'extraction des schémas Zod par le générateur, pas encore essayée.
- La forme des **réponses** : l'annuaire décrit les entrées seulement.

**Éprouvé le 2026-12-16** : le pont dans Chrome, en local. Les 80 outils
s'enregistrent ; `accounts_search`, `account_orders` et `ops_health` répondent.
Il se repose après chaque rechargement de la page.
