// Runs the real helper: Windows' own encryption, and a real sign-in window on a local page.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");
const { createWindows } = require("../src/windows");

const skip = process.platform !== "win32" && "needs Windows";
const windows = createWindows(path.join(__dirname, "../com.danferd13.homebattery.sdPlugin/helper"));

test("encrypts for this Windows user", { skip }, async () => {
  const secret = JSON.stringify({ token: "x".repeat(6000), name: "ünï" });
  const bytes = await windows.protect(secret);
  assert.ok(!bytes.toString("latin1").includes("xxxxxxxx"));
  assert.equal(await windows.unprotect(bytes), secret);
  assert.equal(await windows.unprotect(Buffer.from("not encrypted")), null);
});

for (const [name, reply] of [
  ["a redirect", (res) => res.writeHead(302, { location: "tesla://auth/callback?code=C%2B1&state=S" }).end()],
  ["a script", (res) => res.writeHead(200, { "content-type": "text/html" }).end("<script>setTimeout(()=>location='tesla://auth/callback?code=C%2B1&state=S',500)</script>")],
]) {
  test(`the window catches ${name}`, { skip, timeout: 90_000 }, async (t) => {
    const server = http.createServer((req, res) => (req.url === "/go" ? reply(res) : res.writeHead(404).end()));
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    t.after(() => (server.closeAllConnections(), server.close()));
    const address = await windows.openWindow(`http://127.0.0.1:${server.address().port}/go`);
    assert.equal(address, "tesla://auth/callback?code=C%2B1&state=S");
  });
}
