const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

const app = fs.readFileSync("public-deploy/app.js", "utf8");
const html = fs.readFileSync("public-deploy/index.html", "utf8");
const sw = fs.readFileSync("public-deploy/sw.js", "utf8");
const readme = fs.readFileSync("README.md", "utf8");
const deploy = fs.readFileSync("DEPLOY.md", "utf8");
const deployReadme = fs.readFileSync("public-deploy/README.txt", "utf8");

const context = {
  console,
  document: {
    readyState: "loading",
    addEventListener() {},
    getElementById() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
  },
};
context.window = context;
vm.createContext(context);
vm.runInContext(app, context);
const PE = context.PatchEstimator;

function money(n) {
  return Math.round(n * 100) / 100;
}

const drywall = PE.calculate({
  sheet: "drywall",
  counts: { under10: 2, t10_30: 1, t30_50: 1, t50_100: 1, over100: 1 },
  over100Patches: [{ id: 1, sf: 140, customPrice: 500 }],
  customPatches: [],
  skimSf: 10,
  paintSf: 5,
});

assert.strictEqual(drywall.inspect, false);
assert.strictEqual(drywall.missingCustom, false);
assert.strictEqual(drywall.base, 895);
assert.strictEqual(drywall.skimCost, money(10 * 9.36));
assert.strictEqual(drywall.paintCost, money(5 * 3.79));
const drywallSheet = JSON.parse(JSON.stringify(PE.PRICING.drywall));
assert.deepStrictEqual(
  JSON.parse(JSON.stringify(drywall.tierLines.map((line) => [line.label, line.count, line.unitPrice, line.subtotal]))),
  [
    [drywallSheet.tiers.under10.label, 2, 116, 232],
    [drywallSheet.tiers.t10_30.label, 1, 163, 163],
    [drywallSheet.tiers.t30_50.label, 1, 300, 300],
    [drywallSheet.tiers.t50_100.label, 1, 650, 650],
    ["Over 100 SF (custom)", 1, 500, 500],
  ]
);
assert.strictEqual(drywall.total, money(895 + 232 + 163 + 300 + 650 + 500 + 93.6 + 18.95));

const allin = PE.calculate({
  sheet: "inclusive",
  counts: { under10: 1, t10_30: 1, t30_50: 1, t50_100: 1, over100: 0 },
  over100Patches: [],
  customPatches: [],
  skimSf: 10,
  paintSf: 5,
});
assert.strictEqual(allin.inspect, false);
assert.strictEqual(allin.base, 1248);
assert.deepStrictEqual(
  JSON.parse(JSON.stringify(allin.tierLines.map((line) => line.unitPrice))),
  [175, 242, 400, 800]
);
assert.ok(!allin.tierLines.some((line) => [116, 163, 300, 650].includes(line.unitPrice)));
assert.ok(!allin.tierLines.some((line) => [97, 136, 190, 266, 146, 202, 279, 385, 228, 319, 335, 462].includes(line.unitPrice)));
assert.strictEqual(allin.skimCost, 93.6);
assert.strictEqual(allin.paintCost, money(5 * 3.79));
assert.strictEqual(allin.total, money(1248 + 175 + 242 + 400 + 800 + 93.6 + 18.95));

const drywallOnly = PE.calculate({
  sheet: "drywall",
  counts: { under10: 1, t10_30: 1, t30_50: 1, t50_100: 1, over100: 0 },
  over100Patches: [],
  customPatches: [],
  skimSf: 0,
  paintSf: 0,
});
assert.deepStrictEqual(
  JSON.parse(JSON.stringify(drywallOnly.tierLines.map((line) => line.unitPrice))),
  [116, 163, 300, 650]
);
assert.ok(!drywallOnly.tierLines.some((line) => [175, 242, 400, 800].includes(line.unitPrice)));
assert.strictEqual(drywallOnly.base, 895);
assert.strictEqual(drywallOnly.total, money(895 + 116 + 163 + 300 + 650));

