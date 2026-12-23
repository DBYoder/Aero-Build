// The desktop's Library: one row of filters, cards, and the details of one workout.
import React, { useEffect, useRef, useState } from "react";
import { Check, Heart, Play, Search, X } from "lucide-react";
import { useBack } from "./back.mjs";
import { Bars, Connected, Facts, Head, Item, longDay, onDay, Popover, Tabs, title } from "./Desk.jsx";
import { atPosition, offPosition, rangeText, sliderPosition, sliders } from "./filters.mjs";
import { ZONES } from "./IntervalProfileChart";
import { stimulusLabel } from "./search.mjs";

const any = (text) => (text === "Off" ? "Any" : text);
const SORTS = [
  ["recommended", "Best match"],
  ["shortest", "Shortest"],
  ["tss", "Highest TSS"],
  ["if", "Highest intensity"],
];
const SOURCES = [
  ["", "All"],
  ["Aero", "Aero"],
  ["Domestique", "Domestique"],
  ["Trainer tests", "Trainer tests"],
  ["Local", "Your files"],
];
const types = { 1: "Recovery", 2: "Endurance", 3: "Tempo and sweet spot", 4: "Threshold", 5: "VO2 max", 6: "Anaerobic", 7: "Sprint" };

/** A slider for a length, a level or a load, and its exact limits. */
function RangeField({ id, label, ranges, setRanges }) {
  const def = sliders[id];
  const range = ranges[id];
  const text = any(rangeText(id, range));
  function set(next) {
    setRanges((prev) => {
      const { [id]: _, ...rest } = prev;
      return next.min == null && next.max == null ? rest : { ...rest, [id]: next };
    });
  }
  const limit = (key, name) => (
    <input
      type="number"
      className="field"
      aria-label={name + " " + label.toLowerCase()}
      placeholder={name}
      min="0"
      max={def.limit}
      step={def.precision}
      value={range?.[key] ?? ""}
      onChange={(e) =>
        set({ min: range?.min, max: range?.max, [key]: e.target.value === "" ? undefined : Number(e.target.value) })
      }
    />
  );
  return (
    <div className="range">
      <div className="line">
        <b className="grow">{label}</b>
        <output>{text}</output>
      </div>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={text}
        min={offPosition(id)}
        max={def.last}
        step={def.step}
        value={sliderPosition(id, range)}
        style={{ "--at": (100 * (sliderPosition(id, range) - offPosition(id))) / (def.last - offPosition(id)) + "%" }}
        onChange={(e) => set(atPosition(id, Number(e.target.value)))}
      />
      <div className="line">
        <small className="grow">Any</small>
        <small>{rangeText(id, atPosition(id, def.last))}</small>
      </div>
      <details>
        <summary>Exact range</summary>
        <div className="line">
          {limit("min", "Minimum")}
          {limit("max", "Maximum")}
        </div>
        {range?.min > range?.max && <p role="alert">Minimum exceeds maximum</p>}
      </details>
    </div>
  );
}

const filterClass = (set) => "filter" + (set ? " set" : "");
function RangeChip({ id, label, ranges, ...rest }) {
  const range = ranges[id];
  const text = rangeText(id, range);
  return (
    <Popover name={label} className={filterClass(range)} label={!range ? label : id === "minutes" ? text : label + " " + text}>
      <RangeField id={id} label={label} ranges={ranges} {...rest} />
    </Popover>
  );
}

