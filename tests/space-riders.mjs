// Simulated riders who play the space game for years, by its real rules.
import { atlas } from "../space/atlas.mjs";
import { blocked, build, PARTS, settle, SHIPS, shipState } from "../space/rules.mjs";
import { dayKey } from "../training.mjs";

const DAY = 86400000;
const START = new Date("2027-01-04T18:00:00").getTime(); // A Monday.
const DAYS = [0, 2, 4, 5, 1, 3];

/** Their rides of a week, as [minutes, share of them in zone 3 and up]. */
export const RIDERS = {
  "3 hours": [[60, 0.45], [60, 0.4], [60, 0.05]],
  "5 hours": [[60, 0.45], [60, 0.4], [75, 0.05], [105, 0.1]],
  "8 hours": [[75, 0.45], [75, 0.4], [90, 0.05], [90, 0.2], [150, 0.1]],
  "12 hours": [[90, 0.4], [90, 0.4], [120, 0.05], [120, 0.2], [90, 0.05], [210, 0.1]],
};

/** What is new in each week, as a map from the week (1 is the first) to names.
 * `share` is how many of the planned rides the rider does. Every fourth week is easy. */
export function play(rides, share, weeks) {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const plans = {};
  const dayMeta = {};
  const days = DAYS.slice(0, rides.length).sort();
  for (let w = 0; w < weeks; w++)
    for (const d of days) {
      const key = dayKey(w * 7 + d, START);
      plans[key] = "workout";
      dayMeta[key] = { weekRole: w % 4 === 3 ? "Deload" : "Build" };
    }

  let book = {};
  let recent = [];
  const news = new Map();
  let finds = 0;
  const note = (w, name) => news.set(w + 1, [...(news.get(w + 1) ?? []), name]);
  for (let w = 0; w < weeks; w++)
    for (let d = 0; d < 7; d++) {
      const start = START + (w * 7 + d) * DAY;
      const now = start + DAY / 12;
      const day = dayKey(0, now);
      if (days.includes(d) && random() < share) {
        const [minutes, hard] = rides[days.indexOf(d)];
        const part = hard * (w % 4 === 3 ? 0.4 : 1);
        const work = { fuel: minutes * (1 - part) * 2, alloy: minutes * part * 3 };
        recent = [...recent.slice(-7), { id: `${w}-${d}`, day, start, seconds: minutes * 60, minutes, work }];
      }
      // Nothing else happens on a day without a ride. A stop has the time of its arrival.
      if (d < 6 && recent.at(-1)?.day !== day) continue;
      const added = settle(book, { rides: recent, plans, planMeta: { dayMeta }, now, today: day });
      book = { ...book, ...added };
      for (const id of Object.keys(added)) if (id.startsWith("stop-")) note(w, id);
      for (const find of atlas(book).found.slice(finds)) note(w, `find-${find.id}`);
      finds = atlas(book).found.length;
      if (d < 6) continue;
      // On Sunday the rider builds everything that they can pay for.
      let state = shipState(book, now);
      for (let s = 0; s < SHIPS.length; s++)
        for (let p = 0; p < PARTS.length; p++)
          if (!blocked(state, s, p)) {
            book = { ...book, ...build(book, s, p, now) };
            state = shipState(book, now);
            note(w, `part-${SHIPS[s].id}-${PARTS[p].id}`);
          }
    }
  return news;
}

/** The most weeks in a row until something is new, and the last week with something new. */
export function waits(news) {
  const weeks = [0, ...[...news.keys()].sort((a, b) => a - b)];
  return { longest: Math.max(...weeks.slice(1).map((w, i) => w - weeks[i])), last: weeks.at(-1) };
}