const edges = [
  [9.99, "under10", 116],
  [10, "t10_30", 163],
  [30, "t10_30", 163],
  [30.01, "t30_50", 300],
  [50, "t30_50", 300],
  [50.01, "t50_100", 650],
  [100, "t50_100", 650],
];
edges.forEach(([sf, key, price]) => {
  const tier = PE.getTier("drywall", sf);
  assert.strictEqual(tier.needsCustom, false, String(sf));
  assert.strictEqual(tier.key, key, String(sf));
  assert.strictEqual(tier.price, price, String(sf));
  assert.strictEqual(tier.label, drywallSheet.tiers[key].label, String(sf));
});

const inclusiveEdges = [
  [9.99, "under10", 175],
  [10, "t10_30", 242],
  [30, "t10_30", 242],
  [30.01, "t30_50", 400],
  [50, "t30_50", 400],
  [50.01, "t50_100", 800],
  [100, "t50_100", 800],
];
inclusiveEdges.forEach(([sf, key, price]) => {
  const tier = PE.getTier("inclusive", sf);
  assert.strictEqual(tier.needsCustom, false, "inclusive " + sf);
  assert.strictEqual(tier.key, key, "inclusive " + sf);
  assert.strictEqual(tier.price, price, "inclusive " + sf);
});

const overTier = PE.getTier("inclusive", 100.01);
assert.strictEqual(overTier.needsCustom, true);
assert.strictEqual(overTier.key, "over100");

const incomplete = PE.calculate({
  sheet: "drywall",
  counts: { under10: 1, over100: 1 },
  over100Patches: [{ id: 2, sf: "", customPrice: null }],
  customPatches: [],
  skimSf: 0,
  paintSf: 0,
});
assert.strictEqual(incomplete.inspect, false);
assert.strictEqual(incomplete.missingCustom, true);
assert.strictEqual(incomplete.softNoteOver100, true);
assert.strictEqual(incomplete.base, 895);
assert.strictEqual(incomplete.total, 895 + 116);

const empty = PE.calculate({
  sheet: "drywall",
  counts: { under10: 0, t10_30: 0, t30_50: 0, t50_100: 0, over100: 0 },
  over100Patches: [],
  customPatches: [],
  skimSf: 12,
  paintSf: 4,
});
assert.strictEqual(empty.inspect, false);
assert.strictEqual(empty.base, 0);
assert.strictEqual(empty.total, 0);
assert.strictEqual(empty.patchCount, 0);

assert.strictEqual(PE.PRICING.drywall.base, 895);
assert.strictEqual(PE.PRICING.inclusive.base, 1248);
assert.strictEqual(PE.PRICING.drywall.skim, 9.36);
assert.strictEqual(PE.PRICING.drywall.paint, 3.79);
assert.strictEqual(PE.PRICING.inclusive.skim, 9.36);
assert.strictEqual(PE.PRICING.inclusive.paint, 3.79);
assert.strictEqual(PE.PRICING.drywall.tiers.under10.price, 116);
assert.strictEqual(PE.PRICING.drywall.tiers.t10_30.price, 163);
assert.strictEqual(PE.PRICING.drywall.tiers.t30_50.price, 300);
assert.strictEqual(PE.PRICING.drywall.tiers.t50_100.price, 650);
assert.strictEqual(PE.PRICING.inclusive.tiers.under10.price, 175);
assert.strictEqual(PE.PRICING.inclusive.tiers.t10_30.price, 242);
assert.strictEqual(PE.PRICING.inclusive.tiers.t30_50.price, 400);
assert.strictEqual(PE.PRICING.inclusive.tiers.t50_100.price, 800);
assert.deepStrictEqual(JSON.parse(JSON.stringify(PE.TIER_KEYS)), ["under10", "t10_30", "t30_50", "t50_100", "over100"]);

assert.ok(html.includes('data-sheet="drywall"'));
assert.ok(html.includes('data-sheet="inclusive"'));
assert.ok(html.includes('id="count-under10"'));
assert.ok(html.includes('id="count-t10_30"'));
assert.ok(html.includes('id="count-t30_50"'));
assert.ok(html.includes('id="count-t50_100"'));
assert.ok(html.includes('id="count-over100"'));
assert.ok(html.includes("$9.36 / SF"));
assert.ok(html.includes("$3.79 / SF"));
assert.ok(html.includes("Base $895"));
assert.ok(html.includes("$116 each"));
assert.ok(html.includes("$163 each"));
assert.ok(html.includes("$300 each"));
assert.ok(html.includes("$650 each"));
assert.ok(html.includes("app.js?v=15"));
assert.ok(html.includes("styles.css?v=15"));
assert.ok(!/inspect-locked/i.test(html));
assert.ok(!html.includes("No inspect lock"));

