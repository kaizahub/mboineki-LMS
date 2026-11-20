/* Checklist Studio v2 scoring/snapshot utilities. Pure functions, browser/Node compatible. */
(function (root) {
  "use strict";
  const DEFAULT_GRADE_RULES = [
    { min: 80, grade: "A", remark: "Excellent" },
    { min: 70, grade: "B", remark: "Very good" },
    { min: 60, grade: "C", remark: "Good" },
    { min: 50, grade: "D", remark: "Pass" },
    { min: 0, grade: "F", remark: "Needs improvement" }
  ];
  function normalizeGradeRules(rules) {
    if (!Array.isArray(rules) || !rules.length) throw new Error("A school grading scale is required.");
    const normalized = rules.map(rule => ({
      min: Number(rule.min),
      grade: String(rule.grade || "").trim(),
      remark: String(rule.remark || "").trim()
    }));
    if (normalized.some(rule => !Number.isFinite(rule.min) || rule.min < 0 || rule.min > 100 || !rule.grade)) {
      throw new Error("The school grading scale contains an invalid threshold or grade label.");
    }
    if (new Set(normalized.map(rule => rule.min)).size !== normalized.length || !normalized.some(rule => rule.min === 0)) {
      throw new Error("The school grading scale must have unique thresholds and include a 0% grade.");
    }
    return normalized.sort((a, b) => b.min - a.min);
  }
  function gradeForPercent(percent, rules = DEFAULT_GRADE_RULES) {
    const value = Number(percent);
    if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error("Percentage must be between 0 and 100.");
    const match = normalizeGradeRules(rules).find(rule => value >= rule.min);
    if (!match) throw new Error("No grade matches this percentage in the school grading scale.");
    return { grade: match.grade, remark: match.remark, minimum: match.min };
  }
  function calculate(items, answers, options = {}) {
    if (!Array.isArray(items) || !items.length) throw new Error("At least one scored item is required.");
    const partialCreditRate = options.partialCreditRate === undefined ? 0.5 : Number(options.partialCreditRate);
    if (!Number.isFinite(partialCreditRate) || partialCreditRate < 0 || partialCreditRate > 1) {
      throw new Error("Automatic partial-credit rate must be between 0 and 1.");
    }
    let maximum = 0, earned = 0, na = 0;
    const normalized = items.map((item) => {
      const max = Number(item.max);
      if (!Number.isFinite(max) || max <= 0) throw new Error("Each item maximum must be a positive number.");
      const answer = answers && answers[item.id] || {};
      const outcome = String(answer.outcome || "").toUpperCase();
      if (!["SC", "GS", "NA", "PART"].includes(outcome)) throw new Error("Select an outcome for every scored item.");
      if (outcome === "NA") { na++; return { id: item.id, text: String(item.text || ""), max, outcome, awarded: null }; }
      maximum += max;
      const awarded = outcome === "SC" || outcome === "GS" ? max : outcome === "PART" ? Math.round(max * partialCreditRate * 100) / 100 : 0;
      earned += awarded;
      return { id: item.id, text: String(item.text || ""), max, outcome, awarded };
    });
    return {
      items: normalized,
      earned: Math.round(earned * 100) / 100,
      maximum: Math.round(maximum * 100) / 100,
      na,
      percent: maximum ? Math.round(earned / maximum * 10000) / 100 : 0,
      partial_credit_rate: partialCreditRate
    };
  }
  function snapshot(record) { return JSON.parse(JSON.stringify(record)); }
  const api = { calculate, gradeForPercent, normalizeGradeRules, DEFAULT_GRADE_RULES, snapshot };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.ChecklistStudioV2Core = api;
})(typeof window !== "undefined" ? window : globalThis);
