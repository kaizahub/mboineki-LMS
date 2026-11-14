#!/bin/sh
set -eu

echo "Starting Mboineki LMS..."

echo "Checking Supabase environment variables..."

if [ -z "${SUPABASE_URL:-}" ]; then
  echo "ERROR: SUPABASE_URL is missing"
  exit 1
fi

if [ -z "${SUPABASE_ANON_KEY:-}" ]; then
  echo "ERROR: SUPABASE_ANON_KEY is missing"
  exit 1
fi

echo "Generating runtime-config.js..."

cat > /usr/share/nginx/html/runtime-config.js <<EOF
window.APP_CONFIG = {
  SUPABASE_URL: "${SUPABASE_URL}",
  SUPABASE_ANON_KEY: "${SUPABASE_ANON_KEY}"
};
EOF

if [ ! -s /usr/share/nginx/html/runtime-config.js ]; then
  echo "ERROR: runtime-config.js was not generated"
  exit 1
fi

echo "SUCCESS: runtime-config.js generated."

exec nginx -g 'daemon off;'
