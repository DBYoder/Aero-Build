// The drawings: sheets for everything small, and two pictures of each ship. In the
// second one the flames are different, and they take turns.
import React from "react";
import crew from "./art/crew.png";
import findNames from "./art/finds.json";
import finds from "./art/finds.png";
import grounds from "./art/grounds.png";
import haulerA from "./art/hauler-a.png";
import haulerB from "./art/hauler-b.png";
import haulerLevels from "./art/levels-hauler.png";
import bases from "./art/outposts.png";
import planeLevels from "./art/levels-plane.png";
import ringLevels from "./art/levels-ring.png";
import rocketLevels from "./art/levels-rocket.png";
import planeA from "./art/plane-a.png";
import planeB from "./art/plane-b.png";
import ringA from "./art/ring-a.png";
import ringB from "./art/ring-b.png";
import rocketA from "./art/rocket-a.png";
import rocketB from "./art/rocket-b.png";
import sheet from "./art/sheet.png";
import starNames from "./art/stars.json";
import stars from "./art/stars.png";

const SHEET = [780, 826];
/** [left, top, width, height] on the sheet, and for an animation the number of frames
 * and how far apart they are. */
const DRAWINGS = {
  fuel: [568, 618, 32, 32],
  alloy: [466, 618, 32, 32],
  crystal: [500, 618, 32, 32],
  engine: [636, 618, 32, 32],
  tanks: [0, 668, 32, 32],
  power: [704, 618, 32, 32],
  habitat: [670, 618, 32, 32],
  shield: [738, 618, 32, 32],
  comms: [602, 618, 32, 32],
  crate: [182, 618, 40, 40],
  waving: [664, 560, 48, 56],
  cheering: [0, 560, 48, 56],
  repairing: [564, 560, 48, 56],
  pedaling: [100, 560, 56, 56, 8, 58],
  plane: [164, 668, 28, 28],
  rocket: [194, 668, 28, 28],
  hauler: [224, 668, 28, 28],
  ring: [254, 668, 28, 28],
  earth: [152, 276, 108, 108],
  moon: [578, 388, 84, 84],
  mars: [470, 276, 96, 96],
  belt: [592, 486, 150, 70],
  jupiter: [162, 0, 128, 128],
  saturn: [568, 276, 160, 96],
  neptune: [368, 276, 100, 100],
  centauri: [0, 276, 150, 110],
  uranus: [0, 702, 104, 124],
  pluto: [106, 702, 76, 76],
  voyager: [184, 702, 132, 104],
  oort: [318, 702, 156, 104],
  "patch-launch": [74, 486, 72, 72],
  "patch-ramp": [148, 486, 72, 72],
  "patch-moon": [370, 486, 72, 72],
  "patch-rest": [444, 486, 72, 72],
  "patch-mars": [296, 486, 72, 72],
  "patch-hours": [222, 486, 72, 72],
  "patch-saturn": [518, 486, 72, 72],
  "patch-centauri": [0, 486, 72, 72],
  build: [224, 618, 40, 40, 6, 40],
  pickup: [34, 668, 32, 32, 4, 32],
  levelup: [0, 388, 96, 96, 6, 96],
};

/** The stars of the voyages have a sheet of their own, 8 in a row: "star-sirius". */
const [STAR, ACROSS] = [96, 8];
const STAR_SHEET = [STAR * ACROSS, STAR * Math.ceil(starNames.length / ACROSS)];
starNames.forEach((id, i) => (DRAWINGS["star-" + id] = [(i % ACROSS) * STAR, Math.floor(i / ACROSS) * STAR, STAR, STAR]));

/** `size` is how many CSS pixels one pixel of the drawing gets. */
export function Art({ name, size = 1, label, className = "", style }) {
  const [left, top, width, height, frames, step] = DRAWINGS[name];
  const [image, [wide, high]] = name.startsWith("star-") ? [stars, STAR_SHEET] : [sheet, SHEET];
  return (
    <span
      className={"sp-art " + (frames ? "sp-frames " : "") + className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{
        width: width * size,
        height: height * size,
        backgroundImage: `url(${image})`,
        backgroundSize: `${wide * size}px ${high * size}px`,
        backgroundPosition: `${-left * size}px ${-top * size}px`,
        ...(frames && {
          "--from": -left * size + "px",
          "--to": -(left + step * frames) * size + "px",
          "--top": -top * size + "px",
          animationTimingFunction: `steps(${frames})`,
        }),
        ...style,
      }}
    />
  );
}

/** A find of the atlas. They have a sheet of their own, 13 in a row. */
export function Find({ id, size = 1, className = "" }) {
  const [side, across, i] = [48 * size, 13, findNames.indexOf(id)];
  return (
    <span
      className={"sp-art " + className}
      aria-hidden
      style={{
        width: side,
        height: side,
        backgroundImage: `url(${finds})`,
        backgroundSize: `${side * across}px auto`,
        backgroundPosition: `${-(i % across) * side}px ${-Math.floor(i / across) * side}px`,
      }}
    />
  );
}

