# Texte — Politique de confidentialité (à saisir au back-office)

> **État : publié en base au moins pour le paragraphe géocodage** (Hugo, 2026-10-07 ;
> le dépôt ne voit pas la base, le reste du texte n'est pas attesté). Projet d'origine du 2026-09-29. Rédigé pour le document légal
> `privacy` (Contenu › Mentions légales › Confidentialité), à partir du modèle
> collé par Hugo et de ce que l'application traite **réellement** (relu dans le
> dépôt le même jour). Plan : [`plan-page-confidentialite.md`](plan-page-confidentialite.md).
>
> **Comment le saisir.** Chaque `##` ci-dessous est **un paragraphe** du
> back-office : son titre est le titre du paragraphe, le texte qui suit en est
> le corps. Le corps est du **texte brut** : les retours à la ligne sont
> gardés, rien d'autre (pas de gras, pas de tableau) — d'où les listes à tirets.
> Le titre du document : **« Politique de confidentialité »**.
>
> **Avant publication :**
>
> - remplacer chaque `[À COMPLÉTER : …]` — **aucune valeur n'a été inventée** ;
> - trancher chaque `[À VÉRIFIER : …]` — une affirmation du texte qui dépend
>   d'un fait que le dépôt ne montre pas (région d'un prestataire, par exemple) ;
> - **les durées de conservation sont des engagements** : l'application ne
>   purge aujourd'hui ni les comptes inactifs ni les journaux (plan, §5.4).
>   Soit on bâtit ces purges, soit on ajuste les durées à ce qui est tenu ;
> - **la suppression** : le texte décrit la voie par e-mail, la seule qui
>   existe. Il ne promet pas de bouton « Supprimer mon compte » ;
> - **le géocodage** (ajouté le 2026-09-29, plan de tournée, lot 7) : le
>   paragraphe sur la Base Adresse Nationale et la ligne de conservation sont
>   dans ce fichier ; **le texte publié vit en base** (document légal
>   `privacy`), il faut l'y reporter au back-office. Une empreinte SHA-256
>   d'une adresse se retrouve en essayant des adresses : c'est une
>   pseudonymisation, pas une anonymisation — le texte ne dit pas
>   « irréversible » pour cette raison. Les 365 jours sont **tenus par
>   une purge nocturne** depuis le 2026-10-06
>   ([`rgpd-purge-du-geocodage.md`](rgpd-purge-du-geocodage.md)) — à
>   condition que le Worker et son jeton soient déployés ;
> - faire **relire par un juriste** : l'application traite des paiements et des
>   coordonnées bancaires. Ce texte n'est pas un avis juridique.

---

## Qui sommes-nous

La présente politique explique comment [À COMPLÉTER : raison sociale], [À COMPLÉTER : forme juridique] au capital de [À COMPLÉTER : montant] euros, immatriculée au registre du commerce et des sociétés de [À COMPLÉTER : ville] sous le numéro [À COMPLÉTER : SIREN], dont le siège social est situé [À COMPLÉTER : adresse complète] (ci-après « La Folie Coffee », « nous »), traite les données personnelles des personnes qui utilisent la boutique en ligne La Folie Coffee, sur le site et dans l'application mobile (ci-après « le service »).

Nous agissons en qualité de responsable du traitement au sens du règlement (UE) 2016/679 du 27 avril 2016 (« RGPD ») et de la loi n° 78-17 du 6 janvier 1978 relative à l'informatique, aux fichiers et aux libertés.

Pour toute question relative à vos données personnelles, vous pouvez nous écrire :

- par courrier électronique : [À COMPLÉTER : adresse dédiée, par exemple confidentialite@…] ;
- par courrier postal : [À COMPLÉTER : raison sociale], Protection des données, [À COMPLÉTER : adresse].

[À VÉRIFIER : si un délégué à la protection des données (DPO) a été désigné, indiquer ici ses coordonnées ; sinon, retirer cette ligne.]

## Les données que nous traitons

Nous ne collectons que les données nécessaires au service. Selon la manière dont vous l'utilisez, il s'agit des catégories suivantes.

Votre identité et vos coordonnées :

- nom, prénom, adresse électronique, numéro de téléphone.

Votre connexion au service :

