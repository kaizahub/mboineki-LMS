FROM nginx:alpine

COPY . /usr/share/nginx/html/

COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["/bin/sh", "-c", "set -eu; : \"${SUPABASE_URL:?SUPABASE_URL is missing}\"; : \"${SUPABASE_ANON_KEY:?SUPABASE_ANON_KEY is missing}\"; printf 'window.APP_CONFIG = { SUPABASE_URL: \"%s\", SUPABASE_ANON_KEY: \"%s\" };\\n' \"$SUPABASE_URL\" \"$SUPABASE_ANON_KEY\" > /usr/share/nginx/html/runtime-config.js; echo 'Runtime configuration generated successfully.'; exec nginx -g 'daemon off;'"]
