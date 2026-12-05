const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const publicHtml = fs.readFileSync("public.html", "utf8");
const appHtml = fs.readFileSync("index.html", "utf8");

const publicScript = [...publicHtml.matchAll(/<script>([\\s\\S]*?)<\\/script>/g)].at(-1)?.[1];
assert.ok(publicScript, "Public school website renderer must exist");
new vm.Script(publicScript, { filename: "public.html" });

assert.match(publicHtml, /Sign in to LMS/);
assert.match(publicHtml, /starterHome/);
assert.match(publicHtml, /starterAbout/);
assert.match(publicHtml, /starterContact/);
assert.match(publicHtml, /__SCHOOL_SLUG__/);
assert.match(publicHtml, /school-portal-link/);
assert.match(publicHtml, /hasSavedContent/);
assert.match(publicHtml, /institution_pages/);
assert.match(publicHtml, /eq\("school_id",school.id\)/);

assert.match(appHtml, /id="schoolWebsiteBackLink"/);
assert.match(appHtml, /params\.get\("school"\)/);
assert.match(appHtml, /\/i\/\" \+ encodeURIComponent\(slug\)/);

console.log("School website-first experience checks passed.");
