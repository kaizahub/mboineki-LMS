const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

function loadOrderingHelper(name, parameter = "list") {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = html.match(new RegExp("function " + escaped + "\\(" + parameter + "\\)\\s*\\{([\\s\\S]*?)\\n\\}"));
  assert.ok(match, name + " helper must exist in index.html");
  return new Function(parameter, match[1]);
}

test("lesson ordering puts most recently updated lesson first", () => {
  const newestLessonsFirst = loadOrderingHelper("newestLessonsFirst");
  const lessons = [
    { id: "old", created_at: "2026-01-01T00:00:00Z" },
    { id: "new", created_at: "2026-02-01T00:00:00Z" },
    { id: "updated", created_at: "2025-01-01T00:00:00Z", updated_at: "2026-03-01T00:00:00Z" }
  ];
  assert.deepEqual(newestLessonsFirst(lessons).map(x => x.id), ["updated", "new", "old"]);
  assert.deepEqual(lessons.map(x => x.id), ["old", "new", "updated"], "input array must not be mutated");
});

test("legacy lessons without timestamps retain reverse insertion order", () => {
  const newestLessonsFirst = loadOrderingHelper("newestLessonsFirst");
  const lessons = [{ id: "first" }, { id: "second" }, { id: "third" }];
  assert.deepEqual(newestLessonsFirst(lessons).map(x => x.id), ["third", "second", "first"]);
});

test("new content ordering uses timestamps and newest insertion as fallback", () => {
  const newestContentFirst = loadOrderingHelper("newestContentFirst", "nodes");
  const nodes = [
    { id: "old", createdAt: "2026-01-01T00:00:00Z" },
    { id: "new", createdAt: "2026-02-01T00:00:00Z" },
    { id: "legacy-a" },
    { id: "legacy-b" }
  ];
  assert.deepEqual(newestContentFirst(nodes).map(x => x.id), ["new", "old", "legacy-b", "legacy-a"]);
});

test("both expanded and legacy database queries request descending creation order", () => {
  const queries = [...html.matchAll(/\\.order\\("created_at",\\s*\\{\\s*ascending:\\s*(true|false)\\s*\\}\\)/g)];
  assert.ok(queries.length >= 2, "both lesson loading paths should define an order");
  assert.ok(queries.every(match => match[1] === "false"), "lesson queries must be newest-first");
});

test("new structured nodes record creation and update timestamps", () => {
  assert.ok((html.match(/createdAt:now/g) || []).length >= 3);
  assert.ok((html.match(/updatedAt:now/g) || []).length >= 3);
});
