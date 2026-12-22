// The Library screen of the Android app: search, filters and short cards.
import React, { useRef, useState } from "react";
import { CalendarPlus, Heart, Search, Shuffle, Trash2 } from "lucide-react";
import { MoreOnScroll, Sheet } from "./AndroidShell";
import { atPosition, offPosition, rangeText, sliderPosition, sliders } from "./filters.mjs";
import { IntervalProfileChart, ZONES } from "./IntervalProfileChart";
import { Choice, Group, Row, Slide, Switch } from "./Menu.jsx";
import { shortDay } from "./MobileDialogs.jsx";
import { workoutKcal } from "./training.mjs";

const kinds = ["Similar", "Easier", "Harder", "Shorter", "Longer"];
const sorts = [
  ["recommended", "Best match"],
  ["shortest", "Shortest"],
  ["tss", "Highest TSS"],
  ["if", "Hardest"],
];
const sources = [
  ["", "All"],
  ["Aero", "Aero"],
  ["Domestique", "Domestique"],
  ["Trainer tests", "Trainer tests"],
  ["Local", "Your files"],
];

function Card({ workout: w, ftp, favorite, addTo, onRide, onSchedule, onFavorite, onAlternatives, onRemove }) {
  const zone = ZONES[w.zone];
  return (
    <article className="workout-card" data-workout-seconds={w.durationSec}>
      <h3>{w.name}</h3>
      <p className="menu-note">
        <i className="zone-dot" style={{ background: zone.color }} />
        {w.durationMin} min • {w.tss} TSS • {workoutKcal(w, ftp)} kcal • Level {w.level}
      </p>
      <IntervalProfileChart intervals={w.intervals} ftp={ftp} height={70} mode="compact" />
      <div className="card-actions">
        <button type="button" onClick={onRide}>
          {addTo ? "Add to " + addTo : "Ride now"}
        </button>
        {!addTo && (
          <button type="button" className="round-button" aria-label={"Schedule " + w.name} onClick={onSchedule}>
            <CalendarPlus size={20} />
          </button>
        )}
        <button type="button" className="round-button" aria-label={"Workouts like " + w.name} onClick={onAlternatives}>
          <Shuffle size={20} />
        </button>
        <button
          type="button"
          className="round-button"
          aria-label={"Favorite " + w.name}
          aria-pressed={favorite}
          onClick={onFavorite}
        >
          <Heart size={20} fill={favorite ? "currentColor" : "none"} />
        </button>
        {onRemove && (
          <button type="button" className="round-button" aria-label={"Remove " + w.name} onClick={onRemove}>
            <Trash2 size={20} />
          </button>
        )}
      </div>
    </article>
  );
}

const counted = (n) => n + (n === 1 ? " workout" : " workouts");

function Filters({ f, count, onClose, importing, adding, hasDomestique, onDomestique, onFiles }) {
  const picker = useRef(null);
  return (
    <Sheet label="Filters" onClose={onClose} footer={<button onClick={onClose}>Show {counted(count)}</button>}>
      <div className="menu-rows">
        {Object.entries(sliders).map(([id, def]) => (
          <Slide
            key={id}
            label={{ minutes: "Duration", level: "Level", tss: "Stress (TSS)" }[id]}
            text={f.ranges[id] ? rangeText(id, f.ranges[id]) : "Any"}
            value={sliderPosition(id, f.ranges[id])}
            min={offPosition(id)}
            max={def.last}
            step={def.step}
            onChange={(value) =>
              f.setRanges(({ [id]: _, ...rest }) =>
                value < def.first ? rest : { ...rest, [id]: atPosition(id, value) },
              )
            }
          />
        ))}
        <div className="zone-picks" role="group" aria-label="Zones">
          {Object.values(ZONES).map((z) => {
            const on = f.zones.includes(z.id);
            return (
              <button
                key={z.id}
                type="button"
                className="chip"
                aria-pressed={on}
                style={on ? { background: z.color } : undefined}
                onClick={() => f.setZones((old) => (on ? old.filter((id) => id !== z.id) : [...old, z.id]))}
              >
                {z.id === 4 ? "Threshold" : z.id === 1 ? "Recovery" : z.name.split(" ")[0]}
              </button>
            );
          })}
        </div>
        <Choice label="Sort by" value={f.sort} options={sorts} onChange={f.setSort} />
        <Choice label="Source" value={f.source} options={sources} onChange={f.setSource} />
        <Switch label="Favorites only" checked={f.favorites} onChange={f.setFavorites} />
        <Switch label="Coach’s matches only" checked={f.matches} onChange={f.setMatches} />
        <Row label="Clear filters" tone="danger" onClick={f.clear} />
      </div>
      <Group title="Add workouts">
        <Row
          label={hasDomestique ? "Update Domestique" : "Add Domestique"}
          note={adding ? "Loading…" : hasDomestique ? "" : "4,000 free workouts"}
          disabled={adding}
          onClick={() => {
            onDomestique();
            onClose();
          }}
        />
        <Row
          label="Import your files"
          note="ZWO, ERG or MRC"
          disabled={importing}
          onClick={() => picker.current.click()}
        />
        {/* Android has no file type for these, so its picker would grey them out. */}
        <input
          type="file"
          multiple
          hidden
          ref={picker}
          onChange={(e) => {
            if (!e.target.files.length) return;
            // The result shows in the library, behind this sheet.
            onFiles([...e.target.files]);
            onClose();
            e.target.value = "";
          }}
        />
      </Group>
    </Sheet>
  );
}