function Pick({ label, value, options, onChange }) {
  return (
    <label className="line pick">
      <span className="grow">{label}</span>
      <select className="field" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

function Details({ workout: w, query, ftp, day, favorite, onFavorite, onRide, onAdd, onSchedule, onSimilar, onRemove, onClose }) {
  return (
    <aside className="details" aria-label={title(w)}>
      <div className="line">
        <h2 className="grow">{title(w)}</h2>
        <button type="button" className="text-btn" aria-label="Close" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <Bars intervals={w.intervals} />
      <Facts workout={w} ftp={ftp} />
      <small>
        {stimulusLabel(w, query)} · IF{"\u00a0" + w.ifVal.toFixed(2)} · Peak{"\u00a0" + Math.round((w.peak * ftp) / 100) + "\u00a0W"} ·{" "}
        {w.source === "Local" ? "Your file" : w.source}
      </small>
      {w.description && w.source !== "Domestique" && <p className="about" title={w.description}>{w.description}</p>}
      {day ? (
        <button type="button" className="btn go" onClick={() => onAdd(w)}>
          Add to {onDay(day, { weekday: "long" })}
        </button>
      ) : (
        <button type="button" className="btn go" onClick={() => onRide(w)}>
          <Play size={16} fill="currentColor" /> Ride
        </button>
      )}
      <div className="line">
        {!day && (
          <button type="button" className="btn" onClick={() => onSchedule(w)}>
            Schedule
          </button>
        )}
        <button type="button" className="btn" onClick={() => onSimilar(w)}>
          Similar
        </button>
        <button type="button" className="btn" aria-label="Favorite" aria-pressed={favorite} onClick={() => onFavorite(w.id)}>
          <Heart size={16} fill={favorite ? "currentColor" : "none"} />
        </button>
      </div>
      {w.source === "Local" && (
        <button type="button" className="text-btn" onClick={() => onRemove(w)}>
          Remove from Library
        </button>
      )}
    </aside>
  );
}

export default function DeskLibrary({
  list,
  total,
  ftp,
  search,
  setSearch,
  reading,
  query,
  filters: f,
  filterCount,
  alternatives,
  onAlternatives,
  onCloseAlternatives,
  favorites,
  setFavorites,
  message,
  problem,
  importing,
  onFiles,
  onRemove,
  adding,
  onUpdate,
  addTo,
  onAdd,
  onCancelAdd,
  onRide,
  onSchedule,
  connected,
  issue,
  open,
}) {
  const [shown, setShown] = useState(24);
  const [selected, setSelected] = useState(null);
  const picker = useRef(null);
  useEffect(() => setShown(24), [list]);
  const workout = selected && list.find((w) => w.id === selected);
  const close = () => {
    const card = document.querySelector('.card[aria-pressed="true"]');
    setSelected(null);
    card?.focus({ preventScroll: true });
  };
  useBack(!!workout, close);
  const filtered = filterCount > 0 || !!search.trim();
  const favorite = (id) => setFavorites((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));
  return (
    <>
      <Head title="Library">
        <Connected count={connected} issue={issue} onClick={() => open("devices")} />
      </Head>
      {addTo && (
        <div className="notice">
          <span className="grow">Choose a ride for {longDay(addTo)}</span>
          <button type="button" className="btn" onClick={onCancelAdd}>
            Cancel
          </button>
        </div>
      )}
      {alternatives ? (
        <div className="line wrap">
          <h2 className="grow similar">
            {alternatives.kind === "Similar" ? "Similar to" : alternatives.kind + " than"} {title(alternatives.anchor)}
          </h2>
          <Tabs
            label="Compared to it"
            value={alternatives.kind}
            options={["Similar", "Easier", "Harder", "Shorter", "Longer"].map((kind) => [kind, kind])}
            onChange={(kind) => onAlternatives(alternatives.anchor, kind)}
          />
          <button type="button" className="btn" onClick={onCloseAlternatives}>
            Back to results
          </button>
        </div>
      ) : (
        <div className="filters">
          <label className="find">
            <Search size={18} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search workouts"
              maxLength={250}
              placeholder="Try “45 min threshold” or “3×10”"
              onKeyDown={(e) => e.key === "Escape" && setSearch("")}
            />
          </label>
          <RangeChip id="minutes" label="Length" ranges={f.ranges} setRanges={f.setRanges} />
          <Popover
            name="Type"
            className={filterClass(f.zones.length)}
            label={!f.zones.length ? "Type" : f.zones.length > 1 ? f.zones.length + " types" : types[f.zones[0]]}
          >
            {Object.values(ZONES).map((z) => (
              <button
                key={z.id}
                type="button"
                className="item"
                aria-pressed={f.zones.includes(z.id)}
                onClick={() => f.setZones((old) => (old.includes(z.id) ? old.filter((id) => id !== z.id) : [...old, z.id]))}
              >
                <i style={{ background: z.color }} />
                <span className="grow">{types[z.id]}</span>
                {f.zones.includes(z.id) && <Check size={17} />}
              </button>
            ))}
          </Popover>
          <RangeChip id="level" label="Level" ranges={f.ranges} setRanges={f.setRanges} />
          <Popover label="More" className={filterClass(f.favorites || f.matches || f.source || f.ranges.tss || f.sort !== "recommended")}>
            {(shut) => (
              <>
                <button type="button" className="item" aria-pressed={f.favorites} onClick={() => f.setFavorites(!f.favorites)}>
                  <span className="grow">Favorites</span>
                  {f.favorites && <Check size={17} />}
                </button>
                <button type="button" className="item" aria-pressed={f.matches} onClick={() => f.setMatches(!f.matches)}>
                  <span className="grow">Suggested today</span>
                  {f.matches && <Check size={17} />}
                </button>
                <RangeField id="tss" label="Training load (TSS)" ranges={f.ranges} setRanges={f.setRanges} />
                <Pick label="Source" value={f.source} options={SOURCES} onChange={f.setSource} />
                <Pick label="Sort by" value={f.sort} options={SORTS} onChange={f.setSort} />
                <hr />
                <Item
                  label={importing ? "Importing…" : "Import workout files"}
                  note="ZWO, ERG or MRC"
                  disabled={importing}
                  onClick={() => {
                    shut();
                    picker.current.click();
                  }}
                />
                <Item
                  label={adding ? "Updating…" : "Update free workouts"}
                  note="From Domestique"
                  disabled={adding}
                  onClick={() => {
                    shut();
                    onUpdate();
                  }}
                />
              </>
            )}
          </Popover>
          <input
            type="file"
            accept=".zwo,.erg,.mrc"
            multiple
            hidden
            ref={picker}
            onChange={(e) => {
              if (e.target.files.length) onFiles([...e.target.files]);
              e.target.value = "";
            }}
          />
        </div>
      )}
      <div className="line" role="status">
        <small className="grow">
          {adding && !total ? "Adding workouts…" : `${list.length.toLocaleString()} ${list.length === 1 ? "workout" : "workouts"}`}
          {!alternatives && reading && " · " + reading}
          {message && " · " + message}
          {problem && " · " + problem}
        </small>
        {!alternatives && filtered && (
          <button type="button" className="text-btn" onClick={f.clear}>
            Clear filters
          </button>
        )}
      </div>
      <div className={workout ? "split" : ""}>
        <div>
          <div className="cards">
            {list.slice(0, shown).map((w) => (
              <button
                key={w.id}
                type="button"
                className="card"
                data-workout-seconds={w.durationSec}
                aria-pressed={w === workout}
                onClick={() => setSelected(w === workout ? null : w.id)}
              >
                <b title={w.name}>{title(w)}</b>
                <Bars intervals={w.intervals} />
                <small>
                  {w.durationMin} min · {w.tss} TSS · Level {w.level}
                </small>
              </button>
            ))}
          </div>
          {!list.length && (
            <p className="sub">{alternatives ? "Nothing in that direction." : "Nothing fits. Try a wider range."}</p>
          )}
          {list.length > shown && (
            <button type="button" className="btn more" onClick={() => setShown(shown + 24)}>
              Show more
            </button>
          )}
        </div>
        {workout && (
          <Details
            workout={workout}
            query={query}
            ftp={ftp}
            day={addTo}
            favorite={favorites.includes(workout.id)}
            onFavorite={favorite}
            onRide={onRide}
            onAdd={onAdd}
            onSchedule={onSchedule}
            onSimilar={onAlternatives}
            onRemove={(w) =>
              confirm("Remove this workout and its scheduled dates? Saved rides will be kept.") && onRemove(w.id)
            }
            onClose={close}
          />
        )}
      </div>
    </>
  );
}