- l'identifiant technique que nous attribue notre prestataire d'authentification ;
- si vous choisissez un mot de passe : il est confié à notre prestataire d'authentification, qui le conserve sous une forme chiffrée et irréversible (hachage). Nous n'y avons jamais accès et ne pouvons pas le lire ;
- si vous créez une clé d'accès (« passkey ») : uniquement sa partie publique. La clé privée reste sur votre appareil et ne nous est jamais transmise ;
- si vous vous connectez avec Google ou avec Facebook : les seules informations que vous acceptez de partager au moment de la connexion, à savoir vos nom, prénom, adresse électronique et, le cas échéant, votre photo de profil, ainsi qu'un identifiant propre à notre service. Nous n'avons accès ni à votre mot de passe Google ou Facebook, ni à vos publications, ni à vos contacts, et nous ne publions jamais rien en votre nom.

Si vous commandez pour une entreprise (compte professionnel) :

- les informations de l'entreprise : raison sociale, enseigne, forme juridique, numéro SIRET, numéro de TVA intracommunautaire, extrait Kbis ;
- les adresses de facturation et de livraison, ainsi que les consignes de livraison que vous nous confiez ;
- les personnes rattachées au compte de l'entreprise et leurs rôles ;
- lorsque vous choisissez le prélèvement, les coordonnées bancaires de l'entreprise (IBAN) et le mandat de prélèvement SEPA.

Vos commandes et vos paiements :

- le contenu, les montants, les dates et le statut de vos commandes, le mode et le créneau de retrait ou de livraison, vos factures ;
- pour un paiement par carte : la carte est saisie directement chez notre prestataire de paiement. Nous ne recevons ni ne conservons jamais votre numéro de carte complet ; nous recevons seulement le résultat du paiement.

Votre fidélité :

- les points ou avantages acquis et utilisés, lorsque vous participez au programme de fidélité.

Les échanges avec nous :

- les messages que vous nous adressez et les notes que notre équipe commerciale prend pour assurer le suivi de votre compte professionnel.

Les données techniques :

- l'adresse IP, le type d'appareil et de navigateur, ainsi que les journaux techniques nécessaires à la sécurité et au bon fonctionnement du service.

Nous ne traitons aucune donnée dite sensible (santé, opinions, origine, etc.). Les informations d'allergènes affichées sur nos produits décrivent les produits, pas les personnes.

## Pourquoi nous les traitons, et sur quel fondement

Chaque traitement repose sur l'une des bases légales prévues à l'article 6 du RGPD.

Pour exécuter le contrat qui nous lie, ou les démarches préalables à sa conclusion :

- créer et gérer votre compte, vous permettre de vous connecter ;
- ouvrir et gérer le compte de votre entreprise ;
- prendre, préparer, facturer et vous remettre ou vous livrer vos commandes, y compris organiser nos tournées de livraison et situer votre adresse de livraison sur une carte ;
- encaisser vos paiements, y compris par prélèvement ;
- gérer votre programme de fidélité ;
- vous adresser les messages liés à votre compte et à vos commandes (confirmation, disponibilité, facture, retrait).

Pour respecter nos obligations légales :

- établir et conserver les factures et les pièces comptables ;
- répondre aux demandes des autorités habilitées.

Pour nos intérêts légitimes, sans jamais prévaloir sur vos droits :

- assurer la sécurité du service, prévenir la fraude et les abus ;
- améliorer le service à partir de statistiques de fonctionnement ;
- pour les professionnels uniquement : vous présenter nos offres et suivre la relation commerciale, dans le respect des règles applicables à la prospection entre professionnels. Vous pouvez vous y opposer à tout moment.

Avec votre consentement, retirable à tout moment :

- vous adresser des offres commerciales par courrier électronique si vous êtes un particulier ;
- vous connecter avec Google ou Facebook, si vous choisissez cette méthode.

Nous ne vendons pas vos données. Nous ne les utilisons pas pour de la publicité ciblée et ne prenons aucune décision produisant des effets juridiques à votre égard sur le seul fondement d'un traitement automatisé.

## Qui reçoit vos données

Vos données sont accessibles aux seules personnes de notre équipe qui en ont besoin pour leur mission (service client, préparation, livraison, comptabilité), chacune dans la limite de ses droits d'accès.

Elles sont aussi traitées, pour notre compte et sur nos instructions, par les prestataires techniques suivants, liés à nous par des engagements de confidentialité et de sécurité conformes à l'article 28 du RGPD :

