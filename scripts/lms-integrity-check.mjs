import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const read = (file) => fs.readFileSync(file, "utf8");
const migrationsDir = "supabase/migrations";
const migrations = fs.readdirSync(migrationsDir).filter((name) => name.endsWith(".sql"));
const versions = new Map();
for (const name of migrations) {
  const version = name.match(/^(\d+)_/)?.[1];
  if (!version) throw new Error("Migration has no numeric version prefix: " + name);
  const prior = versions.get(version);
  if (prior) throw new Error("Duplicate Supabase migration version " + version + ": " + prior + " and " + name);
  versions.set(version, name);
}

const index = read("index.html");
const edge = read("supabase/functions/tenant-admin/index.ts");
const academic = read("academic-centre.js");
const accountMigration = read(path.join(migrationsDir, "202611150019_reconcile_duplicate_initial_migrations_and_account_integrity.sql"));
const weeklyMigration = read(path.join(migrationsDir, "202611150009_optional_assessment_marking_and_weekly_repair.sql"));

for (const status of ["ACTIVE", "DISABLED", "PENDING", "SUSPENDED"]) {
  if (!accountMigration.includes("'" + status + "'")) throw new Error("Account migration is missing status " + status);
}
if (!accountMigration.includes("profiles_master_super_admin_identity_check")) throw new Error("Master identity database constraint is missing.");
if (!accountMigration.includes("subject_topics") || !accountMigration.includes("school_logos_master_insert")) throw new Error("Migration reconciliation must preserve both previously duplicated migration feature sets.");

if (/MASTER_ADMIN_EMAIL|masterEmail/.test(index)) throw new Error("Frontend must not use a hard-coded email as Master Super Admin authority.");
if (!index.includes('String(profile.platform_role || "").toUpperCase() === "MASTER_SUPER_ADMIN"')) throw new Error("Sign-in must trust profiles.platform_role for Master identity.");
if (!index.includes('["DISABLED", "SUSPENDED"].includes(accountStatus)')) throw new Error("Sign-in must reject both disabled and suspended accounts.");
if (!edge.includes('"ACTIVE", "DISABLED", "SUSPENDED"')) throw new Error("Tenant account status endpoint is missing SUSPENDED.");
const profileWrite = edge.indexOf('.update({ status }).eq("id", targetId)');
const authWrite = edge.indexOf('admin.auth.admin.updateUserById(', profileWrite);
if (profileWrite < 0 || authWrite < 0 || profileWrite > authWrite || !edge.includes("rollbackError")) {
  throw new Error("Account status changes must update the profile first and roll it back if Auth fails.");
}
for (const rpc of ["repair_global_academic_term_weeks", "repair_school_academic_term_weeks"]) {
  if (!academic.includes(rpc) || !weeklyMigration.includes(rpc)) throw new Error("Weekly repair UI/database RPC mismatch: " + rpc);
}
if (!academic.includes("window.academicOpenWeekly=async") || !academic.includes("window.academicRefreshWeekly=()=>window.academicOpenWeekly()")) {
  throw new Error("Weekly learning entry point or refresh handler is missing.");
}

const scriptTags = [...index.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
let inlineScripts = 0;
for (const [, attributes, code] of scriptTags) {
  if (/\bsrc\s*=/.test(attributes)) continue;
  const type = attributes.match(/\btype\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
  if (type && !["text/javascript", "application/javascript", "module"].includes(type)) continue;
  if (!code.trim()) continue;
  new vm.Script(code, { filename: "index-inline-" + (++inlineScripts) + ".js" });
}

console.log("LMS integrity checks passed.");
console.log("Checked " + migrations.length + " uniquely versioned SQL migrations, account-role invariants, account status synchronization, weekly repair RPC wiring, and " + inlineScripts + " inline browser scripts.");
