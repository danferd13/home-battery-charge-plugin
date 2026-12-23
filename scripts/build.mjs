// Bundles the plugin and adds Microsoft's WebView2 files, which show the sign-in window.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { unzipSync } from "fflate";

const root = path.join(import.meta.dirname, "..");
const out = path.join(root, "com.danferd13.homebattery.sdPlugin");

const WEBVIEW2 = "1.0.4402.50";
const SHA256 = "ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b";
const FILES = {
  "lib/net462/Microsoft.Web.WebView2.Core.dll": "helper/Microsoft.Web.WebView2.Core.dll",
  "lib/net462/Microsoft.Web.WebView2.WinForms.dll": "helper/Microsoft.Web.WebView2.WinForms.dll",
  "runtimes/win-x64/native/WebView2Loader.dll": "helper/win-x64/WebView2Loader.dll",
  "runtimes/win-x86/native/WebView2Loader.dll": "helper/win-x86/WebView2Loader.dll",
  "runtimes/win-arm64/native/WebView2Loader.dll": "helper/win-arm64/WebView2Loader.dll",
  "LICENSE.txt": "licenses/WebView2-LICENSE.txt",
  "NOTICE.txt": "licenses/WebView2-NOTICE.txt",
};

function put(name, data) {
  const file = path.join(out, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}

const cached = path.join(root, "node_modules", ".cache", `webview2-${WEBVIEW2}.nupkg`);
if (!fs.existsSync(cached)) {
  const url = `https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/${WEBVIEW2}/microsoft.web.webview2.${WEBVIEW2}.nupkg`;
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: HTTP ${answer.status}`);
  fs.mkdirSync(path.dirname(cached), { recursive: true });
  fs.writeFileSync(cached, Buffer.from(await answer.arrayBuffer()));
}
const nupkg = fs.readFileSync(cached);
if (createHash("sha256").update(nupkg).digest("hex") !== SHA256) {
  fs.rmSync(cached);
  throw new Error("The WebView2 package is not the expected one");
}
const files = unzipSync(nupkg, { filter: (f) => f.name in FILES });
for (const [from, to] of Object.entries(FILES)) put(to, files[from]);
put("licenses/LICENSE.txt", fs.readFileSync(path.join(root, "LICENSE")));
put("licenses/ws-LICENSE.txt", fs.readFileSync(path.join(root, "node_modules/ws/LICENSE")));

await build({
  entryPoints: [path.join(root, "src/plugin.js")],
  outfile: path.join(out, "bin/plugin.js"),
  bundle: true,
  platform: "node",
  target: "node20",
  external: ["bufferutil", "utf-8-validate"],
});
