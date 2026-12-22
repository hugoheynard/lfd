# syntax=docker/dockerfile:1
# Image de `lfd-route-planner` : le calcul d'itinéraires routiers de la Savoie
# (plan de tournée, lot 8, forme B-ter — L8-C10/C11).
#
# L'IMAGE EST LA CARTE : le graphe `.osrm*` est copié dedans, préparé dans la
# même exécution par `scripts/build-graph.sh`. Le tag de l'image porte la date
# de l'extrait et la version d'OSRM ; revenir à la carte précédente, c'est
# redéployer le tag précédent (documentation/ops/runbook.md).
#
# Construction — le CONTEXTE est le dossier du graphe, jamais le dépôt :
#
#   source apps/lfd-route-planner/osrm-version.env
#   docker build --platform linux/amd64 \
#     --build-arg OSRM_IMAGE="$OSRM_IMAGE" \
#     -f apps/lfd-route-planner/Dockerfile <dossier-du-graphe>
#
# `OSRM_IMAGE` n'a volontairement AUCUN défaut : sa seule source est
# `osrm-version.env`, partagée avec la préparation du graphe. Un défaut ici
# serait une seconde copie de la version, qui dériverait de la première.
ARG OSRM_IMAGE
FROM --platform=linux/amd64 ${OSRM_IMAGE}

WORKDIR /data
# Le graphe MLD (profil car) : `savoie.osrm.*`. Aucun autre fichier du
# contexte n'est lu.
COPY savoie.osrm.* /data/
# Un fichier illisible pour qui construit arrive VIDE, sans erreur, et
# `osrm-routed` meurt au démarrage sur « mapping failed: Invalid argument » :
# la construction échoue ici plutôt qu'en production.
RUN for file in /data/savoie.osrm.*; do \
      [ -s "$file" ] || { echo "carte incomplète : $file est vide"; exit 1; }; \
    done

EXPOSE 5000
# `--max-table-size 200` : le `/table` refuse au-delà de 200 points (100 par
# défaut). Une tournée en compte quelques dizaines ; le client (lfd-api) doit
# refuser nommément avant d'atteindre cette borne (L8-C2).
#
# 🔴 L'index (`.fileIndex`) est servi depuis la MÉMOIRE. `osrm-routed` le projette
# (`mmap`), et le système de fichiers de l'image chez Cloudflare Containers peut
# le refuser. Un système de fichiers en mémoire l'accepte. Les autres fichiers se lisent
# normalement : ils restent dans l'image, par des liens.
#
# Le script essaie plusieurs emplacements et passe au suivant quand
# `osrm-routed` y meurt : le calcul routier ne dépend plus d'un seul disque.
# Écrit ici, et non en fichier à part : le contexte est le dossier du graphe.
COPY --chmod=755 <<'SERVE' /serve.sh
#!/bin/sh
server=
stop() {
  [ -n "$server" ] && kill -TERM "$server" 2>/dev/null
  exit 0
}
trap stop TERM INT

serve_from() {
  mkdir -p "$1" || return 1
  for file in /data/savoie.osrm.*; do
    ln -sf "$file" "$1/" || return 1
  done
  rm -f "$1/savoie.osrm.fileIndex"
  cp /data/savoie.osrm.fileIndex "$1/" || return 1
  echo "carte servie depuis $1"
  osrm-routed --algorithm mld --max-table-size 200 --port 5000 "$1/savoie.osrm" &
  server=$!
  wait "$server"
  echo "osrm-routed s'est arrêté depuis $1 (code $?)"
  server=
}

serve_from /dev/shm/osrm
mkdir -p /mnt/osrm && mount -t tmpfs -o size=128m tmpfs /mnt/osrm && serve_from /mnt/osrm
serve_from /tmp/osrm
echo "aucun emplacement ne permet de servir la carte"
exit 1
SERVE

CMD ["/serve.sh"]
