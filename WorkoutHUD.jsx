import { beep } from "./RideOptions";
import React, {
  useState,
  useMemo,
  useCallback,
  useRef,
  useEffect,
} from "react";
import { useRemembered } from "./Desk.jsx";
import DeskRide from "./DeskRide.jsx";
import { endRamp } from "./planner.mjs";
import { stepAt, targetPower } from "./training.mjs";
import { readiness } from "./Devices";
import { QuickSettings, useRide } from "./Ride";
import { useBack } from "./back.mjs";
import MobileRide from "./MobileRide";
import { android, haptic } from "./platform.mjs";
import { formatTime, ZONES } from "./IntervalProfileChart";
import { COLORS } from "./space/colors.js";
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
  const [wide, setWide] = useRemembered("rideWide", false); // Desktop: keep 16:9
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
  const { isPlaying, fault, displayed: currentWatts } = ride;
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

  // In a ramp test, the next step is the one that a rider can't do any more.
  const rampOver = useMemo(() => endRamp(workout, intervals, elapsedSec), [workout, intervals, elapsedSec]);
  const handleSkipInterval = useCallback(() => {
    if (rampOver) {
      setIntervals(rampOver);
      showToast("Test done • Ride easy or hold End");
      return;
    }
    if (currentIdx === intervals.length - 1) {
      showToast("Final interval • hold End to finish");
      return;
    }
    let acc = 0;
    for (let i = 0; i <= currentIdx; i++) acc += intervals[i].durationSec;
    setElapsedSec(Math.min(totalSec - 1, acc));
    showToast("Skipped to next interval", "info");
  }, [rampOver, currentIdx, intervals, totalSec, showToast]);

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
      ? COLORS.lock.none
      : diffPct <= 0.03
        ? COLORS.lock.on
        : diffPct <= 0.08
          ? COLORS.lock.near
          : COLORS.lock.off;
  const lockPos =
    currentWatts == null
      ? 50
      : Math.max(
          8,
          Math.min(92, 50 + (diffW / Math.max(30, targetWatts * 0.2)) * 40),
        );
  const lockText =
    (diffW >= 0 ? "+" : "−") + Math.abs(diffW) + " W, " + (diffPct <= 0.03 ? "on target" : diffW > 0 ? "over" : "under");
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
        ? issue
        : "Confirm FTP " +
          ftp +
          " W • Peak target " +
          Math.round((workout.peak * ftp * intensityPct) / 10000) +
          " W • Press Start");
  const overlays = (
    <>
      {ride.quick && (
        <QuickSettings
          ride={ride}
          hw={hw}
          profile={profile}
          setProfile={setProfile}
          wide={wide}
          setWide={setWide}
        />
      )}
      {hw.message && (
        <div role="status" className="fixed top-14 left-1/2 -translate-x-1/2 bg-[#111827] text-amber-200 rounded-full px-5 py-3 text-sm font-bold border border-amber-300/40 z-50">
          {hw.message}
        </div>
      )}
    </>
  );
  const Screen = android ? MobileRide : DeskRide;
  return (
    <>
      <Screen
        {...{ workout, intervals, currentIdx, currentBlock, nextBlock, blockRemaining }}
        {...{ elapsedSec, totalSec, targetWatts, intensityPct, ftp, ride, hw, profile }}
        remaining={showRemainingTotal}
        onToggleTotal={() => setShowRemainingTotal((v) => !v)}
        watts={currentWatts}
        zone={activeZone}
        lock={{ pos: lockPos, color: lockColor, diff: diffW, text: lockText }}
        hold={{ progress: holdProgress, start: startHoldEnd, cancel: cancelHoldEnd }}
        message={prompt}
        inRamp={!!rampOver}
        act={dispatchAction}
        wide={wide}
      />
      {overlays}
    </>
  );
}
