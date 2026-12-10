const {
  withAndroidManifest,
  withDangerousMod,
  withInfoPlist,
} = require("expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");
const xmlEscape = (value) =>
  value.replace(
    /[<>&"']/g,
    (char) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[char],
  );
function httpHosts() {
  const values = [
    process.env.EXPO_PUBLIC_SMARTCARE_BASE_URL || "http://103.159.239.222:80",
    process.env.EXPO_PUBLIC_HR_BASE_URL || "http://103.177.84.241:9099",
    process.env.EXPO_PUBLIC_SAM_BASE_URL || "http://103.159.239.222:9091",
  ];
  return [
    ...new Set(
      values
        .map((value) => new URL(value))
        .filter((url) => url.protocol === "http:")
        .map((url) => url.hostname),
    ),
  ];
}
function developmentHosts() {
  const configured = (process.env.SMARTBUDDY_DEV_HTTP_HOSTS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return [
    ...new Set(
      ["localhost", "127.0.0.1", "10.0.2.2", ...configured].map((value) => {
        if (!/^[a-zA-Z0-9.:-]+$/.test(value))
          throw new Error(
            "SMARTBUDDY_DEV_HTTP_HOSTS must contain host names or IP addresses, without ports or URLs.",
          );
        return value.toLowerCase();
      }),
    ),
  ];
}
function networkSecurityXml(hosts) {
  const domains = [...new Set(hosts)]
    .map(
      (host) =>
        '    <domain includeSubdomains="false">' +
        xmlEscape(host) +
        "</domain>",
    )
    .join("\n");
  return (
    '<?xml version="1.0" encoding="utf-8"?>\n<network-security-config>\n  <base-config cleartextTrafficPermitted="false" />\n' +
    (hosts.length
      ? '  <domain-config cleartextTrafficPermitted="true">\n' +
        domains +
        "\n  </domain-config>\n"
      : "") +
    "</network-security-config>\n"
  );
}
module.exports = function withApiHttp(config) {
  const hosts = httpHosts(),
    debugHosts = developmentHosts();
  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application[0];
    app.$["android:networkSecurityConfig"] = "@xml/smartbuddy_network_security";
    return mod;
  });
  config = withDangerousMod(config, [
    "android",
    async (mod) => {
      for (const [variant, allowed] of [
        ["main", hosts],
        ["debug", [...hosts, ...debugHosts]],
      ]) {
        const directory = path.join(
          mod.modRequest.platformProjectRoot,
          "app/src",
          variant,
          "res/xml",
        );
        await fs.mkdir(directory, { recursive: true });
        await fs.writeFile(
          path.join(directory, "smartbuddy_network_security.xml"),
          networkSecurityXml(allowed),
        );
      }
      return mod;
    },
  ]);
  return withInfoPlist(config, (mod) => {
    const development = process.env.SMARTBUDDY_NATIVE_DEVELOPMENT === "1";
    const ats = mod.modResults.NSAppTransportSecurity || {};
    const exceptions = {};
    for (const host of [...hosts, ...(development ? debugHosts : [])])
      exceptions[host] = {
        NSExceptionAllowsInsecureHTTPLoads: true,
        NSIncludesSubdomains: false,
      };
    mod.modResults.NSAppTransportSecurity = {
      ...ats,
      NSAllowsArbitraryLoads: false,
      NSAllowsLocalNetworking: false,
      NSExceptionDomains: exceptions,
    };
    if (development)
      mod.modResults.NSLocalNetworkUsageDescription =
        "Allow SmartBuddy to connect to the development server on your computer.";
    return mod;
  });
};
module.exports.httpHosts = httpHosts;
module.exports.developmentHosts = developmentHosts;
module.exports.networkSecurityXml = networkSecurityXml;
