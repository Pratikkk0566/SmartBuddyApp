const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const { httpHosts } = require("../plugins/with-api-http");
const observations = [];
for (const development of [false, true]) {
  const result = spawnSync(
    process.execPath,
    ["node_modules/expo/bin/cli", "config", "--type", "introspect", "--json"],
    {
      cwd: root,
      encoding: "utf8",
      windowsHide: true,
      env: {
        ...process.env,
        SMARTBUDDY_NATIVE_DEVELOPMENT: development ? "1" : "0",
        SMARTBUDDY_DEV_HTTP_HOSTS: "192.168.1.77",
      },
    },
  );
  if (result.status !== 0)
    throw new Error(result.stderr || "Expo introspection failed");
  const config = JSON.parse(result.stdout),
    mods = config._internal.modResults;
  const ios = mods.ios.infoPlist,
    app = mods.android.manifest.manifest;
  const permissions = app["uses-permission"].map(
    (item) => item.$["android:name"],
  );
  assert.equal(ios.NSAppTransportSecurity.NSAllowsArbitraryLoads, false);
  assert.equal(ios.NSAppTransportSecurity.NSAllowsLocalNetworking, false);
  const hosts = Object.keys(ios.NSAppTransportSecurity.NSExceptionDomains);
  for (const host of httpHosts()) assert.ok(hosts.includes(host));
  assert.equal(hosts.includes("192.168.1.77"), development);
  if (!development) assert.deepEqual(hosts.sort(), httpHosts().sort());
  assert.ok(ios.NSCameraUsageDescription);
  assert.ok(ios.NSFaceIDUsageDescription);
  assert.ok(ios.NSMicrophoneUsageDescription);
  assert.ok(ios.NSSpeechRecognitionUsageDescription);
  assert.ok(ios.NSLocationWhenInUseUsageDescription);
  assert.ok(!ios.NSLocationAlwaysUsageDescription);
  assert.ok(!ios.NSLocationAlwaysAndWhenInUseUsageDescription);
  assert.ok(permissions.includes("android.permission.CAMERA"));
  assert.ok(permissions.includes("android.permission.RECORD_AUDIO"));
  assert.ok(permissions.includes("android.permission.ACCESS_COARSE_LOCATION"));
  assert.ok(permissions.includes("android.permission.ACCESS_FINE_LOCATION"));
  assert.ok(
    !permissions.includes("android.permission.ACCESS_BACKGROUND_LOCATION"),
  );
  assert.equal(
    app.application[0].$["android:networkSecurityConfig"],
    "@xml/smartbuddy_network_security",
  );
  observations.push({
    mode: development ? "development" : "release",
    androidCamera: true,
    microphone: "task and clinical dictation, user initiated",
    taskLocation: "foreground only, user initiated",
    iosCameraAndFaceIDDescriptions: true,
    iosHttpExceptions: hosts,
    unrestrictedHttp: false,
  });
}
const androidRoot = path.join(root, "android/app/src");
if (fs.existsSync(androidRoot)) {
  const main = fs.readFileSync(
    path.join(androidRoot, "main/res/xml/smartbuddy_network_security.xml"),
    "utf8",
  );
  const debug = fs.readFileSync(
    path.join(androidRoot, "debug/res/xml/smartbuddy_network_security.xml"),
    "utf8",
  );
  assert.ok(main.includes('base-config cleartextTrafficPermitted="false"'));
  assert.ok(!main.includes("10.0.2.2"));
  assert.ok(debug.includes("10.0.2.2"));
  observations.push({ generatedAndroidResourceOverlays: "passed" });
}
const report = {
  date:
    process.env.SMARTBUDDY_VERIFICATION_DATE ||
    new Date().toISOString().slice(0, 10),
  checks: observations,
  physicalDeviceTesting: "pending",
  nativeIosCompilation: "pending",
};
fs.writeFileSync(
  path.join(root, "docs/native-verification.json"),
  JSON.stringify(report, null, 2),
);
console.log(
  "Native config verification passed for Android and iOS, development and release.",
);