- Cloudflare — hébergement du site, de l'application et des documents (factures, bons de commande, pièces justificatives) — [À VÉRIFIER : localisation des données] ;
- Prisma (Prisma Postgres) — hébergement de la base de données — [À VÉRIFIER : région d'hébergement] ;
- Okta (Auth0) — authentification et connexion au service — [À VÉRIFIER : région du tenant] ;
- Stripe — paiement en ligne et prélèvement ; lors d'un paiement par carte, vos nom et adresse électronique lui sont transmis pour rattacher le paiement à votre compte client chez Stripe (Stripe ne vous envoie aucun reçu) — [À VÉRIFIER : entité et localisation] ;
- Resend — envoi des courriers électroniques — [À VÉRIFIER : localisation] ;
- Functional Software, Inc. (Sentry) — détection des erreurs techniques et mesure des performances du site et de l'application ; ne reçoit ni votre nom, ni vos coordonnées, ni votre adresse IP, seulement la nature de l'erreur, la page concernée (sans ses paramètres) et votre type de navigateur — données hébergées dans l'Union européenne (Allemagne) ;
- Google — connexion avec Google, si vous choisissez cette méthode ;
- Meta Platforms Ireland Limited — connexion avec Facebook, si vous choisissez cette méthode.

Pour situer une adresse de livraison sur une carte lorsque vous ne nous en avez pas donné le point GPS, nous interrogeons la Base Adresse Nationale, le service public de géocodage de l'État (api-adresse.data.gouv.fr) — [À VÉRIFIER : opérateur du service]. Seules la voie, le code postal et la ville de l'adresse de livraison lui sont transmis : ni votre nom, ni vos coordonnées, ni le contenu de votre commande. Si vous avez renseigné le point GPS de votre adresse, elle n'est jamais transmise.

Nous pouvons enfin communiquer vos données aux autorités administratives ou judiciaires lorsque la loi l'exige, ainsi qu'à notre expert-comptable et à nos commissaires aux comptes pour les besoins de la tenue et du contrôle de la comptabilité.

## Transferts hors de l'Union européenne

Certains de nos prestataires peuvent traiter des données en dehors de l'Espace économique européen, notamment aux États-Unis. Dans ce cas, le transfert est encadré par l'une des garanties prévues par le RGPD : une décision d'adéquation de la Commission européenne (dont le cadre de protection des données UE–États-Unis, lorsque le prestataire y adhère) ou les clauses contractuelles types adoptées par la Commission européenne, complétées si nécessaire de mesures supplémentaires.

Vous pouvez obtenir une copie de ces garanties en nous écrivant à l'adresse indiquée dans la section « Qui sommes-nous ».

## Combien de temps nous les conservons

Nous conservons vos données le temps nécessaire aux finalités décrites ci-dessus, puis nous les supprimons ou les anonymisons.

- Compte et données de connexion : tant que votre compte est actif, puis [À VÉRIFIER : 3 ans] après votre dernière connexion.
- Compte professionnel et informations de l'entreprise : pendant la relation commerciale, puis [À VÉRIFIER : 3 ans] après sa fin.
- Commandes et factures : 10 ans à compter de la clôture de l'exercice, conformément à l'article L. 123-22 du code de commerce.
- Coordonnées bancaires et mandat de prélèvement : pendant la durée du mandat, puis 13 mois après le dernier prélèvement pour permettre les contestations prévues par la réglementation bancaire.
- Données de prospection des professionnels : 3 ans après le dernier contact de votre part.
- Journaux techniques et de sécurité : [À VÉRIFIER : 12 mois].
- Position géographique d'une adresse de livraison obtenue par géocodage : 365 jours, puis elle est effacée et redemandée si besoin. Nous ne la conservons pas avec l'adresse en clair : seul un condensé de l'adresse (une empreinte calculée, qui ne se relit pas comme une adresse) lui est associé.
- Données nécessaires à la gestion d'une demande d'exercice de vos droits : le temps de la traiter, puis la durée de prescription applicable.

## Vos droits

Conformément au RGPD et à la loi Informatique et Libertés, vous disposez des droits suivants sur vos données :

- droit d'accès : savoir quelles données nous détenons et en obtenir une copie ;
- droit de rectification : faire corriger des données inexactes ou incomplètes ;
- droit à l'effacement : obtenir la suppression de vos données, dans les limites prévues par la loi (voir « Suppression des données ») ;
- droit à la limitation du traitement ;
- droit d'opposition, notamment à la prospection commerciale, à tout moment et sans justification ;
- droit à la portabilité : recevoir les données que vous nous avez fournies dans un format structuré et couramment utilisé ;
- droit de retirer votre consentement à tout moment, sans remettre en cause les traitements déjà effectués ;
- droit de définir des directives sur le sort de vos données après votre décès.

Vous pouvez modifier directement la plupart de vos informations depuis votre espace client. Pour exercer vos autres droits, écrivez-nous à l'adresse indiquée dans la section « Qui sommes-nous ». Nous pouvons vous demander de justifier de votre identité en cas de doute raisonnable. Nous vous répondons dans un délai d'un mois, prolongeable de deux mois compte tenu de la complexité ou du nombre de demandes ; nous vous en informerions alors.

Si vous estimez, après nous avoir contactés, que vos droits ne sont pas respectés, vous pouvez introduire une réclamation auprès de la Commission nationale de l'informatique et des libertés (CNIL), 3 place de Fontenoy, TSA 80715, 75334 Paris Cedex 07, ou en ligne sur www.cnil.fr.

## Suppression des données

> ⚠️ Ce paragraphe est la **section requise** `dataDeletion` (plan, §4) : c'est
> sur lui que pointe l'URL donnée à Meta, `…/confidentialite#suppression-des-donnees`.
> Le saisir dans le paragraphe créé par « Créer la section », pas dans un
> paragraphe ordinaire.

Vous pouvez demander à tout moment la suppression de votre compte et des données qui s'y rattachent, que vous vous soyez inscrit avec un mot de passe, une clé d'accès, Google ou Facebook.

Pour le faire, écrivez-nous à [À COMPLÉTER : adresse dédiée] depuis l'adresse électronique associée à votre compte, en indiquant pour objet « Suppression de mes données ». Si vous écrivez depuis une autre adresse, nous vous demanderons de confirmer votre identité avant d'agir.

Nous traitons votre demande dans un délai d'un mois à compter de sa réception et vous confirmons par courrier électronique la suppression effectuée.

Ce qui est supprimé : votre compte, vos informations d'identité et de contact, vos méthodes de connexion et leur lien avec Google ou Facebook, vos préférences et votre programme de fidélité.

Ce qui est conservé, parce que la loi nous l'impose : les factures et les pièces comptables de vos commandes, pendant la durée légale de 10 ans. Elles sont alors détachées de votre compte et ne servent plus qu'à nos obligations comptables et fiscales. Si vous êtes rattaché à un compte professionnel, les données de l'entreprise elle-même sont conservées tant qu'elle reste cliente ; seules les vôtres sont supprimées.

Si vous vous êtes connecté avec Facebook, vous pouvez également retirer à tout moment l'accès de notre service à votre compte Facebook : dans Facebook, ouvrez Paramètres et confidentialité, puis Paramètres, puis Apps et sites web, sélectionnez La Folie Coffee et choisissez Supprimer. Cette démarche coupe l'accès de notre service à votre compte Facebook ; pour effacer aussi les données que nous détenons, adressez-nous la demande décrite ci-dessus.

## Cookies et traceurs

Le service n'utilise que les cookies et technologies similaires strictement nécessaires à son fonctionnement : maintenir votre session de connexion, sécuriser les échanges et conserver le contenu de votre panier. Conformément à l'article 82 de la loi Informatique et Libertés, ces traceurs ne nécessitent pas votre consentement.

Nous n'utilisons aucun cookie publicitaire ni aucun outil de suivi à des fins de publicité ciblée. [À VÉRIFIER : confirmer qu'aucun outil de mesure d'audience ne tourne sur la boutique. Si l'un est ajouté, il faudra un bandeau de consentement et une mise à jour de cette section.]

