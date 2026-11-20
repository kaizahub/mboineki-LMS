/* Checklist Studio v2 scoring/snapshot utilities. Pure functions, browser/Node compatible. */
(function (root) {
  "use strict";
  function calculate(items, answers) {
    if (!Array.isArray(items) || !items.length) throw new Error("At least one scored item is required.");
    let maximum = 0, earned = 0, na = 0;
    const normalized = items.map((item) => {
      const max = Number(item.max);
      if (!Number.isFinite(max) || max <= 0) throw new Error("Each item maximum must be a positive number.");
      const answer = answers && answers[item.id] || {};
      const outcome = String(answer.outcome || "GS").toUpperCase();
      if (!["SC", "GS", "NA", "PART"].includes(outcome)) throw new Error("Invalid scoring outcome.");
      if (outcome === "NA") { na++; return { id: item.id, text: String(item.text || ""), max, outcome, awarded: null }; }
      maximum += max;
      let awarded = outcome === "SC" ? max : outcome === "GS" ? 0 : Number(answer.awarded);
      if (!Number.isFinite(awarded)) throw new Error("Partial mark must be a number.");
      if (awarded < 0 || awarded > max) throw new Error("Awarded mark must be within item bounds.");
      earned += awarded;
      return { id: item.id, text: String(item.text || ""), max, outcome, awarded };
    });
    return { items: normalized, earned, maximum, na, percent: maximum ? Math.round(earned / maximum * 10000) / 100 : 0 };
  }
  function snapshot(record) { return JSON.parse(JSON.stringify(record)); }
  const api = { calculate, snapshot };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.ChecklistStudioV2Core = api;
})(typeof window !== "undefined" ? window : globalThis);
