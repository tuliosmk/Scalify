#!/bin/sh
set -eu

: "${VERBO_JANGA_DATABASE_URL:?Configure VERBO_JANGA_DATABASE_URL no Coolify}"
if [ -n "${VERBO_JANGA_CA_PEM:-}" ]; then
    umask 077
    PGSSLROOTCERT="$(mktemp)"
    printf '%s\n' "$VERBO_JANGA_CA_PEM" > "$PGSSLROOTCERT"
    export PGSSLROOTCERT
else
    : "${PGSSLROOTCERT:?Configure VERBO_JANGA_CA_PEM ou PGSSLROOTCERT no Coolify}"
fi
exec python /app/server.py --supabase --require-initialized --host 0.0.0.0 --port 8000 --secure-cookie
