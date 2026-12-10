const fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript");
const source =
  process.env.SMARTBUDDY_REFERENCE_DIR ||
  "E:/SMARTCARE_UI_16102026/smartcare2-ui";
const root = path.resolve(__dirname, "..");
const parse = (p, kind = ts.ScriptKind.TSX) =>
  ts.createSourceFile(
    p,
    fs.readFileSync(p, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    kind,
  );
const sourceFile = parse(path.join(source, "src/Services/APIENDPOINTS.js"));
const prefixes = {
  smartcaremainBase: "/smartcaremain/",
  ipdBase: "/ipd/",
  billingBase: "/billing/",
  masterBase: "/master/",
  pharmacyBase: "/pharmacy/",
  inventoryBase: "/inventory/",
};
const sourceRoutes = {},
  sourceExpressions = {};
function resolve(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    return node.text;
  if (ts.isTemplateExpression(node)) {
    let value = node.head.text;
    for (const span of node.templateSpans) {
      const prefix = prefixes[span.expression.getText(sourceFile)];
      if (prefix === undefined) return null;
      value += prefix + span.literal.text;
    }
    return value;
  }
  return null;
}
function sourceWalk(node) {
  if (
    ts.isVariableDeclaration(node) &&
    node.initializer &&
    ts.isCallExpression(node.initializer) &&
    node.initializer.expression.getText(sourceFile) === "generateApiUrl"
  ) {
    const key = node.name.getText(sourceFile),
      value = resolve(node.initializer.arguments[1]);
    if (value !== null) {
      sourceRoutes[key] = value;
      sourceExpressions[key] = node.initializer.getText(sourceFile);
    }
  }
  ts.forEachChild(node, sourceWalk);
}
sourceWalk(sourceFile);
const target = parse(
    path.join(root, "src/config/ipd-api.ts"),
    ts.ScriptKind.TS,
  ),
  targetRoutes = {};
function targetWalk(node) {
  if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.initializer))
    targetRoutes[node.name.getText(target).replace(/^["']|["']$/g, "")] =
      node.initializer.text;
  ts.forEachChild(node, targetWalk);
}
targetWalk(target);
const comparisons = Object.entries(targetRoutes).map(([key, route]) => ({
  key,
  expo: route,
  reference: sourceRoutes[key] ?? null,
  status:
    sourceRoutes[key] === undefined
      ? "unresolved"
      : sourceRoutes[key] === route
        ? "match"
        : "mismatch",
}));
const dashboard = parse(
    path.join(source, "src/components/ipd/IpdDashboard.js"),
  ),
  actions = [];
function menuWalk(node) {
  if (ts.isJsxElement(node)) {
    const cls = node.openingElement.attributes.properties.find(
      (p) => ts.isJsxAttribute(p) && p.name.getText(dashboard) === "className",
    );
    if (
      cls?.initializer &&
      ts.isStringLiteral(cls.initializer) &&
      cls.initializer.text === "popupText"
    ) {
      const pos = dashboard.getLineAndCharacterOfPosition(node.getStart());
      if (pos.line >= 17450 && pos.line <= 18050) {
        const label = node.children
          .map((c) => (ts.isJsxText(c) ? c.text : " "))
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
        if (label) actions.push({ label, line: pos.line + 1 });
      }
    }
  }
  ts.forEachChild(node, menuWalk);
}
menuWalk(dashboard);
const patientFile = parse(
    path.join(source, "src/components/common/pages/AddPatient.js"),
  ),
  patientOptions = {};
function optionWalk(node) {
  if (
    ts.isJsxElement(node) &&
    node.openingElement.tagName.getText(patientFile) === "select"
  ) {
    const attr = node.openingElement.attributes.properties.find(
      (p) => ts.isJsxAttribute(p) && p.name.getText(patientFile) === "id",
    );
    const id =
      attr?.initializer && ts.isStringLiteral(attr.initializer)
        ? attr.initializer.text
        : "";
    if (["AddPatientGender", "maritalStatus", "reference"].includes(id)) {
      const options = [];
      function choices(n) {
        if (
          ts.isJsxElement(n) &&
          n.openingElement.tagName.getText(patientFile) === "option"
        ) {
          const value = n.openingElement.attributes.properties.find(
            (p) =>
              ts.isJsxAttribute(p) && p.name.getText(patientFile) === "value",
          );
          options.push({
            value: value?.initializer?.getText(patientFile),
            label: n.children
              .filter(ts.isJsxText)
              .map((x) => x.text)
              .join("")
              .trim(),
          });
        }
        ts.forEachChild(n, choices);
      }
      choices(node);
      patientOptions[id] = options;
    }
  }
  ts.forEachChild(node, optionWalk);
}
optionWalk(patientFile);
const result = {
  date: "2026-10-22",
  reference: source,
  note: "Static route and active-menu comparison only. Matching URLs do not prove payload, permissions, full feature parity or live server behavior.",
  routeCount: comparisons.length,
  matches: comparisons.filter((r) => r.status === "match").length,
  mismatches: comparisons.filter((r) => r.status === "mismatch"),
  unresolved: comparisons.filter((r) => r.status === "unresolved"),
  comparisons,
  activePatientMenu: actions,
  registrationOptions: patientOptions,
};
fs.writeFileSync(
  path.join(root, "docs/ipd-source-comparison.json"),
  JSON.stringify(result, null, 2),
);
fs.writeFileSync(
  path.join(root, "docs/ipd-endpoint-source-map.json"),
  JSON.stringify(
    Object.fromEntries(
      Object.keys(targetRoutes)
        .filter((k) => sourceExpressions[k])
        .map((k) => [k, sourceExpressions[k]]),
    ),
    null,
    2,
  ),
);
console.log(
  JSON.stringify(
    {
      routes: result.routeCount,
      matches: result.matches,
      mismatches: result.mismatches,
      unresolved: result.unresolved,
      activePatientMenu: actions,
      registrationOptions: patientOptions,
    },
    null,
    2,
  ),
);
process.exitCode = result.mismatches.length || result.unresolved.length ? 1 : 0;
