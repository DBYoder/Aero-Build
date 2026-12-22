import { meterNames } from "./meters.mjs";
import { beep } from "./RideOptions";
import { requiredMetric } from "./motion.mjs";
import React, {
  useState,
  useMemo,
  useCallback,
  useRef,
  useEffect,
} from "react";
import { Heart, Pause, Play, Settings2 } from "lucide-react";
import { video, speed } from "./services.mjs";
import { controlLabel } from "./shared/controls";
import { stepAt, targetPower } from "./training.mjs";
import { readiness, modes } from "./Devices";
import { QuickSettings, useRide } from "./Ride";
import { useBack } from "./back.mjs";
import MobileRide from "./MobileRide";
import { android, haptic } from "./platform.mjs";
import {
  IntervalProfileChart,
  formatTime,
  ZONES,
} from "./IntervalProfileChart";
export default function WorkoutHUD({
  workout,
  initialScale,
  sessionFtp,
  hw,
  resume,
  feeling,
  setProfile,
  profile,
  onFinish,
  showToast,
}) {
  const [intervals, setIntervals] = useState(
    resume?.intervals || workout.intervals,
  );
  const [aspectLock, setAspectLock] = useState(false);
  const [showRemainingTotal, setShowRemainingTotal] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(resume?.elapsedSec || 0);
  const [intensityPct, setIntensityPct] = useState(initialScale || 100);
  const [holdProgress, setHoldProgress] = useState(0);
  const holdTimerRef = useRef(null);
  const lastBeepRef = useRef(-1);
  const totalSec = useMemo(
    () => intervals.reduce((a, b) => a + b.durationSec, 0) || 1,
    [intervals],
  );

  const { currentIdx, currentBlock, nextBlock, blockRemaining } = useMemo(
    () => stepAt(intervals, elapsedSec),
    [intervals, elapsedSec],
  );
  const ftp = resume?.ftp ?? sessionFtp ?? profile.ftp;
  const targetWatts = targetPower(currentBlock, ftp, intensityPct);
  const ride = useRide({
    hw,
    workout,
    resume,
    profile: { ...profile, ftp },
    onFinish,
    showToast,
    elapsedSec,
    setElapsedSec,
    totalSec,
    targetWatts,
    intervals,
    intensityPct,
    feeling: resume ? resume.feeling : feeling,
  });
  const { isPlaying, tracePoints, fault, displayed: currentWatts } = ride;
  const currentHr = hw.state.hr,
    currentCadence = hw.state.rpm;
  const finishRef = useRef(ride.finish);
  finishRef.current = ride.finish;
  const issue = readiness(hw.state);
  useEffect(() => {
    let lock,
      closed = false;
    async function wake() {
      if (document.visibilityState !== "visible") return;
      try {
        lock = await navigator.wakeLock?.request("screen");
        if (closed) lock?.release();
      } catch {}
    }
    wake();
    document.addEventListener("visibilitychange", wake);

    return () => {
      closed = true;
      lock?.release();
      clearInterval(holdTimerRef.current);

      document.removeEventListener("visibilitychange", wake);
    };
  }, []);

  // Android's notification, for a rider who has another app on screen.
  useEffect(() => {
    if (!android || !(isPlaying || ride.hasPoints)) return;
    window.aero.rideStatus({
      running: isPlaying,
      title: workout.name + " • " + formatTime(totalSec - elapsedSec) + " left",
      text: isPlaying
        ? `${currentWatts ?? "–"} W • Target ${targetWatts} W • ${formatTime(blockRemaining)} ${currentBlock?.name || ""}`
        : fault || "Paused. The trainer is released.",
    });
  }, [isPlaying, elapsedSec, targetWatts, fault]);
  useEffect(() => {
    if (!android) return;
    const pause = () => command.current("pause");
    window.addEventListener("aero:pause", pause);
    return () => window.removeEventListener("aero:pause", pause);
  }, []);

  // Audio countdown beeps for final 3 seconds of each interval
  useEffect(() => {
    if (profile.audioCues === false || !isPlaying || blockRemaining < 1 || blockRemaining > 3) return;
    const id = currentIdx + ":" + elapsedSec;
    if (lastBeepRef.current === id) return;
    lastBeepRef.current = id;
    beep(blockRemaining,profile.cueVolume).catch(()=>showToast("Audio unavailable. Check your sound output."));
  }, [blockRemaining, currentIdx, elapsedSec, profile.audioCues, profile.cueVolume, isPlaying, showToast]);

  const handleSkipInterval = useCallback(() => {
    if (currentIdx === intervals.length - 1) {
      showToast("Final interval • hold End to finish");
      return;
    }
    let acc = 0;
    for (let i = 0; i <= currentIdx; i++) acc += intervals[i].durationSec;
    setElapsedSec(Math.min(totalSec - 1, acc));
    showToast("Skipped to next interval", "info");
  }, [currentIdx, intervals, totalSec, showToast]);

  const handleExtendInterval = useCallback(() => {
    setIntervals((prev) =>
      prev.map((blk, i) =>
        i === currentIdx ? { ...blk, durationSec: blk.durationSec + 60 } : blk,
      ),
    );
    showToast("Extended current interval by +1:00", "info");
  }, [currentIdx, showToast]);

  function dispatchAction(action) {
    if (action === "settings") {
      if (ride.quick) ride.close();
      else ride.settings();
      return;
    }
    if (action === "pause") {
      ride.release();
      return;
    }
    if (ride.quick) return;
    if (action === "playPause") ride.toggle();
    if (action === "up" || action === "more")
      setIntensityPct((p) => Math.min(150, p + (action === "up" ? 5 : 1)));
    if (action === "down" || action === "less")
      setIntensityPct((p) => Math.max(50, p - (action === "down" ? 5 : 1)));
    if (action === "reset") setIntensityPct(100);
    if (action === "right") handleSkipInterval();
    if (action === "left") handleExtendInterval();
    if (action === "back") ride.settings();
    if (action === "previous")
      setElapsedSec(
        intervals
          .slice(0, Math.max(0, currentIdx - 1))
          .reduce((sum, b) => sum + b.durationSec, 0),
      );
  }
  const command = useRef(dispatchAction);
  command.current = dispatchAction;
  useEffect(
    () =>
      window.aero?.listen((m) => {
        if (m.type === "ride") command.current(m.action);
      }),
    [],
  );

  const startHoldEnd = () => {
    const start = Date.now();
    clearInterval(holdTimerRef.current);
    holdTimerRef.current = setInterval(() => {
      const pct = Math.min(100, ((Date.now() - start) / 1500) * 100);
      setHoldProgress(pct);
      if (pct >= 100) {
        clearInterval(holdTimerRef.current);
        haptic("confirm");
        finishRef.current();
      }
    }, 30);
  };
  const cancelHoldEnd = () => {
    clearInterval(holdTimerRef.current);
    setHoldProgress(0);
  };

  const diffW = currentWatts == null ? 0 : currentWatts - targetWatts;
  const diffPct = targetWatts > 0 ? Math.abs(diffW) / targetWatts : 0;
  const lockColor =
    currentWatts == null
      ? "#94a3b8"
      : diffPct <= 0.03
        ? "#22C55E"
        : diffPct <= 0.08
          ? "#F59E0B"
          : "#EF4444";
  const lockPos =
    currentWatts == null
      ? 50
      : Math.max(
          8,
          Math.min(92, 50 + (diffW / Math.max(30, targetWatts * 0.2)) * 40),
        );
  const activeZone = ZONES[currentBlock?.zone] || ZONES[4];
  // Android's back button never leaves a running ride. It pauses, which
  // releases the trainer, and offers to end the ride.
  useBack(android, () =>
    ride.isPlaying || ride.releasing || ride.hasPoints ? ride.settings() : ride.finish(),
  );
  const prompt = ride.releasing
    ? "Releasing trainer…"
    : fault || ride.autoHint ||
      (issue
        ? issue + (android ? "" : " • Quick settings")
        : "Confirm FTP " +
          ftp +
          " W • Peak target " +
          Math.round((workout.peak * ftp * intensityPct) / 10000) +
          " W • Press " + (android ? "Start" : "Play"));
  const overlays = (
    <>
      {ride.quick && (
        <QuickSettings
          ride={ride}
          hw={hw}
          profile={profile}
          setProfile={setProfile}
        />
      )}
      {hw.message && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 bg-[#111827] text-amber-200 rounded-full px-5 py-3 text-sm font-bold border border-amber-300/40 z-50">
          {hw.message}
        </div>
      )}
    </>
  );
  if (android)
    return (
      <>
        <MobileRide
          {...{ workout, intervals, currentIdx, currentBlock, nextBlock, blockRemaining }}
          {...{ elapsedSec, totalSec, targetWatts, intensityPct, ftp, ride, hw, profile }}
          remaining={showRemainingTotal}
          onToggleTotal={() => setShowRemainingTotal((v) => !v)}
          watts={currentWatts}
          zone={activeZone}
          lock={{ pos: lockPos, color: lockColor, diff: diffW }}
          hold={{ progress: holdProgress, start: startHoldEnd, cancel: cancelHoldEnd }}
          message={prompt}
          act={dispatchAction}
        />
        {overlays}
      </>
    );
  return (
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#090B10] text-white flex items-center justify-center select-none">
      {/* FULL-BLEED 16:9 VIEWPORT OR LOCKED 16:9 ASPECT-VIDEO FRAME */}
      <div
        className={`flex flex-col overflow-hidden bg-[#090B10] ${
          aspectLock
            ? "aspect-video w-full max-h-screen max-w-[177.78vh] border border-white/15 rounded-2xl shadow-2xl"
            : "w-full h-full"
        }`}
      >
        {/* TOP STATUS BAR (h-11 shrink-0) */}
        <div className="h-11 shrink-0 px-4 bg-white/[0.04] backdrop-blur-xl border-b border-white/10 flex items-center justify-between gap-2 z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-xs sm:text-sm font-extrabold tracking-wide uppercase truncate">
              {workout.name}
            </span>
            <span
              className="px-2.5 py-0.5 rounded-full text-[10px] font-bold border shrink-0"
              style={{
                backgroundColor: `${activeZone.color}20`,
                borderColor: `${activeZone.color}55`,
                color: activeZone.color,
              }}
            >
              INTERVAL {currentIdx + 1} OF {intervals.length} •{" "}
              {activeZone.short}
            </span>
            <span className="hidden md:inline-flex items-center gap-1.5 text-[10px] text-emerald-300 font-semibold shrink-0">
              <span
                className={
                  "w-1.5 h-1.5 rounded-full " +
                  (isPlaying ? "bg-emerald-400 animate-pulse" : "bg-slate-400")
                }
              />
              {modes[hw.state.route.mode]} • {isPlaying ? "LIVE" : "PAUSED"}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setAspectLock((a) => !a)}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                aspectLock
                  ? "bg-cyan-500/20 border-cyan-400 text-cyan-300"
                  : "bg-white/5 border-white/10 text-[#A1A7B8] hover:text-white"
              }`}
              title="Toggle between Fill Viewport and Locked 16:9 Aspect Ratio"
            >
              {aspectLock ? "16:9 Lock" : "Fill"}
            </button>
            {(hw.desktop.config?.plexEnabled !== false || hw.desktop.open) && (
              <button
                className={
                  "action " +
                  (hw.desktop.mediaFocus
                    ? "!bg-amber-400 !text-slate-900"
                    : hw.desktop.open
                      ? "text-emerald-300"
                      : "text-amber-300")
                }
                onClick={() =>
                  hw.desktop.open ? window.aero.toggle() : video(showToast)
                }
                title={
                  hw.desktop.open
                    ? "Switch controls • " + hw.desktop.config.combo
                    : "Open Plex"
                }
              >
                {hw.desktop.open
                  ? controlLabel(hw.desktop.mediaFocus)
                  : "Open Plex"}
              </button>
            )}
            <button
              className="action inline-flex items-center gap-1.5"
              onClick={ride.settings}
            >
              <Settings2 size={14} />
              Quick settings
            </button>
            <button
              onMouseDown={startHoldEnd}
              onMouseUp={cancelHoldEnd}
              onMouseLeave={cancelHoldEnd}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.repeat) startHoldEnd();
              }}
              onKeyUp={cancelHoldEnd}
              onBlur={cancelHoldEnd}
              onTouchCancel={cancelHoldEnd}
              onTouchStart={startHoldEnd}
              onTouchEnd={cancelHoldEnd}
              className="relative overflow-hidden px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[10px] font-bold"
            >
              <div
                className="absolute inset-0 bg-rose-500/50 transition-all duration-75"
                style={{ width: `${holdProgress}%` }}
              />
              <span className="relative z-10">Hold End</span>
            </button>
          </div>
        </div>

        {/* Ride stage */}
        {!isPlaying && (
          <div className="text-center text-sm py-1 text-amber-300">
            {prompt}
          </div>
        )}
        <div className="flex-1 min-h-0 flex flex-col">
          {/* 3-COLUMN TELEMETRY COCKPIT (NO MPA) */}
          <div className="shrink-0 grid grid-cols-3 gap-3 px-4 py-2.5 tabular">
            {/* LEFT CARD: STACKED INTERVAL TIME & TOTAL WORKOUT TIME */}
            <div className="bg-white/[0.04] backdrop-blur-xl rounded-2xl px-4 py-2.5 border border-white/10 flex flex-col justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A7B8]">
                  Interval Time
                </div>
                <div className="text-[clamp(2rem,4.2vw,4rem)] font-bold leading-none tracking-tight text-white mt-0.5">
                  {formatTime(blockRemaining)}
                </div>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowRemainingTotal((v) => !v);
                }}
                className="text-left mt-2 pt-2 border-t border-white/10 group"
                title="Click to toggle Remaining vs Elapsed"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A7B8] group-hover:text-white transition">
                  Total {showRemainingTotal ? "Remaining" : "Elapsed"}
                </div>
                <div className="text-[clamp(1.5rem,3.1vw,3rem)] font-bold leading-none tracking-tight text-slate-200 mt-0.5">
                  {formatTime(
                    showRemainingTotal ? totalSec - elapsedSec : elapsedSec,
                  )}
                </div>
              </button>
            </div>

            {/* CENTER CARD: STACKED CURRENT POWER + CENTERED TARGET ZONE BAR + TARGET POWER */}
            <div className="bg-white/[0.04] backdrop-blur-xl rounded-2xl px-4 py-2.5 border border-white/10 flex flex-col justify-between text-center">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A7B8]">
                  Current power{" "}
                  {profile.smoothing > 1 ? " • " + profile.smoothing + "s" : ""}{" "}
                  • {requiredMetric(hw.state.route) !== "watts" ? "Sensor only" : meterNames[hw.state.route.watts] || "Trainer"}
                </div>
                <div className="text-[clamp(2.2rem,4.5vw,4.25rem)] font-bold leading-none tracking-tight text-white mt-0.5">
                  {currentWatts ?? "—"}
                  <span className="text-lg sm:text-2xl text-emerald-400 ml-1">
                    W
                  </span>
                </div>
              </div>

              {/* Centered Glowing Power Target Zone Lock Bar */}
              <div className="my-1.5">
                <div className="h-3 w-full rounded-full bg-white/10 relative overflow-hidden border border-white/10">
                  <div className="absolute left-[42%] right-[42%] top-0 bottom-0 bg-emerald-400/30 border-x border-emerald-400/70" />
                  <div
                    className="absolute top-0 bottom-0 w-4 -ml-2 rounded-full transition-all duration-200 shadow-lg"
                    style={{
                      left: `${lockPos}%`,
                      backgroundColor: lockColor,
                      boxShadow: `0 0 12px ${lockColor}`,
                    }}
                  />
                </div>
                <div
                  className="text-[10px] font-bold mt-1 tracking-wide"
                  style={{ color: lockColor }}
                >
                  {currentWatts == null ? (
                    requiredMetric(hw.state.route) === "watts" ? "WAITING FOR POWER" : "FREE RIDE"
                  ) : (
                    <>
                      {diffW >= 0 ? `+${diffW} W` : `${diffW} W`} •{" "}
                      {diffPct <= 0.03
                        ? "ON TARGET"
                        : diffW > 0
                          ? "OVER TARGET"
                          : "UNDER TARGET"}
                      {meterNames[hw.state.route.watts] && ride.tenSecondPower != null
                        ? " · 10s avg " + ride.tenSecondPower + " W"
                        : ""}
                    </>
                  )}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A7B8]">
                  Target power ({intensityPct}%){" "}
                  {hw.state.route.mode === "match" && hw.state.target != null
                    ? " • Trainer " + hw.state.target + " W · " + (hw.state.matchPhase || "settling")
                    : hw.state.route.mode === "erg" && meterNames[hw.state.route.watts] && hw.state.target != null
                      ? " • ERG command " + hw.state.target + " W"
                      : ""}
                </div>
                <div
                  className="text-[clamp(1.5rem,3.1vw,3rem)] font-bold leading-none tracking-tight mt-0.5"
                  style={{ color: activeZone.color }}
                >
                  {targetWatts}
                  <span className="text-base sm:text-xl ml-1">W</span>
                </div>
              </div>
            </div>

            {/* RIGHT CARD: STACKED HEART RATE & CADENCE */}
            <div className="bg-white/[0.04] backdrop-blur-xl rounded-2xl px-4 py-2.5 border border-white/10 flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A7B8]">
                    Heart Rate{" "}
                    {hw.state.sources.hr &&
                      "• " +
                        (hw.state.sources.hr === "belt" ? "Strap" : "Trainer")}
                  </div>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-[clamp(2rem,4.2vw,4rem)] font-bold leading-none tracking-tight text-white">
                      {currentHr ?? "—"}
                    </span>
                    <span className="text-xs font-bold text-rose-400">BPM</span>
                  </div>
                </div>
                <Heart className="w-5 h-5 text-rose-500 fill-current animate-pulse shrink-0 mt-1" />
              </div>

              <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A7B8]">
                    Cadence{" "}
                    <span className="inline-block max-w-36 truncate align-bottom">
                      {hw.state.sources.rpm
                        ? " • " + (hw.state.devices[hw.state.sources.rpm] || hw.state.sources.rpm)
                        : hw.state.route.rpm !== "auto" ? " • Waiting for " + (hw.state.route.rpm === "power" ? "meter" : hw.state.route.rpm) : ""}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-[clamp(1.5rem,3.1vw,3rem)] font-bold leading-none tracking-tight text-white">
                      {currentCadence ?? "—"}
                    </span>
                    <span className="text-xs font-bold text-cyan-400">RPM</span>
                  </div>
                </div>
                {currentBlock.cadenceTarget && (
                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-[10px] font-bold text-cyan-300">
                    Target {currentBlock.cadenceTarget}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-300 mt-2 truncate">
                {speed(hw.state.kph, profile.imperial)}{" "}
                {profile.imperial ? "mph" : "km/h"} •{" "}
                {hw.state.devices[hw.state.sources.kph] || "No speed source"}
              </div>
            </div>
          </div>

          {/* MASSIVE FULL-WIDTH INTERVAL GRAPH (~58% HEIGHT) */}
          <div className="flex-1 min-h-0 px-4 py-1 flex flex-col">
            <div className="flex-1 min-h-0 bg-black/45 rounded-2xl px-3 py-2.5 border border-white/10 flex flex-col">
              <IntervalProfileChart
                intervals={intervals}
                ftp={ftp}
                intensityScale={intensityPct}
                mode="live"
                elapsedSec={elapsedSec}
                currentIdx={currentIdx}
                tracePoints={tracePoints}
                nextBlock={nextBlock}
                blockRemaining={blockRemaining}
              />
            </div>
          </div>

          {/* COMPACT SWEAT-PROOF BOTTOM CONTROL DOCK */}
          <div className="h-[68px] shrink-0 px-4 pb-2.5 pt-1 flex items-center gap-2">
            <button
              onClick={(e) => {
                e.stopPropagation();
                dispatchAction("down");
              }}
              className="h-full px-4 glass-2 rounded-xl hover:bg-white/15 font-extrabold text-xs shrink-0"
            >
              -5%
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setIntensityPct(100);
              }}
              className="h-full px-4 glass-1 rounded-xl hover:bg-white/15 font-bold text-xs tabular shrink-0"
            >
              {intensityPct}%
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                dispatchAction("up");
              }}
              className="h-full px-4 glass-2 rounded-xl hover:bg-white/15 font-extrabold text-xs shrink-0"
            >
              +5%
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                ride.toggle();
              }}
              disabled={ride.releasing}
              className="h-full flex-1 rounded-xl bg-gradient-to-r from-emerald-400 to-green-400 text-[#090B10] font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(52,211,153,0.3)] hover:brightness-110 transition disabled:opacity-60"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
              {isPlaying ? "PAUSE" : "PLAY"}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleSkipInterval();
              }}
              className="h-full px-4 glass-1 hover:bg-white/15 rounded-xl font-bold text-xs shrink-0"
            >
              SKIP &gt;
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleExtendInterval();
              }}
              className="h-full px-4 glass-1 hover:bg-white/15 rounded-xl font-bold text-xs shrink-0"
            >
              EXTEND +1M
            </button>
          </div>
        </div>
      </div>
      {overlays}
    </div>
  );
}

// ============================================================================
