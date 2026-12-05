import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workerSource = await readFile(new URL("../worker.js", import.meta.url), "utf8");
const moduleUrl = "data:text/javascript;base64," + Buffer.from(workerSource).toString("base64");
const { default: worker } = await import(moduleUrl);

function mockEnv(fetchAsset) {
  return {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_ANON_KEY: "sb_publishable_test",
    ASSETS: typeof fetchAsset === "function" ? { fetch: fetchAsset } : fetchAsset
  };
}

test("runtime configuration exposes only public browser settings and disables caching", async () => {
  const response = await worker.fetch(new Request("https://eschool.onlinesch.workers.dev/runtime-config.js"), {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    SUPABASE_SERVICE_ROLE_KEY: "must-never-be-exposed",
    ASSETS: { fetch: async () => new Response("asset") }
  });
  const body = await response.text();
  assert.match(body, /SUPABASE_URL/);
  assert.match(body, /sb_publishable_test/);
  assert.doesNotMatch(body, /must-never-be-exposed|SERVICE_ROLE/);
  assert.match(response.headers.get("cache-control"), /no-store/);
});


test("runtime configuration uses the known project URL when the Worker URL variable is absent", async () => {
  const response = await worker.fetch(new Request("https://eschool.onlinesch.workers.dev/runtime-config.js"), {
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    ASSETS: { fetch: async () => new Response("asset") }
  });
  const body = await response.text();
assert.ok(body.includes("https://nexmtpbwgdnmbtdqpusb.supabase.co"));
});

test("public school directory routes are not exposed", async () => {
  for (const path of ["/schools", "/schools/", "/schools.html"]) {
    const response = await worker.fetch(new Request("https://eschool.onlinesch.workers.dev" + path), {
      ASSETS: { fetch: async () => new Response("asset") }
    });
    assert.equal(response.status, 404);
    assert.match(response.headers.get("cache-control"), /no-store/);
  }
});

test("public product route is handled by the Worker before SPA asset fallback", async () => {
  const response = await worker.fetch(new Request("https://eschool.onlinesch.workers.dev/platform"), {
    ASSETS: { fetch: async request => new Response(new URL(request.url).pathname) }
  });
  assert.equal(await response.text(), "/platform.html");
});

test("default workers.dev hostname keeps the LMS root route unchanged", async () => {
  const response = await worker.fetch(new Request("https://eschool.onlinesch.workers.dev/"), {
    ASSETS: { fetch: async request => new Response(new URL(request.url).pathname) }
  });
  assert.equal(await response.text(), "/");
});

test("school short URLs resolve the requested school and page without exposing a directory", async () => {
  const response = await worker.fetch(new Request("https://eschool.onlinesch.workers.dev/i/green-valley-school/admissions"), {
    ASSETS: { fetch: async request => new Response(new URL(request.url).pathname + new URL(request.url).search) }
  });
  assert.equal(await response.text(), "/public.html?school=green-valley-school&page=admissions&canonical_path=%2Fi%2Fgreen-valley-school%2Fadmissions");
});

test("custom domains are resolved only through the verification RPC", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes("cloudflare-dns.com")) {
      return Response.json({ Answer: [{ type: 16, data: '"mboineki-verification=0123456789abcdef0123456789abcdef"' }] });
    }
    if (url.endsWith("/rest/v1/rpc/resolve_school_domain")) {
      const payload = JSON.parse(init.body);
      return Response.json(payload.p_verification_token ? "green-valley-school" : null);
    }
    throw new Error("Unexpected fetch " + url);
  };
  try {
    const assets = { fetch: async request => new Response(new URL(request.url).pathname + new URL(request.url).search) };
    const env = mockEnv(assets);
    const response = await worker.fetch(new Request("https://www.example.com/admissions"), env);
    assert.equal(await response.text(), "/public.html?school=green-valley-school&canonical_path=%2Fadmissions&page=admissions");
    assert.ok(calls.some(c => c.url.includes("cloudflare-dns.com")));
    assert.ok(calls.some(c => c.url.endsWith("/rest/v1/rpc/resolve_school_domain")));
    const rpc = calls.find(c => c.url.endsWith("/rest/v1/rpc/resolve_school_domain") && JSON.parse(c.init.body).p_verification_token);
    assert.equal(JSON.parse(rpc.init.body).p_verification_token, "0123456789abcdef0123456789abcdef");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("custom hostnames cannot resolve without a valid DNS TXT challenge", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    if (String(input).includes("cloudflare-dns.com")) return Response.json({ Answer: [] });
    if (String(input).endsWith("/rest/v1/rpc/resolve_school_domain")) return Response.json(null);
    throw new Error("Unexpected fetch");
  };
  try {
    const response = await worker.fetch(new Request("https://unverified.example.com/"), mockEnv({
      fetch: async request => new Response(new URL(request.url).pathname)
    }));
    assert.equal(await response.text(), "/");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("verified custom domain gets a tenant-only robots file and sitemap", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/rest/v1/rpc/resolve_school_domain")) return Response.json("green-valley-school");
    throw new Error("Unexpected fetch " + url);
  };
  try {
    const env = mockEnv({ fetch: async () => { throw new Error("Static assets must not serve custom-domain discovery files"); } });
    const robots = await worker.fetch(new Request("https://www.greenvalley.example/robots.txt"), env);
    assert.equal(robots.status, 200);
    const robotsText = await robots.text();
    assert.match(robotsText, /User-agent: \*/);
    assert.match(robotsText, /Sitemap: https:\/\/www\.greenvalley\.example\/sitemap\.xml/);
    assert.doesNotMatch(robotsText, /eschool\.onlinesch\.workers\.dev|other-school|green-valley-school/);

    const sitemap = await worker.fetch(new Request("https://www.greenvalley.example/sitemap.xml"), env);
    assert.equal(sitemap.status, 200);
    const xml = await sitemap.text();
    assert.match(xml, /<loc>https:\/\/www\.greenvalley\.example\/<\/loc>/);
    assert.doesNotMatch(xml, /eschool\.onlinesch\.workers\.dev|other-school|green-valley-school/);
    assert.ok(calls.length >= 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("unverified custom domains cannot retrieve school discovery files", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    if (String(input).endsWith("/rest/v1/rpc/resolve_school_domain")) return Response.json(null);
    if (String(input).includes("cloudflare-dns.com")) return Response.json({ Answer: [] });
    throw new Error("Unexpected fetch");
  };
  try {
    const env = mockEnv({ fetch: async () => new Response("fallback asset") });
    for (const path of ["/robots.txt", "/sitemap.xml"]) {
      const response = await worker.fetch(new Request("https://unverified.example" + path), env);
      assert.equal(response.status, 404);
      assert.match(response.headers.get("cache-control"), /no-store/);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
