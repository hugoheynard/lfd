# Cloudflare et les images

> **Doc d'exploitation**, écrite le 2026-10-10 **contre le tableau de bord**
> (compte « Dev@lafoliedouce.com ») et contre une image de production. Elle
> dit ce qui est réglé chez Cloudflare pour servir les images du fonds, et
> comment le vérifier.
>
> Le **métier** des images — le fonds, ses gestes, ses porteurs — vit dans
> [`../mediatheque/mediatheque.md`](../mediatheque/mediatheque.md). L'ensemble
> des buckets R2 (pièces, bons, KBIS) vit dans
> [`architecture-stockage-r2.md`](architecture-stockage-r2.md).

---

## 1. Le chemin d'un octet

```mermaid
flowchart LR
    ADM["Back-office<br/>/mediatheque"] -->|multipart| API["lfd-api<br/>POST /media"]
    API -->|"clé = images/sha256.ext<br/>Cache-Control immuable"| R2[("R2 lfc-media<br/>WEUR")]
    NAV["Navigateur"] -->|"/cdn-cgi/image/width=…,format=auto"| POP["PoP Cloudflare<br/>transformation + cache"]
    POP -.->|"miss, une fois"| R2
```

- **Le dépôt passe par l'API** : un droit, une validation des octets, une
  ligne en base.
- **La lecture ne passe jamais par nous** : le domaine média pointe sur le
  bucket. La sortie R2 est gratuite, et le coût de service ne dépend pas du
  trafic du backend.
- **Aucun écran ne demande l’original** : l’URL est réécrite en transformation
  (`width`, `format=auto`, `fit=scale-down`, `onerror=redirect`) par
  `packages/front-ops/src/media-source.ts`, ou dans la balise par le pipe
  `mediaWidth` (`packages/front-ops/src/media-width.pipe.ts`), qui n’accepte que
  les largeurs communes. La porte `light-images` refuse une balise qui l’oublie.
- **Un e-mail porte une copie réduite, jamais l’original** : publier un e-mail ou
  sa charte, ou s’envoyer un essai, range une copie à deux fois la largeur
  affichée (`MailImageCopier`, qui exige une largeur ; 600 px pour un logo). Ses
  aperçus passent par `withLightImages`, et la porte refuse du HTML posé sans.
- **Un seul chemin sert encore l’original** : le repli `onerror=redirect`, quand
  la transformation échoue (§3).

---

## 2. Ce qui est réglé, et où

Relevé le 2026-10-10 :

| Réglage                     | Où dans le tableau de bord                                    | Valeur                                                                                                                                                                                                                                                     |
| --------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bucket                      | R2 Object Storage → `lfc-media`                               | région **Western Europe (WEUR)**, créé le 2026-08-22                                                                                                                                                                                                       |
| Domaine public              | `lfc-media` → Settings → Custom Domains                       | `media.lafoliecoffee.info`, **Active**, accès **Enabled**                                                                                                                                                                                                  |
| TLS minimum du domaine      | même ligne, « … » → Configure options                         | **1.2** (était 1.0, relevé le 2026-10-10 sur décision de Hugo)                                                                                                                                                                                             |
| CORS                        | `lfc-media` → Settings → CORS Policy                          | `GET`/`HEAD` depuis `https://lfd-backoffice.com`, `https://lfd-backoffice.pages.dev`, `http://localhost:7317` (posé le 2026-10-11) : la frise des couleurs lit les pixels dans un canvas. La boutique n'en a pas besoin : un `<img>` ne lit pas les pixels |
| URL de développement r2.dev | `lfc-media` → Settings → Public Development URL               | **désactivée** — un domaine sert                                                                                                                                                                                                                           |
| Transformations d'images    | Images & Stream → Transformations (zone `lafoliecoffee.info`) | **actives** (cf. §3)                                                                                                                                                                                                                                       |
| Offre Images & Stream       | Images & Stream → Plans                                       | **non souscrite** : palier gratuit (cf. §5)                                                                                                                                                                                                                |
| Ramassage des orphelines    | Workers → `lfd-api` → Settings → Trigger events               | cron `30 3 * * *` (UTC)                                                                                                                                                                                                                                    |