export default function MobileLibrary({
  list,
  shown,
  onMore,
  search,
  setSearch,
  summary,
  message,
  problem,
  filters,
  filterCount,
  alternatives,
  onAlternatives,
  onCloseAlternatives,
  importing,
  adding,
  hasDomestique,
  onDomestique,
  onFiles,
  onRemove,
  favorites,
  setFavorites,
  ftp,
  onRide,
  onSchedule,
  addTo,
  onAdd,
  onCancelAdd,
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="library">
      {addTo && (
        <div className="menu-rows">
          <Row label={"Add to " + shortDay(addTo)}>
            <button type="button" className="menu-action" onClick={onCancelAdd}>
              Cancel
            </button>
          </Row>
        </div>
      )}
      {alternatives ? (
        <div className="menu-rows">
          <Row label={"Like " + alternatives.anchor.name} note={counted(list.length)}>
            <button type="button" className="menu-action" onClick={onCloseAlternatives}>
              Back
            </button>
          </Row>
          <div className="chip-row" role="group" aria-label="Kind">
            {kinds.map((kind) => (
              <button
                key={kind}
                type="button"
                className="chip"
                aria-pressed={alternatives.kind === kind}
                onClick={() => onAlternatives(alternatives.anchor, kind)}
              >
                {kind}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="library-search">
            <label>
              <Search size={20} />
              <input
                type="search"
                enterKeyHint="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
                aria-label="Search workouts"
                maxLength={250}
                placeholder="45 min threshold"
              />
            </label>
            <button type="button" aria-pressed={filterCount > 0} onClick={() => setOpen(true)}>
              Filters{filterCount ? " • " + filterCount : ""}
            </button>
          </div>
          <p className="menu-status" role="status">
            {importing ? "Loading workouts…" : counted(list.length)}
            {adding && !hasDomestique && " • Adding 4,000 more…"}
            {summary && " • " + summary}
          </p>
          {message && (
            <p role="status" className="menu-status">
              {message}
            </p>
          )}
          {problem && (
            <p role="alert" className="menu-alert">
              {problem}
            </p>
          )}
          {problem && !hasDomestique && !addTo && (
            <div className="menu-rows">
              <Row label="4,000 workouts are missing">
                <button type="button" className="menu-action" onClick={onDomestique}>
                  Try again
                </button>
              </Row>
            </div>
          )}
        </>
      )}
      {!list.length && (
        <p className="menu-status">{alternatives ? "None. Try Similar." : "No workouts match."}</p>
      )}
      <div className="workout-cards">
        {list.slice(0, shown).map((w) => (
          <Card
            key={w.id}
            workout={w}
            ftp={ftp}
            favorite={favorites.includes(w.id)}
            addTo={addTo && shortDay(addTo)}
            onRide={() => (addTo ? onAdd(w) : onRide(w))}
            onSchedule={() => onSchedule(w)}
            onAlternatives={() => onAlternatives(w)}
            onFavorite={() =>
              setFavorites((old) => (old.includes(w.id) ? old.filter((id) => id !== w.id) : [...old, w.id]))
            }
            onRemove={
              w.source === "Local" &&
              (() => {
                if (confirm("Remove this workout? Your rides are kept.")) onRemove(w.id);
              })
            }
          />
        ))}
      </div>
      {shown < list.length && <MoreOnScroll key={shown} onReach={onMore} />}
      {open && (
        <Filters
          f={filters}
          count={list.length}
          onClose={() => setOpen(false)}
          importing={importing}
          adding={adding}
          hasDomestique={hasDomestique}
          onDomestique={onDomestique}
          onFiles={onFiles}
        />
      )}
    </div>
  );
}
