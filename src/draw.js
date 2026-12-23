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
  return { shown, color, note: old ? ago : "", flow };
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

function svg({ word, shown, color, note, flow }, frame = 0) {
  const text = (y, size, fill, s, x = 72) =>
    `<text x="${x}" y="${y}" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="${size}" fill="${fill}" text-anchor="middle">${s}</text>`;
  const width = word ? 0 : Math.round((shown / 100) * 92);
  const body = word
    ? text(112, 24, "#ffffff", word)
    : note
      ? text(106, 36, "#b5bac2", `${shown}%`) + text(131, 18, "#b5bac2", note)
      : flow
        ? text(114, shown === 100 ? 36 : 42, "#ffffff", `${shown}%`, 57) + arrows(flow, frame)
        : text(116, 42, "#ffffff", `${shown}%`);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">` +
    `<rect width="144" height="144" fill="#14171c"/>` +
    `<rect x="18" y="20" width="102" height="44" rx="9" fill="none" stroke="#e8eaed" stroke-width="4"/>` +
    `<rect x="123" y="33" width="7" height="18" rx="3" fill="#e8eaed"/>` +
    (width ? `<rect x="23" y="25" width="${width}" height="34" rx="5" fill="${color}"/>` : "") +
    body +
    `</svg>`
  );
}

module.exports = { describe, svg, COLORS, FRAMES };
