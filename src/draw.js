// Turns a reading into what the key or dial shows.
const OLD_SECONDS = 5 * 60; // after this, show the reading as out of date
const IDLE_WATTS = 100; // less than this is the battery's own small change, not worth an arrow
const COLORS = { high: "#34c759", mid: "#ffb020", low: "#ff453a", old: "#7d838c" };

function describe(reading, now = Date.now() / 1000) {
  const { status, percent, watts, time } = reading || {};
  if (status === "signin") return { word: "Sign in" };
  if (typeof percent !== "number") return { word: status ? "No data" : "..." };
  const shown = Math.round(Math.min(100, Math.max(0, percent)));
  const age = Math.max(0, now - (time || 0));
  const old = age > OLD_SECONDS;
  const color = old ? COLORS.old : shown >= 40 ? COLORS.high : shown >= 15 ? COLORS.mid : COLORS.low;
  const mins = Math.floor(age / 60);
  const ago =
    mins < 60 ? `${mins} min ago` : mins < 2880 ? `${Math.floor(mins / 60)} h ago` : `${Math.floor(mins / 1440)} days ago`;
  // Tesla counts power out of the battery as positive, power into it as negative.
  const flow = old || !(Math.abs(watts) >= IDLE_WATTS) ? "" : watts < 0 ? "charging" : "discharging";
  const kw = Number.isFinite(watts) ? (flow || old ? (Math.abs(watts) / 1000).toFixed(1) : "0") : null;
  return { shown, color, note: old ? ago : "", flow, kw };
}

const FRAMES = 3;

/** Three arrowheads, up for charging and down for discharging. The bright one moves with each frame. */
function arrows(flow, frame) {
  const up = flow === "charging";
  const bright = up ? FRAMES - 1 - (frame % FRAMES) : frame % FRAMES;
  return [0, 1, 2]
    .map((i) => {
      const top = 82 + i * 14;
      const points = up ? `114,${top + 10} 124,${top} 134,${top + 10}` : `114,${top} 124,${top + 10} 134,${top}`;
      const color = up ? COLORS.high : COLORS.mid;
      return `<polyline points="${points}" fill="none" stroke="${color}" stroke-opacity="${i === bright ? 1 : 0.4}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join("");
}

const text = (y, size, fill, s, x = 72) =>
  `<text x="${x}" y="${y}" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="${size}" fill="${fill}" text-anchor="middle">${s}</text>`;

const picture = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">` +
  `<rect width="144" height="144" fill="#14171c"/>${body}</svg>`;

const FLOW = { charging: "Charging", discharging: "Discharging" };

/** The charge key. withPower adds the kilowatts under the percentage while power flows. */
function svg({ word, shown, color, note, flow, kw }, frame = 0, withPower = false) {
  const width = word ? 0 : Math.round((shown / 100) * 92);
  const body = word
    ? text(112, 24, "#ffffff", word)
    : note
      ? text(106, 36, "#b5bac2", `${shown}%`) + text(131, 18, "#b5bac2", note)
      : flow && withPower
        ? text(103, shown === 100 ? 34 : 38, "#ffffff", `${shown}%`, 57) +
          text(132, 24, "#ffffff", `${kw} kW`, 57) +
          arrows(flow, frame)
        : flow
        ? text(114, shown === 100 ? 36 : 42, "#ffffff", `${shown}%`, 57) + arrows(flow, frame)
        : text(116, 42, "#ffffff", `${shown}%`);
  return picture(
    `<rect x="18" y="20" width="102" height="44" rx="9" fill="none" stroke="#e8eaed" stroke-width="4"/>` +
    `<rect x="123" y="33" width="7" height="18" rx="3" fill="#e8eaed"/>` +
    (width ? `<rect x="23" y="25" width="${width}" height="34" rx="5" fill="${color}"/>` : "") +
    body,
  );
}

/** The power key: kilowatts into or out of the battery. */
function powerSvg({ word, note, flow, kw }, frame = 0) {
  if (word || kw === null) return picture(text(82, 24, "#ffffff", word || "No data"));
  if (note) return picture(text(70, 44, "#b5bac2", kw) + text(98, 22, "#b5bac2", "kW") + text(128, 18, "#b5bac2", note));
  if (!flow) return picture(text(34, 20, "#b5bac2", "Idle") + text(90, 48, "#ffffff", kw) + text(122, 24, "#b5bac2", "kW"));
  const color = flow === "charging" ? COLORS.high : COLORS.mid;
  return picture(
    text(34, 20, color, FLOW[flow]) +
      text(96, kw.length > 3 ? 42 : 48, "#ffffff", kw, 58) +
      text(124, 24, "#b5bac2", "kW", 58) +
      arrows(flow, frame),
  );
}

module.exports = { describe, svg, powerSvg, COLORS, FRAMES, FLOW };
