// The two jobs Node can't do by itself on Windows: encrypt for this Windows user, and show a
// sign-in window. Both are in helper/helper.ps1, run by the PowerShell that is part of Windows.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function createWindows(helperDir) {
  let open = null; // the sign-in window's process

  function run(args, input, timeout, started = () => {}) {
    return new Promise((resolve, reject) => {
      const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
      const script = path.join(helperDir, "helper.ps1");
      const child = spawn(exe, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, ...args], {
        windowsHide: true,
        timeout,
      });
      started(child);
      let out = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk) => (out += chunk));
      child.stderr.resume();
      child.stdin.on("error", () => {});
      child.on("error", reject);
      child.on("close", () => {
        // Secrets travel through stdin and stdout, never on the command line, where other programs could see them.
        const line = /^(OK|FAIL) ?(.*)$/m.exec(out.replace(/\r/g, ""));
        if (!line) reject(new Error("Windows helper gave no answer"));
        else resolve({ ok: line[1] === "OK", value: line[2] });
      });
      child.stdin.end(input || "");
    });
  }

  async function protect(text) {
    const { ok, value } = await run(["protect"], Buffer.from(text, "utf8").toString("base64"), 30_000);
    if (!ok) throw new Error("Windows could not encrypt the sign-in");
    return Buffer.from(value, "base64");
  }

  /** null when this Windows user can't open it. */
  async function unprotect(bytes) {
    const { ok, value } = await run(["unprotect"], bytes.toString("base64"), 30_000);
    return ok ? Buffer.from(value, "base64").toString("utf8") : null;
  }

  async function openWindow(url) {
    // A new, private browser profile each time, deleted afterwards.
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "home-battery-"));
    try {
      const { ok, value } = await run(
        ["window", "-Profile", profile, "-Parent", String(process.pid)],
        url,
        20 * 60_000,
        (child) => (open = child),
      );
      if (ok) return value;
      if (value === "closed") return null;
      throw new Error(value === "webview2" ? "webview2" : "window");
    } catch (error) {
      if (open?.killed) return null; // closed from the settings, or left open too long
      throw error;
    } finally {
      open = null;
      fs.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }, () => {});
    }
  }

  const closeWindow = () => open?.kill();

  return { protect, unprotect, openWindow, closeWindow };
}

module.exports = { createWindows };
