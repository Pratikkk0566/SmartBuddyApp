// Windows CMake/Ninja can exceed MAX_PATH in the user's source folder.
// Build in a fresh short directory; application source stays in the original project.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
if (process.platform !== "win32")
  throw new Error("Use expo run:android or EAS on other platforms.");
if (Number(process.versions.node.split(".")[0]) < 22)
  throw new Error("Use Node 22.13 or newer.");
const source = path.resolve(__dirname, "..");
const drive = path.parse(source).root;
const resume = process.env.SMARTBUDDY_BUILD_STAGE;
const refreshNative = process.env.SMARTBUDDY_BUILD_REFRESH === "1";
const stage = resume
  ? path.resolve(resume)
  : fs.mkdtempSync(path.join(drive, "sb-"));
if (resume) {
  const marker = JSON.parse(
    fs.readFileSync(path.join(stage, ".smartbuddy-build.json"), "utf8"),
  );
  if (
    path.dirname(stage) !== drive ||
    !path.basename(stage).startsWith("sb-") ||
    marker.source !== source ||
    marker.purpose !== "isolated Android build"
  )
    throw new Error("Refusing an unrecognized build stage.");
}
fs.writeFileSync(
  path.join(stage, ".smartbuddy-build.json"),
  JSON.stringify({ source, purpose: "isolated Android build" }),
);
function copy(from, to, dependencies = false) {
  const relative = path.relative(source, from).replaceAll("\\", "/");
  if (
    dependencies &&
    /\/(?:android\/(?:build|\.cxx|\.gradle)|ios\/(?:build|Pods))(?:\/|$)/.test(
      relative,
    )
  )
    return;
  const stat = fs.lstatSync(from);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from))
      copy(path.join(from, name), path.join(to, name), dependencies);
  } else if (stat.isSymbolicLink()) {
    fs.cpSync(fs.realpathSync(from), to, { recursive: true });
  } else if (dependencies) {
    if (fs.existsSync(to)) {
      const destStat = fs.statSync(to);
      if (destStat.dev === stat.dev && destStat.ino === stat.ino) return;
    }
    // Only immutable dependency inputs are linked. Generated native outputs above are excluded.
    try {
      fs.linkSync(from, to);
    } catch {
      fs.copyFileSync(from, to);
    }
  } else fs.copyFileSync(from, to);
}
console.log("Preparing isolated Android build at " + stage);
for (const name of [
  "package.json",
  "package-lock.json",
  "app.json",
  "index.ts",
  "tsconfig.json",
  "babel.config.js",
  "metro.config.js",
  ".env",
  ".env.local",
  ".env.development",
  ".env.development.local",
  "src",
  "assets",
  "plugins",
])
  if (fs.existsSync(path.join(source, name)))
    copy(path.join(source, name), path.join(stage, name));
if (!resume || refreshNative)
  copy(
    path.join(source, "node_modules"),
    path.join(stage, "node_modules"),
    true,
  );
const env = {
  ...process.env,
  Path:
    path.dirname(process.execPath) +
    path.delimiter +
    (process.env.Path || process.env.PATH || ""),
  CMAKE_BUILD_PARALLEL_LEVEL: "1",
};
for(const key of Object.keys(env)){if(key.toLowerCase()==="path"&&key!=="Path")delete env[key];}
function run(command, args, cwd = stage, shell = false) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    shell,
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      "Native command failed with status " +
        result.status +
        "; build workspace: " +
        stage,
    );
}
if (!resume || refreshNative)
  run(process.execPath, [
    "node_modules/expo/bin/cli",
    "prebuild",
    "--platform",
    "android",
    "--no-install",
  ]);
// AGP invokes Ninja directly, so Gradle workers and CMAKE_BUILD_PARALLEL_LEVEL
// alone do not limit compiler jobs. Set a shared compile/link pool for every target.
const initScript = path.join(stage, "smartbuddy-native-jobs.gradle");
fs.writeFileSync(
  initScript,
  `allprojects { p ->
  ["com.android.application", "com.android.library"].each { pluginId ->
    p.pluginManager.withPlugin(pluginId) {
      p.extensions.getByName("androidComponents").finalizeDsl { dsl ->
        if (pluginId == "com.android.application") {
          dsl.defaultConfig.externalNativeBuild.cmake.arguments.add("-DCMAKE_OBJECT_PATH_MAX=240")
        }
        dsl.defaultConfig.externalNativeBuild.cmake.arguments.addAll([
          "-DCMAKE_JOB_POOLS=smartbuddy_native=1",
          "-DCMAKE_JOB_POOL_COMPILE=smartbuddy_native",
          "-DCMAKE_JOB_POOL_LINK=smartbuddy_native",
          "-DCMAKE_CXX_FLAGS_DEBUG=-gline-tables-only",
          "-DCMAKE_C_FLAGS_DEBUG=-gline-tables-only"
        ])
      }
    }
  }
}
`,
);
run(
  "gradlew.bat",
  [
    ":app:assembleDebug",
    "--no-daemon",
    "-Dorg.gradle.jvmargs=-Xmx1024m",
    "--max-workers",
    "1",
    "--init-script",
    initScript,
    "-PreactNativeArchitectures=arm64-v8a",
  ],
  path.join(stage, "android"),
  true,
);
const built = path.join(
  stage,
  "android/app/build/outputs/apk/debug/app-debug.apk",
);
const destination = path.join(
  source,
  "dist/builds/SmartBuddy-development-arm64.apk",
);
fs.mkdirSync(path.dirname(destination), { recursive: true });
fs.copyFileSync(built, destination);
const metadata = {
  apk: destination,
  stage,
  architecture: "arm64-v8a",
  mode: "development",
  size: fs.statSync(destination).size,
  sha256: crypto
    .createHash("sha256")
    .update(fs.readFileSync(destination))
    .digest("hex"),
  deviceTesting: "pending",
};
fs.writeFileSync(
  path.join(source, "docs/android-build-result.json"),
  JSON.stringify(metadata, null, 2),
);
console.log("Android development APK ready: " + destination);
