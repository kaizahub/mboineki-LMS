/**
 * Mboineki LMS Cloudflare Worker.
 *
 * Serves the existing LMS static assets, supplies public Supabase settings,
 * resolves verified school domains, and routes public school websites.
 * No privileged Supabase key is read or exposed by this Worker.
 */
const DEFAULT_SUPABASE_URL = "https://nexmtpbwgdnmbtdqpusb.supabase.co";

const RESERVED_CUSTOM_DOMAIN_PATHS = new Set([
  "runtime-config.js", "favicon.svg", "robots.txt", "schools", "schools.html", "platform", "platform.html", "sitemap.xml"
]);

function cleanHost(value) {
  return String(value || "").trim().toLowerCase().replace(/\.$/, "");
}

async function readVerificationTxt(host) {
  const name = "_mboineki-verify." + host;
  const endpoint = new URL("https://cloudflare-dns.com/dns-query");
  endpoint.searchParams.set("name", name);
  endpoint.searchParams.set("type", "TXT");
  const response = await fetch(endpoint, {
    headers: { accept: "application/dns-json" },
    signal: AbortSignal.timeout(4500)
  });
  if (!response.ok) return "";
  const payload = await response.json();
  for (const answer of payload.Answer || []) {
    if (Number(answer.type) !== 16) continue;
    const value = String(answer.data || "").replace(/^"|"$/g, "").replace(/\\"/g, '"');
    const match = value.match(/(?:^|;)\s*mboineki-verification=([a-f0-9-]{32,100})(?:;|$)/i);
    if (match) return match[1];
  }
  return "";
}

async function resolveVerifiedSchool(env, host) {
  const base = String(env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim().replace(/\/$/, "");
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "").trim();
  if (!base || !key) return "";

  const callResolver = async token => {
    const response = await fetch(base + "/rest/v1/rpc/resolve_school_domain", {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ p_domain: host, p_verification_token: token || null }),
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) return "";
    const value = await response.json();
    return typeof value === "string" ? value : "";
  };

  // Verified mappings no longer depend on the TXT record remaining present.
  const alreadyVerified = await callResolver("");
  if (alreadyVerified) return alreadyVerified;

  const token = await readVerificationTxt(host);
  if (!token) return "";
  return await callResolver(token);
}

function isCustomWebsitePath(pathname) {
  if (pathname === "/") return true;
  const parts = pathname.split("/").filter(Boolean);
  if (!parts.length || RESERVED_CUSTOM_DOMAIN_PATHS.has(parts[0])) return false;
  const last = parts[parts.length - 1] || "";
  return !last.includes(".");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/runtime-config.js") {
      const config = {
        SUPABASE_URL: String(env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim(),
        SUPABASE_ANON_KEY: String(
          env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || ""
        ).trim()
      };
      return new Response("window.APP_CONFIG = " + JSON.stringify(config) + ";\n", {
        headers: {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "no-store, no-cache, must-revalidate",
          "Pragma": "no-cache",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }

    if (url.pathname === "/portal.html") {
      return Response.redirect(new URL("/", url).toString(), 302);
    }

    // Public product information is separate from the private LMS sign-in app.
    if (url.pathname === "/platform" || url.pathname === "/platform/") {
      return env.ASSETS.fetch(new Request(new URL("/platform.html", url), request));
    }

    // A verified custom school domain receives its own discovery files.
    // Each sitemap contains only that hostname's public homepage: no tenant
    // directory, school slug list, or other institution URLs are exposed.
    const host = cleanHost(url.hostname);
    if (!host.endsWith(".workers.dev") && (url.pathname === "/robots.txt" || url.pathname === "/sitemap.xml")) {
      try {
        const schoolSlug = await resolveVerifiedSchool(env, host);
        if (!schoolSlug) {
          return new Response("Not found", {
            status: 404,
            headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
          });
        }
        const origin = url.origin;
        if (url.pathname === "/robots.txt") {
          return new Response("User-agent: *\\nAllow: /\\n\\nSitemap: " + origin + "/sitemap.xml\\n", {
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": "public, max-age=300",
              "X-Content-Type-Options": "nosniff"
            }
          });
        }
        const xml = '<?xml version="1.0" encoding="UTF-8"?>\\n' +
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          '<url><loc>' + origin + '/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>' +
          '</urlset>\\n';
        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=300",
            "X-Content-Type-Options": "nosniff"
          }
        });
      } catch (error) {
        console.warn("Custom school discovery file generation failed:", error);
        return new Response("Temporarily unavailable", {
          status: 503,
          headers: { "Cache-Control": "no-store", "Retry-After": "60" }
        });
      }
    }

    // Do not publish a cross-tenant school directory. Each institution is reached
    // only through its own school URL or verified custom hostname.
    if (url.pathname === "/schools" || url.pathname === "/schools/" || url.pathname === "/schools.html") {
      return new Response("Not found", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
      });
    }

    if (url.pathname === "/i" || url.pathname.startsWith("/i/")) {
      const parts = url.pathname.split("/").filter(Boolean);
      const slug = String(parts[1] || "").trim().toLowerCase();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
      }
      const page = String(parts[2] || "home").trim().toLowerCase();
      if (parts.length > 3 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(page)) {
        return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
      }
      const publicUrl = new URL("/public.html", url);
      publicUrl.searchParams.set("school", slug);
      publicUrl.searchParams.set("page", page);
      publicUrl.searchParams.set("canonical_path", "/i/" + slug + (page === "home" ? "" : "/" + page));
      return env.ASSETS.fetch(new Request(publicUrl, request));
    }

    // Cloudflare must first attach the custom hostname to this Worker. The
    // TXT challenge then proves domain control before any school is resolved.
    const host = cleanHost(url.hostname);
    if (!host.endsWith(".workers.dev") && isCustomWebsitePath(url.pathname)) {
      try {
        const slug = await resolveVerifiedSchool(env, host);
        if (slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
          const publicUrl = new URL("/public.html", url);
          publicUrl.searchParams.set("school", slug);
          publicUrl.searchParams.set("canonical_path", url.pathname || "/");
          const page = url.pathname.split("/").filter(Boolean).join("/");
          if (page) publicUrl.searchParams.set("page", page);
          return env.ASSETS.fetch(new Request(publicUrl, request));
        }
      } catch (error) {
        console.warn("Custom school domain resolution failed:", error);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