assert.ok(app.includes("inspect: false"));
assert.ok(!app.includes("inspect-locked"));
assert.ok(!app.includes("No inspect lock"));
assert.ok(app.includes("const delay = opts.immediate ? 0 : 300"));
assert.ok(app.includes("scheduleJobSearch(q, { immediate: true })"));
assert.ok(app.includes('cache: "no-store"'));
assert.ok(!/localStorage|sessionStorage/.test(app));
assert.ok(app.includes("window.confirm("));
assert.ok(app.includes("jobJnid"));
assert.ok(!app.includes("create job"));
assert.ok(app.includes("formatMoney(PRICING[state.sheet].skim)"));
assert.ok(app.includes("formatMoney(PRICING[state.sheet].paint)"));

assert.ok(sw.includes('patch-estimator-v15'));
assert.ok(!sw.includes('patch-estimator-v14'));
assert.ok(!sw.includes('patch-estimator-v13'));

assert.ok(readme.includes("$895.00"));
assert.ok(readme.includes("$1,248.00"));
assert.ok(readme.includes("$9.36 / SF"));
assert.ok(readme.includes("$3.79 / SF"));
assert.ok(deploy.includes("base $895"));
assert.ok(deploy.includes("base $1,248"));
assert.ok(deploy.includes("$9.36"));
assert.ok(deploy.includes("$3.79"));
assert.ok(deployReadme.includes("$9.36/SF"));
assert.ok(deployReadme.includes("$3.79/SF"));

const staleSources = {
  "public-deploy/app.js": app,
  "public-deploy/index.html": html,
  "README.md": readme,
  "DEPLOY.md": deploy,
  "public-deploy/README.txt": deployReadme,
};
const staleNeedles = [
  "base: 746",
  "base: 1040",
  "Base $746",
  "base $746",
  "$1,040",
  "base $1,040",
  "$7.80",
  "$3.16",
  "7.8,",
  "paint: 3.16",
  "skim: 7.8",
  "$97 each",
  "$136 each",
  "$190 each",
  "$266 each",
  "$97.00",
  "$136.00",
  "$190.00",
  "$266.00",
  "$146.00",
  "$202.00",
  "$279.00",
  "$385.00",
  "$746.00",
  "$228 each",
  "$319 each",
  "$228.00",
  "$319.00",
  "$335.00",
  "$462.00",
];
Object.entries(staleSources).forEach(([name, text]) => {
  staleNeedles.forEach((needle) => {
    assert.ok(!text.includes(needle), name + " still contains stale price " + needle);
  });
});

const pdfStart = app.indexOf("function buildEstimatePdf");
const pdfEnd = app.indexOf("async function downloadOrSharePdf");
const pdf = app.slice(pdfStart, pdfEnd);
assert.ok(pdfStart > 0 && pdfEnd > pdfStart);
assert.ok(pdf.includes('line("Job: " + state.jobName.trim()'));
assert.ok(!pdf.includes("addon mid"));
assert.ok(!pdf.includes("Patch counts"));
assert.ok(!/Rates from company price sheets/i.test(pdf));
assert.ok(!/inspect lock/i.test(pdf));
assert.ok(pdf.includes("formatMoney(PRICING[state.sheet].skim)"));
assert.ok(pdf.includes("formatMoney(PRICING[state.sheet].paint)"));
assert.ok(!pdf.includes("$7.80"));
assert.ok(!pdf.includes("$3.16"));

const savedSheet = context.PatchEstimator.getState().sheet;
const savedName = context.PatchEstimator.getState().jobName;
PE.setStateForTest({
  sheet: "drywall",
  jobName: "POR-STR 123 Main",
  counts: { under10: 1, t10_30: 0, t30_50: 0, t50_100: 0, over100: 0 },
  over100Patches: [],
  customPatches: [],
});
const filename = PE.pdfFileName();
assert.ok(filename.includes("POR-STR-123-Main"));
assert.ok(filename.endsWith(".pdf"));
PE.setStateForTest({ sheet: savedSheet, jobName: savedName });

console.log("pricing ok");
