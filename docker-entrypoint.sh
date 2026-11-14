
#!/bin/sh
set -eu

: "${SUPABASE_URL:?SUPABASE_URL is missing in Render}"
: "${SUPABASE_ANON_KEY:?SUPABASE_ANON_KEY is missing in Render}"

printf 'window.APP_CONFIG = { SUPABASE_URL: "%s", SUPABASE_ANON_KEY: "%s" };\n' \
  "$SUPABASE_URL" "$SUPABASE_ANON_KEY" \
  > /usr/share/nginx/html/runtime-config.js

exec nginx -g 'daemon off;'
