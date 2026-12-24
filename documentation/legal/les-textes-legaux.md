# Les textes légaux partagés

**État** : le moteur, l'écran « Légal » de Folie Events et les pages publiques du site sont bâtis sur
`feat/folie-event-seating` (lot L1, 2026-12-24). La case à l'achat est le lot L2 de
[`plan-textes-legaux-partages.md`](plan-textes-legaux-partages.md). La Folie Coffee garde encore ses propres textes
([`cgv-par-audience.md`](cgv-par-audience.md)).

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