/** One of the crew (crew.mjs), by their place there. There is a suit for every rank, and
 * rank 0 is only an outline. */
export function Face({ index, rank, size = 1 }) {
  const side = 72 * size;
  return (
    <span
      className="sp-art"
      aria-hidden
      style={{
        width: side,
        height: side,
        backgroundImage: `url(${crew})`,
        backgroundSize: `${side * 8}px auto`,
        backgroundPosition: `${-rank * side}px ${-index * side}px`,
      }}
    />
  );
}
/** An outpost with its star. It has a ground and a style of its own, which follow from its
 * number, so that two in a row never look alike. `ghost` is a building that isn't there
 * yet, and `spark` one that was built just now. */
export function OutpostArt({ base: { id, name, number, built }, ghost, spark, size = 2 }) {
  const [wide, high] = [48 * size, 64 * size];
  const style = number % 3;
  return (
    <span className="sp-outpost" role="img" aria-label={`The outpost at ${name}`} style={{ minHeight: 90 * size }}>
      <Art name={id === "centauri" ? id : "star-" + id} size={id === "centauri" ? 0.75 * size : size} className={number % 2 ? "sp-left" : ""} />
      <span
        className="sp-art"
        style={{
          height: 84 * size,
          backgroundImage: `url(${grounds})`,
          backgroundSize: `${360 * size}px ${84 * 4 * size}px`,
          backgroundPosition: `50% ${-(number % 4) * 84 * size}px`,
        }}
      />
      {built.map(
        (there, i) =>
          (there || i === ghost) && (
            <span
              key={i}
              className={"sp-art sp-building" + (there ? "" : " sp-plan")}
              style={{
                width: wide,
                height: high,
                marginLeft: ((i - 2) * 34 - 24) * size,
                bottom: [9, 10, 7, 10, 8][i] * size,
                backgroundImage: `url(${bases})`,
                backgroundSize: `${wide * 5}px ${high * 3}px`,
                backgroundPosition: `${-i * wide}px ${-style * high}px`,
              }}
            >
              {i === spark && <Art name="build" size={size} />}
            </span>
          ),
      )}
    </span>
  );
}
export const artSize = (name) => DRAWINGS[name].slice(2, 4);

const SHIPS = {
  plane: [planeA, planeB, planeLevels],
  rocket: [rocketA, rocketB, rocketLevels],
  hauler: [haulerA, haulerB, haulerLevels],
  ring: [ringA, ringB, ringLevels],
};
/** The size of one picture of a ship. There are 8 in a row, one for every set of parts. */
export const SHIP_SIZE = [206, 252];

/** A ship with the parts in `built`. `ghost` shows it with these parts, on and off. A
 * ship with all six also shows the `levels` of its parts, and `ghostUp` is the part that
 * is shown one level higher, on and off. */
export function ShipArt({ ship, built, ghost, levels, ghostUp, size, label }) {
  const [width, height] = SHIP_SIZE;
  const picture = (image, [across, down], [x, y], className, key) => (
    <span
      key={key}
      className={"sp-art sp-layer " + className}
      style={{
        backgroundImage: `url(${image})`,
        backgroundSize: `${width * across * size}px ${height * down * size}px`,
        backgroundPosition: `${-x * width * size}px ${-y * height * size}px`,
      }}
    />
  );
  const layer = (image, parts, className) => picture(image, [8, 8], [parts % 8, Math.floor(parts / 8)], className);
  const [still, flame, higher] = SHIPS[ship];
  // A column for each part, and rows for the levels 2 to 5.
  const upgrade = (part, level, className) => level > 1 && picture(higher, [6, 4], [part, level - 2], className, part + className);
  return (
    <span className="sp-ship" role="img" aria-label={label} style={{ width: width * size, height: height * size }}>
      {layer(still, built, "")}
      {layer(flame, built, "sp-flame")}
      {ghost != null && layer(still, ghost, "sp-ghost")}
      {built === 63 && levels?.map((level, part) => upgrade(part, level, ""))}
      {ghostUp != null && upgrade(ghostUp, levels[ghostUp] + 1, "sp-ghost")}
    </span>
  );
}

/** A bar of small blocks. */
export function Blocks({ part, of = 20, tone = "fuel", label }) {
  const full = Math.min(of, Math.max(part > 0 ? 1 : 0, Math.floor(part * of + 1e-9)));
  return (
    <span className={"sp-blocks sp-" + tone} role={label ? "img" : undefined} aria-label={label}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < full ? "sp-full" : ""} />
      ))}
    </span>
  );
}

export const count = (n) => Math.round(n).toLocaleString("en-US");
