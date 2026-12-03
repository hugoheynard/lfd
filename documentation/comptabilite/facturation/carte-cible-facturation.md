# Carte cible — la société, la facture, l'encaissement

> 🧭 **Carte d'architecture** (écrite le 2026-12-02 avec Hugo, branche
> `feat/invoicing`). Elle dit **où l'on va** et **dans quel ordre**. Les
> plans de chaque étape s'y rattachent ; quand un plan la contredit, **la
> carte prime** et le plan se corrige.
>
> **L'étape 1 est bâtie** sur `feat/invoicing` (lots E1 à E6 de
> [`plan-legal-entities.md`](plan-legal-entities.md), 2026-12-03), pas
> encore dans `dev`. **L'étape 2 est bâtie** sur `feat/invoicing` aussi
> (doc d'état [`le-bloc-invoicing.md`](le-bloc-invoicing.md), 2026-12-03),
> pas encore dans `dev` ; sa conversion des pièces v1 et son nettoyage
> restent à faire. Les étapes 3 et 4 ne sont pas commencées. Tout ne rejoint
> `dev` qu'étape par étape, chacune entière et verte (Hugo : « pas de bouts
> d'update en production »).

# Partie 1 — En simple

Plusieurs applications vendront au nom de la même société. Quatre questions
doivent donc avoir **une seule réponse**, quelle que soit l'application :

| Question                               | Bloc qui répond                                  |
| -------------------------------------- | ------------------------------------------------ |
| **Qui** vend et encaisse ?             | `legal-entities` — la société                    |
| **Quelle facture**, sous quel numéro ? | `invoicing` — la facture                         |
| **Comment** l'argent arrive ?          | `payment` — l'encaissement                       |
| **Quoi** facturer, et **quand** ?      | chaque application (`lafoliecoffee` aujourd'hui) |

```mermaid
flowchart TB
  APP["lafoliecoffee<br/>(et demain d'autres applications)<br/>quoi facturer, quand ; facture libre ;<br/>mode de facturation des clients"]
  INV["invoicing<br/>préfixe et compteur, facture, avoir,<br/>PDF et Factur-X, règlement déclaré"]
  PAY["payment<br/>carte, liens, virements reçus ;<br/>demain mandats, lots, pain.008"]
  LE["legal-entities<br/>la société, son compte créancier,<br/>le gel du titulaire"]
  APP -->|demande une facture| INV
  APP -->|demande un encaissement| PAY
  INV -->|lit la société| LE
  PAY -->|lit le compte créancier| LE
  INV -.->|sujet « invoice » : combien, payé ?| PAY
```

**Une seule règle de sens** : les flèches descendent, de l'application vers
la facture et l'encaissement, puis vers la société. **Rien ne remonte.**
Quand un bloc du bas a besoin d'apprendre quelque chose d'un bloc du haut,
il le reçoit **dans la demande**, ou il **déclare un port** que celui du
haut implémente (la forme de `payment/channels/subjects/` aujourd'hui).

**Une seule règle d'ordre** : on déménage d'abord ce dont tout le monde
dépend, on finit par ce qui dépend de tout. Chaque étape ne s'appuie que sur
des blocs déjà en place.

# Partie 2 — Technique

## 1. Ce que chaque bloc possède

### `legal-entities` — la société

- **Possède** : identité (nom, forme, SIREN, TVA, capital, RCS, adresse),
  logo, en service ou archivée ; compte créancier (ICS, IBAN scellé,
  titulaire, compte proposé puis confirmé par une autre personne) ; le gel
  du titulaire (`first_mandate_issued_at`) et le geste qui le pose. Table
  `legal_entities.legal_entities`, dans son propre schéma Postgres, sans
  aucune clé étrangère qui la vise ; un déclencheur refuse sa suppression.
- **Publie** (`src/legal-entities/channels/`) : les lectures
  `PrintableIdentity`, `CreditorAccountOf`, `EntitiesInService`,
  `EntityLogo`, `EntityRecords`, `EntityNames`, `EntityIds` ; les gestes
  `LegalEntities.declare` et `CreditorFreeze.markFirstMandateIssued` ; les
  faits `legal_entity.*`. Personne d'autre ne lit sa table
  (`lint:prisma-model-ownership`, dette à zéro).
- **Lit** : `platform`, `staff` (qui peut éditer, qui propose, qui confirme).
- **Pourquoi le compte créancier ici, et pas à `payment`** : il appartient à
  la société, s'imprime aussi sur la facture au virement, et `payment` reçoit
  le compte au moment du fichier sans le posséder
  (`payment/le-prelevement-dans-payment.md` § 1). Pourquoi le gel du
  titulaire ici : c'est une règle de la société (« ce que nos débiteurs ont
  autorisé »), sous le même verrou que le compte.

### `invoicing` — la facture

- **Possède** : `invoice_issuer` (préfixe et son gel, mentions de paiement,
  échéance au virement, réglages de la facture libre), le compteur, la
  facture et l'avoir, les pièces citées (`invoice_reference`), le règlement
  déclaré, les téléchargements, le rendu PDF et Factur-X, le lecteur des
  pièces v1.
- **Publie** : le canal `Invoices` (`issue`, `credit`), synchrone, dans
  l'unité de travail de l'appelant ; des lectures nommées (factures d'un
  payeur, impayées, récap) ; les faits `invoice.*`.
- **Lit** : `legal-entities`, `payment` (le sujet `"invoice"`), `staff`,
  `platform`. Pas `mail` : l’e-mail « Votre facture » et ses destinataires
  sont un savoir de l’annuaire, et restent à l’application
  (`le-bloc-invoicing.md` § 1).
- **Ne sait pas** : ce qu'est une commande, un bon pointé, un client de
  l'annuaire. Il reçoit l'acheteur figé, sa sorte et un `payerRef` opaque.

### `payment` — l'encaissement

- **Possède aujourd'hui** : carte, liens, virements reçus.
- **Possèdera** : les mandats du débiteur (son IBAN, la RUM, la séquence, la
  caducité), les lots, le `pain.008`, le calendrier bancaire, les rejets.
- **Lit** : `legal-entities` (le compte créancier, le gel), `mail`,
  `staff`, `platform`.

### `lafoliecoffee` — l'application

- **Garde** : quoi facturer et quand (dossier, clôtures, facture du mois,
  facture carte, avoir de remboursement, Chorus, devis de période) ; la
  **facture libre** (saisie, acheteur ponctuel, devis libre) ; le mode de
  facturation et le moyen des clients ; tant qu'il n'a pas rejoint
  `payment`, le prélèvement et ses réglages (`entity_collection_settings`).
- **Appelle** : `invoicing`, `payment`, `legal-entities`, par leurs canaux.

## 2. Les flèches

| Depuis ↓ vers →  | `legal-entities` | `invoicing`               | `payment` | `lafoliecoffee` |
| ---------------- | ---------------- | ------------------------- | --------- | --------------- |
| `legal-entities` | —                | ✗                         | ✗         | ✗               |
| `invoicing`      | port             | —                         | port      | ✗               |
| `payment`        | port             | ✗ (il déclare les sujets) | —         | ✗               |
| `lafoliecoffee`  | port             | port                      | port      | —               |

Ces cases entrent dans la matrice du CLAUDE.md (§ 3) à la première étape
qui crée le bloc, et dans `lint:context-boundaries` **avant** le premier
fichier déplacé.

**Ce qui traverse en base** : rien vers `legal_entities`. Ses dix-huit clés
étrangères sont retirées (décidé par Hugo le 2026-12-02,
`plan-legal-entities.md` § 8 bis ; lot E5) : une société ne se supprime
jamais — un déclencheur le refuse —, et le geste qui écrit un
`legal_entity_id` lit la société par le canal avant d'écrire. La table vit
dans son schéma `legal_entities` (lot E6) ; une vue `public.legal_entities`
sert l'ancienne image le temps du déploiement et se retire au suivant. Celles vers
`invoice` restent, en **exception écrite**, jusqu'à ce que `invoicing`
décide de son schéma. Les colonnes qui changent de propriétaire sont
**copiées** dans la table du nouveau propriétaire ; l'ancienne colonne reste
en base, sort du schéma Prisma, et l'écart est inscrit dans
`prisma/schema-drift-admitted.json`.

## 3. L'ordre

| Étape | Ce qui se fait                                                                                                                  | Ne dépend que de | Plan                                                                                           | Quand                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **1** | `legal-entities` : la société, son compte, le gel ; `invoice_issuer` et `entity_collection_settings` créées **à l'application** | rien             | [`plan-legal-entities.md`](plan-legal-entities.md)                                             | ✅ bâtie sur `feat/invoicing` (2026-12-03), pas dans `dev` |
| **2** | `invoicing` : pièces citées, corps v2, canal `Invoices` ; la facture, le compteur et `invoice_issuer` déménagent                | 1                | [`le-bloc-invoicing.md`](le-bloc-invoicing.md)                                                 | après 1                                                    |
| **3** | La facture libre, source de l'application                                                                                       | 1, 2             | [`plan-facture-libre.md`](plan-facture-libre.md)                                               | après 2                                                    |
| **4** | Le prélèvement rejoint `payment` (mandats, lots, `pain.008`) ; `entity_collection_settings` le suit                             | 1                | [`../../payment/le-prelevement-dans-payment.md`](../../payment/le-prelevement-dans-payment.md) | quand une deuxième application prélèvera, ou sur décision  |

L'étape 4 attend une décision de conception, déjà notée : un mandat connaît
aujourd'hui la **société cliente**, alors que `payment` ne connaît que des
sujets opaques. Elle ne bloque ni 2 ni 3.

**Chaque étape rejoint `dev` seule, entière** : elle a ses e2e inchangées,
ses portes vertes et ses spécimens identiques. Pour 1, c'est vérifié le
2026-12-03 : le PDF d'une facture émise (Factur-X compris) est le même
octet pour octet avant E1 et après E6, et le `pain.008` d'un prélèvement
d'essai ne diffère que par ses identifiants et son horodatage. Une
étape à moitié faite ne quitte pas la branche.

## 4. Ce que la carte tranche entre les plans

Les trois plans ont été écrits et contredits l'un après l'autre ; ce qui
suit fait foi là où ils divergent.

| Sujet                                           | Tranché                                                                                                                                                                     |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Où vit l'entité                                 | `legal-entities`, pas l'application                                                                                                                                         |
| Le compte créancier                             | avec la société, pas avec `payment`                                                                                                                                         |
| Le gel du titulaire (`first_mandate_issued_at`) | avec la société                                                                                                                                                             |
| Le préfixe, son gel, les trois règles en base   | `invoice_issuer`, née à l'application (étape 1), déménagée avec la facture (étape 2)                                                                                        |
| La clé d'`invoice_issuer`                       | `legal_entity_id`                                                                                                                                                           |
| L'identité et le logo dans la facture           | lus par `invoicing` dans `legal-entities` (`PrintableIdentity`, `EntityLogo`), figés dans le `seller` de la pièce à l'émission ; les pièces v1 les lisent comme aujourd'hui |
| Où vit la facture libre                         | dans l'application, pas dans `invoicing`                                                                                                                                    |
| Les mandats                                     | `payment`, à l'étape 4 ; jamais avec l'entité                                                                                                                               |
| Émettre une facture                             | appel synchrone par le canal, dans la transaction de l'appelant ; les faits pour ce qui suit                                                                                |
| Un service à part (container)                   | pas maintenant ; le critère est une application hors de ce processus                                                                                                        |

## 5. Ce qui fera sortir un bloc de plus

- **Un service à part** pour `invoicing` : le jour où une application qui
  facture ne tourne pas dans ce processus. Préparé par la clé d'intention sur
  `Invoices.issue`.
- **Un schéma Postgres à lui** : `legal-entities` l'a dès son lot E6, sans
  clé étrangère qui le traverse. `invoicing` le jour où il devient un service
  à part ; d'ici là, ses tables restent dans `public`.
