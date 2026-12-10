// Original observations remain in docs/audit-probe-results.json as the baseline.
// Current verification asserts the corrected behavior instead of reproducing bugs.
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const result = spawnSync(
  process.execPath,
  ["--test", "tests/contracts.test.cjs"],
  { cwd: path.resolve(__dirname, ".."), stdio: "inherit", windowsHide: true },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
