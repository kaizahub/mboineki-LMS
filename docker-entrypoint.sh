#!/bin/sh
set -eu

if [ -z "${SUPABASE_URL:-}" ]; then
  echo "ERROR: SUPABASE_URL is missing"
  exit 1
fi

if [ -z "${SUPABASE_ANON_KEY:-}" ]; then
  echo "ERROR: SUPABASE_ANON_KEY is missing"
  exit 1
fi

cat > /usr/share/nginx/html/runtime-config.js <<EOF
window.APP_CONFIG = {
  SUPABASE_URL: "${SUPABASE_URL}",
  SUPABASE_ANON_KEY: "${SUPABASE_ANON_KEY}"
};
EOF

echo "Runtime configuration generated successfully."

exec nginx -g 'daemon off;'
