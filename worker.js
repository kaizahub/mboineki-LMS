/**
 * eSchool Cloudflare Worker.
 *
 * Serves the existing LMS files as static assets while supplying Supabase's
 * public browser configuration at runtime. Privileged keys are never exposed.
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Runtime browser configuration: values are supplied in Cloudflare settings.
    if (url.pathname === "/runtime-config.js") {
      const config = {
        SUPABASE_URL: String(env.SUPABASE_URL || "").trim(),
        SUPABASE_ANON_KEY: String(
          env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || ""
        ).trim()
      };

      return new Response(`window.APP_CONFIG = ${JSON.stringify(config)};\n`, {
        headers: {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "no-store, no-cache, must-revalidate",
          "Pragma": "no-cache",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }

    // Preserve the old retired portal route.
    if (url.pathname === "/portal.html") {
      return Response.redirect(new URL("/", url).toString(), 302);
    }

    // Preserve institution short URLs while serving the existing public page.
    // The visitor's browser URL remains /i/<school-slug>[/<page-slug>], so
    // public.html can continue reading the original pathname.
    if (url.pathname === "/i" || url.pathname.startsWith("/i/")) {
      const publicPage = new URL("/public.html", url);
      return env.ASSETS.fetch(new Request(publicPage, request));
    }

    // All other requests are served by the repository's existing static files.
    return env.ASSETS.fetch(request);
  }
};