**Un bucket à part, avec son propre jeton.** Le KBIS est privé (URL signée,
`attachment` forcé, aucun cache) ; l'image est publique (URL stable, `inline`,
cache permanent). Un jeton fuité côté images n'ouvre pas les papiers des
clients.

**Configuration de l'API** (`.github/workflows/deploy_lfd_api.yml`) :

| Nom                          | Nature   |
| ---------------------------- | -------- |
| `R2_MEDIA_ENDPOINT`          | variable |
| `R2_MEDIA_BUCKET`            | variable |
| `R2_MEDIA_PUBLIC_BASE_URL`   | variable |
| `R2_MEDIA_ACCESS_KEY_ID`     | secret   |
| `R2_MEDIA_SECRET_ACCESS_KEY` | secret   |

Sans elles, la plateforme démarre quand même : l'usage s'éteint, le bulletin
de démarrage nomme ce qui manque, et le dépôt répond
`MediaStorageUnavailableError`. ⚠️ Un secret posé ne relance rien : il faut
une image neuve du conteneur.

---

## 3. Ce que la transformation rend — mesuré

Le 2026-10-10, sur `products/069d2447….jpg` :

| Demande                                     | Réponse                                                   |
| ------------------------------------------- | --------------------------------------------------------- |
| l'original                                  | `image/jpeg`, **2 471 258 octets**                        |
| `width=360,format=auto` (navigateur récent) | `image/avif`, **8 452 octets**, `cf-resized: internal=ok` |

Le 2026-09-23, sur une autre image : 3,64 Mo → 21,5 Ko en tuile de 720 px
(AVIF), 123 Ko en ouverture de fiche à 1800 px.

- **On ne convertit rien au dépôt** et on ne stocke aucune dérivée : R2 garde
  **un** fichier par image, les dérivées vivent dans le cache de périphérie.
- ⚠️ **Le repli est silencieux.** `onerror=redirect` renvoie l'original si la
  transformation échoue — quota épuisé, réglage défait, panne. La boutique
  redevient lourde, elle ne casse pas, et **rien ne le signale** : seul le
  poids servi le dit (§6).
- ⚠️ Le serveur d'images rétrécit, il n'invente pas de pixels : un original de
  400 px reste flou à 1800.

---

## 4. Le cache

**Depuis le 2026-10-10, une image se dépose avec
`Cache-Control: public, max-age=31536000, immutable`** (`R2MediaStore`).
C'est l'adressage par le contenu qui le permet : une clé ne désigne jamais
deux contenus, donc rien n'est à purger.

⚠️ Avant cette date, aucun dépôt ne posait l'en-tête — alors que
`content-address.ts` justifiait l'adressage par lui. Le domaine servait le
défaut du bucket, `max-age=14400` (4 h). **Les objets déposés avant le
2026-10-10 gardent cet en-tête** : sans conséquence grave (le PoP revient au
bucket toutes les 4 h), et un redépôt du même fichier ne change pas l'objet
existant.

---

## 5. Ce que ça coûte

| Poste                      | Prix                                               | Gratuit chaque mois |
| -------------------------- | -------------------------------------------------- | ------------------- |
| Stockage R2                | 0,015 $/Go-mois (2026-08)                          | 10 Go-mois          |
| Opérations R2 A (écriture) | 4,50 $/million                                     | 1 million           |
| Opérations R2 B (lecture)  | 0,36 $/million                                     | 10 millions         |
| Sortie R2 vers Internet    | **0 $**                                            | —                   |
| Transformations uniques    | 1 $ par 2 000 supplémentaires (relu le 2026-10-10) | **5 000**           |

Le fonds tient dans les paliers gratuits : deux images au bucket le
2026-10-10. Le seul poste qui croît avec le trafic est la transformation —
à peu près quatre uniques par image (deux largeurs × deux rôles), soit le
plafond gratuit vers 1 250 images.

🔵 **Non tranché : que se passe-t-il au-delà de 5 000 ?** L'offre
« Images & Stream » (« à partir de 0 $/mois ») n'est **pas souscrite**. Si le
dépassement exige l'offre, les transformations **s'arrêtent** au lieu de se
facturer — et le repli silencieux du §3 prend le relais. Trois façons de
lever le doute, du moins cher au plus tardif : cliquer « Purchase » sur
l'offre à 0 $ (on verra si une carte est demandée), demander au support, ou
surveiller le poids servi en approchant des 1 250 images.

