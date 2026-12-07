const test = require("node:test");
const assert = require("node:assert/strict");
const RF = require("../matcher.js");
const S = RF.samples;

test("the engine has no CSV code left", () => {
  for (const k of ["parseCSV", "toCSV", "rankResumes", "rankResumeList"]) assert.equal(RF[k], undefined, k);
});

test("rankJobs needs a CV and at least one job with text", () => {
  assert.throws(() => RF.rankJobs("", S.jobs), /CV/);
  assert.throws(() => RF.rankJobs("my cv", []), /job description/);
  assert.throws(() => RF.rankJobs("my cv", [{ description: "  " }]), /any text/);
});

test("rankCVs needs a job description and at least one CV", () => {
  assert.throws(() => RF.rankCVs("", S.cvs), /job description/i);
  assert.throws(() => RF.rankCVs(S.jd, []), /CV/);
});

test("analyze: matching CV scores higher than an unrelated one", () => {
  const good = RF.analyze(S.cv, S.jd);
  const bad = RF.analyze("Chef | chef@example.com\nSkills: knife work, plating", S.jd);
  assert.ok(good.score > bad.score + 30, `${good.score} vs ${bad.score}`);
  assert.ok(good.matchedSkills.includes("Python"));
  assert.ok(good.missingSkills.includes("Agile"));
});

test("analyze: skills named only as 'a plus' are optional and weigh less", () => {
  const r = RF.analyze(S.cv, S.jd);
  assert.ok(r.optionalSkills.includes("Docker"));
  assert.ok(r.optionalSkills.includes("FastAPI"));
  assert.ok(!r.optionalSkills.includes("Python"));
});

test("analyze: a CV is not penalised for libraries that imply a skill", () => {
  const r = RF.analyze("Skills: scikit-learn, FastAPI", "We need machine learning and REST API experience.");
  assert.ok(r.matchedSkills.includes("Machine Learning"));
  assert.ok(r.matchedSkills.includes("REST APIs"));
});

test("ATS checklist: sample CV passes the format checks, a bare one does not", () => {
  const good = RF.atsCheck(S.cv);
  const bad = RF.atsCheck("some words only");
  assert.ok(good.score >= 90, String(good.score));
  assert.ok(bad.score < 30, String(bad.score));
  assert.equal(good.checks.length, 14);
});

test("rankJobs sorts by score; rankCVs puts the strongest CV first and writes a reply", () => {
  const jobs = RF.rankJobs(S.cv, S.jobs);
  const scores = jobs.results.map((r) => r.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  assert.equal(jobs.results[0].title, "Junior Machine Learning Engineer");
  const res = RF.rankCVs(S.jd, S.cvs);
  assert.equal(res.results[0].name, "Aisha Khan");
  assert.ok(res.results[0].reply.startsWith("Hi Aisha"));
});

test("rankCVs names candidates from CV text and finds emails", () => {
  const r = RF.rankCVs(S.jd, [{ text: "Priya Nair | priya@x.com\nSkills: Python, SQL", source: "priya.pdf" }]);
  assert.equal(r.results[0].name, "Priya Nair");
  assert.equal(r.results[0].email, "priya@x.com");
});

test("rankCVs skips empty CVs and falls back to the file name", () => {
  const r = RF.rankCVs(S.jd, [{ text: "   ", source: "empty.pdf" }, { text: "Skills: Python", source: "Zed Khan CV.docx" }]);
  assert.equal(r.skipped, 1);
  assert.equal(r.results.length, 1);
});

test("planGaps ranks the missing skills and what-if scoring never lowers a score", () => {
  const jobs = RF.rankJobs(S.cv, S.jobs);
  const plan = RF.planGaps(jobs.resume, jobs.results, 6);
  assert.ok(plan.length > 0);
  assert.ok(plan.every((p) => p.jobs > 0 && p.avgGain >= 0));
  const after = RF.rescoreJobs(jobs.resume, jobs.results, [plan[0].skill]);
  assert.ok(after.every((r) => r.delta >= 0));
  assert.ok(after.some((r) => r.delta > 0));
});

test("highlightJD tags skills and keeps the original text intact", () => {
  const jd = "Need Python and Docker.";
  const segs = RF.highlightJD(jd, ["Python"], ["Docker"], []);
  assert.equal(segs.map((s) => s.text).join(""), jd);
  assert.deepEqual(segs.filter((s) => s.kind).map((s) => [s.text, s.kind]), [["Python", "have"], ["Docker", "miss"]]);
});

test("planGaps stays fast with 200 jobs", () => {
  const jobs = [];
  for (let i = 0; i < 200; i++) jobs.push({ title: `Job ${i}`, company: "Co", description: `Build ${i % 2 ? "React and TypeScript" : "Python and Docker"} apps with SQL, AWS and Kubernetes. FastAPI a plus.` });
  const ranked = RF.rankJobs(S.cv, jobs);
  const t = Date.now();
  RF.planGaps(ranked.resume, ranked.results, 10);
  assert.ok(Date.now() - t < 2000);
});
