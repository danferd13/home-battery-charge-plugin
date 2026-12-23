// A pretend Tesla, so the tests never touch the real one.
const http2 = require("node:http2");

async function fakeTesla() {
  const s = { n: 1, log: [], live: [], products: [{ vehicle_id: 1 }, { resource_type: "battery", energy_site_id: 999 }] };
  const server = http2.createServer();
  server.on("stream", (stream, h) => {
    let body = "";
    stream.on("data", (c) => (body += c));
    stream.on("end", () => {
      const path = h[":path"];
      s.log.push(path);
      const answer = (status, json) => {
        stream.respond({ ":status": status, "content-type": "application/json" });
        stream.end(JSON.stringify(json));
      };
      if (path === "/oauth2/v3/token") {
        s.body = body;
        if (s.dead) return answer(401, { error: "login_required" });
        s.n++;
        return answer(200, { access_token: `AT${s.n}`, refresh_token: `RT${s.n}`, expires_in: 28800 });
      }
      if (h.authorization !== `Bearer AT${s.n}`) return answer(401, {});
      if (s.code) return answer(s.code, { error: "site 999" });
      if (path === "/api/1/products") return answer(200, { response: s.products });
      answer(200, { response: { percentage_charged: 64.27, battery_power: -2345.6 } });
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  s.origin = `http://127.0.0.1:${server.address().port}`;
  s.close = () => server.close();
  return s;
}

const flip = (b) => Buffer.from(b).map((x) => x ^ 90);
const fakeVault = { protect: async (t) => flip(Buffer.from(t)), unprotect: async (b) => flip(b).toString() };

module.exports = { fakeTesla, fakeVault };