### 5 bis. Les seuils qu'on surveille

La carte de santé du back-office (**OPS → Santé**, carte « Médiathèque — les
seuils », route `GET /admin/ops/media`) compte les images au fonds et les
juge contre trois limites. Le compte du fonds est la borne supérieure de toute
lecture filtrée : un filtre large n'en lit jamais plus.

| Seuil                            | Mesure                  | Limite                 | Source                                                                  | Geste de sortie            |
| -------------------------------- | ----------------------- | ---------------------- | ----------------------------------------------------------------------- | -------------------------- |
| Transformations Cloudflare       | images × 4 (**estimé**) | 5 000 / mois           | ce document, §5                                                         | souscrire Images & Stream  |
| Tri par emplois, « inutilisées » | images au fonds         | 5 000 images           | [`../mediatheque/mediatheque.md`](../mediatheque/mediatheque.md) §5     | restreindre avant de trier |
| Frise des couleurs               | images au fonds         | 20 000 images (estimé) | [`../mediatheque/mediatheque.md`](../mediatheque/mediatheque.md) §9 bis | pré-agréger la frise       |

Chaque seuil a trois états : **OK** sous 80 % de la limite, **Attention**
à partir de 80 %, **Dépassé** dès que la limite est atteinte (l'image suivante
fait basculer). Le message de l'état porte le geste de sortie. Les constantes
et leur source sont dans `apps/lfd-api/src/ops/media/media-thresholds.ts` ;
la limite du tri y est recopiée de `MAX_RANKED_IMAGES`, qu'`ops` n'a pas le
droit d'importer.

**Quand passer au payant** : quand la carte des transformations passe en
**Attention**, soit vers **1 000 images** au fonds (4 000 transformations
estimées), il est temps de lever le doute du §5 et de souscrire
Images & Stream ; à **1 250 images**, le palier gratuit est atteint et la carte
passe à **Dépassé**. L'estimation compte quatre transformations uniques par
image et par mois ; elle surestime un mois où une partie du fonds n'est pas
vue, et ne mesure rien : le chiffre réel est dans le tableau de bord
Cloudflare (Images → Transformations).

La sonde ne pèse sur rien d'autre : elle a sa propre route, hors de
`/admin/ops/health` et de la readiness — un seuil approché n'est pas une panne.

---

## 6. Vérifier

| Question                                 | Geste                                                                                                         | Ce qui est attendu                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| La transformation marche-t-elle ?        | `curl -sI -H 'Accept: image/avif' https://media.lafoliecoffee.info/cdn-cgi/image/width=360,format=auto/<clé>` | `cf-resized: internal=ok`, `content-type: image/avif`, quelques Ko        |
| Une image neuve est-elle immuable ?      | `curl -sI https://media.lafoliecoffee.info/<clé>`                                                             | `cache-control: public, max-age=31536000, immutable`                      |
| Le ramassage tourne-t-il ?               | Workers → `lfd-api` → Observability, recherche `media/sweep`, 7 jours                                         | des succès quotidiens, 0 erreur (10 succès sur les 7 jours au 2026-10-10) |
| A-t-il plafonné ?                        | le rapport du passage (`capped`) dans le même journal                                                         | `false` ; `true` dit qu'il reste du travail                               |
| Le back-office peut-il lire les pixels ? | `curl -sI -H 'Origin: https://lfd-backoffice.com' https://media.lafoliecoffee.info/<clé>`                     | `access-control-allow-origin: https://lfd-backoffice.com`                 |
| Le domaine refuse-t-il le vieux TLS ?    | R2 → `lfc-media` → Settings → Custom Domains                                                                  | Minimum TLS **1.2**                                                       |

Une clé se lit dans R2 → `lfc-media` → Objects → `images/` (`products/` pour les images déposées avant le renommage du préfixe — [`../mediatheque/mediatheque.md`](../mediatheque/mediatheque.md) §2 —, jusqu'à leur suppression à l'écran).
