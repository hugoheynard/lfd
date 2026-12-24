# Les textes légaux partagés

**État** : bâti sur `feat/folie-event-seating` (2026-12-24), pas en production : le moteur, l'écran « Textes légaux » de
Folie Events, les pages publiques du site, la case avant de payer et avant de prendre un billet. Les textes eux-mêmes
sont à écrire et à relire par un juriste. La Folie Coffee garde ses propres textes
([`cgv-par-audience.md`](cgv-par-audience.md)) ; les déménager est le lot L3 de
[`plan-textes-legaux-partages.md`](plan-textes-legaux-partages.md).

## En simple

Un texte légal a **un brouillon** et **des versions publiées**.

- On corrige le brouillon autant qu'on veut : rien ne change en ligne.
- **Publier** grave une version, avec son numéro. Elle ne change plus jamais, et se relit toujours, même remplacée.
- Les **CGV** sont à la société qui vend : chacune a les siennes. Les CGU, la confidentialité et les mentions légales
  valent pour tout le site.

```mermaid
flowchart LR
  B["Brouillon"] -->|Enregistrer| B
  B -->|Publier| V2["Version 2, en ligne"]
  V1["Version 1, gardée"] -.->|remplacée par| V2
  A["Achat d'hier"] --> V1
  N["Achat d'aujourd'hui"] --> V2
```

**Qui écrit quoi.** Le droit « Textes légaux » se règle dans les rôles du personnel. Il ouvre les CGV des sociétés que
la personne gère. Un texte du site engage toutes les sociétés : il faut les gérer **toutes** pour l'écrire.

**Ce qu'on coche.**

| Ce que fait la personne                | Ce qu'elle accepte                                         |
| -------------------------------------- | ---------------------------------------------------------- |
| Payer des billets, revendus compris    | Les CGV du vendeur et les conditions d'entrée de la soirée |
| S'inscrire à une soirée gratuite       | Les CGU du site                                            |
| Prendre une invitation par un lien     | Les CGU du site                                            |
| Accepter un billet qu'on lui donne     | Les CGU du site                                            |
| Remettre son billet en vente           | Les CGU du site                                            |
| Recevoir un billet offert par l'équipe | Rien : son billet est déjà dans son e-mail                 |

**Sans CGV publiées, une société ne vend pas** : son événement payant ne se met pas en ligne, un tarif gratuit en ligne ne
devient pas payant, et « payer » est refusé. Sans CGU publiées, il n'y a rien à cocher.

Si un texte change pendant l'achat, on demande de le relire. Une fois le paiement engagé, on ne redemande rien.
L'e-mail des billets mène à la version acceptée, pas à celle du jour.

**Où.** Dans l'espace Folie Events, « Textes légaux ». Sur le site : `/mentions-legales`, `/cgu`, `/confidentialite`, au
pied de chaque page, et `/textes/<version>` pour relire une version précise.

---

# La technique

## Le bloc

`apps/lfd-api/src/legal-texts/`, schéma `legal_texts`. Aucune route, aucun droit, aucun fait au journal : il ne sait ni
qui vend, ni qui peut écrire. L'application le vérifie, puis demande.

- `channels/gestures/` : `LegalTexts`, écrire et publier, dans la transaction de l'appelant.
- `channels/readings/` : `PublishedLegalTexts`, la version en vigueur et une version par son identifiant ;
  `LegalDrafts`, les brouillons.
- Un texte se désigne par l'application, un **détenteur** opaque et une nature (`sales_terms`, `terms_of_use`, `privacy`,
  `legal_notice`). Pour Folie Events, le détenteur est la société, ou `site`.

Un déclencheur refuse tout `UPDATE` et tout `DELETE` sur `published_version`. Chaque version porte l'empreinte SHA-256
de son texte. Écrire et publier portent la version vue : un écran périmé se refuse.

## Folie Events

`apps/lfd-api/src/folie-event/programme/legal/`. `LegalDesk` tient le mur : une société qu'on ne gère pas répond 404, un
texte du site réservé répond 409. Un texte du site s'inscrit au journal de **chaque** société, car le journal se lit
société par société.

- `GET /folie-event/admin/legal`, `PUT` et `POST …/publish` sous `sales-terms/:société` et `site/:nature`.
- `GET /folie-event/public/legal/site/:nature` et `…/published/:id`, sans compte. Un brouillon n'est jamais servi.

Le droit `folie_event_legal` s'accorde à l'écran ; aucune migration ne le donne.

## La case

- `ticketing/terms/` confronte ce que l'écran montrait à ce qui est en vigueur. Il lit les versions par
  `programme/channels/terms-in-force.ts` : la billetterie ne connaît pas `legal-texts`.
- **L'achat.** `PUT /folie-event/public/selections/:id/terms` garde l'acceptation sur la sélection : l'écran de la carte
  rappelle « payer » à chaque rechargement, sans corps. « Payer » la relit tant qu'aucun paiement n'est rattaché, et la
  commande en porte la copie (`terms_version_id`, `terms_accepted_at`, `terms_entry`). Les conditions d'entrée se
  comparent par une empreinte, que l'écran renvoie telle quelle.
- **Sans paiement.** `termsVersionId`, facultatif, dans le corps. La version et l'instant vont sur `registration`,
  `offer_link_claim`, `ticket_transfer` ou `resale_listing`. Une inscription rejouée n'est jamais refusée parce que le texte
  a changé, et la version n'entre pas dans son empreinte.
- Case manquante : 400. Version dépassée ou d'un autre vendeur : 409, l'écran relit et décoche. Vendeur sans CGV : 409.
- Les colonnes sont nulles pour ce qui existait avant : rien n'est inventé.

**Avant de déployer** : publier les CGV de chaque société qui vend. Un événement payant déjà en ligne sans elles refuse
les paiements.
