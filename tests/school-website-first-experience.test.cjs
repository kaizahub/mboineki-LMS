const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const publicHtml = fs.readFileSync("public.html", "utf8");
const appHtml = fs.readFileSync("index.html", "utf8");

const publicScripts = publicHtml.split("<script>").slice(1).map(part => part.split("</script>")[0]);
const publicScript = publicScripts.at(-1);
assert.ok(publicScript, "Public school website renderer must exist");
new vm.Script(publicScript, { filename: "public.html" });

for (const marker of [
  "Sign in to LMS",
  "starterHome",
  "starterAbout",
  "starterContact",
  "__SCHOOL_SLUG__",
  "school-portal-link",
  "hasSavedContent",
  "institution_pages",
  'eq("school_id",school.id)'
]) {
  assert.ok(publicHtml.includes(marker), "Public school website must include: " + marker);
}

for (const marker of [
  'id="schoolWebsiteBackLink"',
  'params.get("school")',
  'link.href = "/i/" + encodeURIComponent(slug)',
  'requestedTenantSlug',
  'This sign-in page belongs to a different institution'
]) {
  assert.ok(appHtml.includes(marker), "LMS sign-in must include: " + marker);
}

console.log("School website-first experience checks passed.");

assert.ok(!appHtml.includes("schoolDirectoryLink"), "Shared LMS sign-in must not expose a cross-school directory link");
assert.ok(!publicHtml.includes('href="/schools">All schools</a>'), "A school website must not link to other tenants");
assert.ok(publicHtml.includes('href="/?school='), "Each school website must link to its own tenant-bound sign-in");
console.log("Single-tenant entry and navigation checks passed.");
