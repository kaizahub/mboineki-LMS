// Cloudflare Pages Function: supplies the public Supabase client configuration
// at runtime so the same static LMS source can be deployed without rebuilding.
// Set SUPABASE_URL and SUPABASE_ANON_KEY in the Pages project's environment.
export async function onRequestGet({ env }) {
  const config = {
    SUPABASE_URL: String(env.SUPABASE_URL || "https://nexmtpbwgdnmbtdqpusb.supabase.co").trim(),
    SUPABASE_ANON_KEY: String(env.SUPABASE_ANON_KEY || "").trim()
  };

  const body = `window.APP_CONFIG = ${JSON.stringify(config)};\n`;

  return new Response(body, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "Pragma": "no-cache",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