## Sécurité

Nous mettons en œuvre des mesures techniques et organisationnelles adaptées pour protéger vos données contre la perte, l'accès non autorisé, la divulgation ou l'altération, notamment :

- le chiffrement des échanges (HTTPS) ;
- une authentification confiée à un prestataire spécialisé : les mots de passe y sont conservés sous forme hachée, jamais par nous, et la connexion par clé d'accès ne transmet aucun secret ;
- un accès aux données limité aux seules personnes qui en ont besoin, selon des droits définis par rôle ;
- le cloisonnement des données de chaque entreprise cliente ;
- la traçabilité des opérations sensibles.

Aucun système n'étant parfaitement sûr, nous vous informerons, ainsi que la CNIL, dans les conditions prévues par le RGPD si une violation de données présentait un risque pour vos droits et libertés.

## Mineurs

Le service s'adresse aux personnes majeures et aux professionnels. Nous ne collectons pas sciemment de données concernant des mineurs de moins de 15 ans. Si vous pensez qu'un mineur nous a transmis des données, écrivez-nous : nous les supprimerons.

## Modifications de cette politique

Nous pouvons faire évoluer cette politique, notamment pour tenir compte d'une évolution du service ou de la réglementation. La date de dernière mise à jour figure en tête de cette page. En cas de modification importante, nous vous en informerons par courrier électronique ou par un message dans le service avant son entrée en vigueur.
