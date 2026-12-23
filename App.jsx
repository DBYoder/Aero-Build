import { ergReport, sensorCsv } from "./meters.mjs";
import { RideOptions } from "./RideOptions";
import { mergeSchedule } from "./planner.mjs";
import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from "react";
import { version } from "./package.json";
import { controlLabel } from "./shared/controls";
import { usePadNavigation } from "./usePadNavigation";
import {
  Bluetooth,
  Calendar as CalendarIcon,
  CheckCircle2,
  Flame,
  Heart,
  Key,
  Library,
  Monitor,
  Play,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Tv,
  User,
  X,
  Zap,
} from "lucide-react";

import Month from "./Month";
import Planner from "./Planner.jsx";
import MobileCalendar from "./MobileCalendar.jsx";
import { InterruptedRide, RideCompleteSheet, ScheduleSheet, shortDay } from "./MobileDialogs.jsx";
import MobileLibrary from "./MobileLibrary.jsx";
import MobilePlanner from "./MobilePlanner.jsx";
import MobileProfile from "./MobileProfile.jsx";
import MobileDevices from "./MobileDevices.jsx";
import MobileSettings, { CoachSheet, IntervalsSheet } from "./MobileSettings.jsx";
import MobileToday from "./MobileToday.jsx";
import {
  riderLevels,
  calculateRampTestResult,
  computeLocalLoadState,
  createRampTestWorkout,
  evaluatePostRideAdaptation,
  evaluateReadiness,
  isTired,
} from "./planner.mjs";
import {
  parseQuery,
  describeQuery,
  searchLibrary,
  alternativesFor,
  stimulusLabel,
  coachQuery,
  selectedChips,
  overrideQuery,
} from "./search.mjs";
import { AppBar, NavBar } from "./AndroidShell";
import { FileSheet } from "./Files.jsx";
import { PhonePanel } from "./PhoneSync.jsx";
import { pressBack, useBack } from "./back.mjs";
import { account } from "./account.mjs";
import { AccountPanel, AccountSheet } from "./Account.jsx";
import { newRider, noteWorkouts, reload, useSaved } from "./saved.mjs";
import { android } from "./platform.mjs";
import WorkoutFilters from "./WorkoutFilters";
import { withinRanges } from "./filters.mjs";
import WorkoutHUD from "./WorkoutHUD";
import {
  IntervalProfileChart,
  formatTime,
  ZONES,
} from "./IntervalProfileChart";
import { BUILTIN } from "./builtin.mjs";
import { trainerTests } from "./workouts/trainer-tests.mjs";
import { api, video, recordings, download } from "./services.mjs";
import Devices, {
  useHardware,
  modes,
  readiness,
  InputPanel,
  Diagnostics,
} from "./Devices";
import { ProviderPanel, useProviders } from "./Providers";
import StartSurvey, { feltText } from "./StartSurvey.jsx";
import Welcome from "./Welcome.jsx";
import {
  dayKey,
  recommend,
  rideKcal,
  rideSummary,
  tcx,
  workoutKcal,
  workout as buildWorkout,
  findWorkout,
} from "./training.mjs";
// ============================================================================
// 1. ERROR BOUNDARY
// ============================================================================
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }
  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || "Unexpected runtime error",
    };
  }
  componentDidCatch(error, info) {
    console.error("AERO Runtime Error:", error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#090B10] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white/5 border border-rose-500/40 rounded-2xl p-6 text-center space-y-4">
            <div className="text-rose-400 font-extrabold text-lg">
              AERO // System Recovery
            </div>
            <p className="text-sm text-slate-300">{this.state.errorMessage}</p>
            <button
              onClick={() =>
                this.setState({ hasError: false, errorMessage: "" })
              }
              className="px-4 py-2 rounded-xl bg-emerald-400 text-[#090B10] font-bold text-sm"
            >
              Reload Interface
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ============================================================================
// Application shell
// ============================================================================
function AeroTrainerApp({ notice, onRestore }) {
  const [activeTab, setActiveTab] = useState("today"); // 'today' | 'library' | 'calendar' | 'devices' | 'profile'
  // On Android each tab keeps its scroll position, and tapping the open tab
  // returns to the top.
  const scrolls = useRef({});
  const profileFrom = useRef("today");
  function openTab(id) {
    if (id === activeTab) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    scrolls.current[activeTab] = window.scrollY;
    if (id === "profile" && activeTab !== "settings") profileFrom.current = activeTab;
    setActiveTab(id);
  }
  const goUp = () =>
    openTab(
      activeTab === "settings"
        ? "profile"
        : activeTab === "profile"
          ? profileFrom.current
          : "today",
    );
  useBack(android && activeTab !== "today", goUp, true);
  useEffect(() => {
    window.scrollTo(0, (android && scrolls.current[activeTab]) || 0);
  }, [activeTab]);
  useEffect(() => {
    if (android) window.aero.ready();
  }, []);
  const [toast, setToast] = useState(null);
  const [update, setUpdate] = useState(null);
  async function checkUpdates() {
    setUpdate({busy:true});
    try {
      setUpdate(await window.aero.checkUpdates());
    } catch {
      setUpdate({error:"Could not check releases. Try again later."});
    }
  }

  // Installed copies look for an update by themselves. A failed check isn't worth a message.
  useEffect(() => {
    if (android || !window.aero) return;
    const timer = setTimeout(
      () =>
        window.aero
          .checkUpdates(true)
          .then((found) => found?.latest && setUpdate((old) => old || found))
          .catch(() => {}),
      3000,
    );
    return () => clearTimeout(timer);
  }, []);

  async function applyUpdate() {
    const { latest, ready } = update;
    setUpdate({ ...update, busy: true, error: "" });
    try {
      const result = ready
        ? await window.aero.installUpdate(latest)
        : await window.aero.downloadUpdate(latest);
      setUpdate({ ...update, error: "", ...result, busy: !!result.restarting });
      if (result.error && activeTab !== "settings") showToast(result.error);
    } catch {
      setUpdate({ ...update, busy: false, error: "Update interrupted. Please try again." });
    }
  }

  // Athlete Profile & Preferences
  const [profile, setProfile] = useSaved("profile");

  const ftpInput = useRef(null);
  function stepFtp(change) {
    const ftp = Math.min(600, Math.max(50, profile.ftp + change));
    if (ftpInput.current) ftpInput.current.value = ftp;
    setProfile({ ...profile, ftp, saved: true });
  }
  const [syncMessage, setSyncMessage] = useState("");
  const [activities, setActivities] = useState([]);
  const imperial = !!profile.imperial;
  const lbs = 2.20462262185;
  const displayWeight = +(profile.weightKg * (imperial ? lbs : 1)).toFixed(1);

  const [showApiPanel, setShowApiPanel] = useState(false);
  const [sheet, setSheet] = useState(""); // Android: "account", "intervals" or "coach"
  function openAccount() {
    if (android) return setSheet("intervals");
    setActiveTab("today");
    setShowApiPanel(true);
  }

  const [libSearch, setLibSearch] = useState("");
  const [libZones, setLibZones] = useState([]);
  const [libFavOnly, setLibFavOnly] = useState(false);
  const [favorites, setFavorites] = useSaved("favorites");
  const [ranges, setRanges] = useState({});
  const [alternativeView, setAlternativeView] = useState(null);
  function findAlternatives(anchor, kind = "Similar") {
    setAlternativeView({ anchor, kind });
    setActiveTab("library");
    window.scrollTo(0, 0);
  }
  const [libSort, setLibSort] = useState("recommended");
  useBack(!!alternativeView && activeTab === "library", () => setAlternativeView(null));
  const [scheduleModalWorkout, setScheduleModalWorkout] = useState(null);
  const [addTo, setAddTo] = useState("");
  useEffect(() => {
    if (activeTab !== "library") setAddTo("");
  }, [activeTab]);
  useBack(!!scheduleModalWorkout, () => setScheduleModalWorkout(null));

  // Active Live Workout Session & Post-Ride RPE Modal
  const [activeWorkoutSession, setActiveWorkoutSession] = useState(null);
  const [rpeSummary, setRpeSummary] = useState(null);
  useBack(!!rpeSummary, () => showToast("Save or discard the ride first"));
  const [selectedRpe, setSelectedRpe] = useState(6);
  const [failureCause, setFailureCause] = useState("");
  const [applyRampFtp, setApplyRampFtp] = useState(false);
  const [importedFtp, setImportedFtp] = useState(null);
  usePadNavigation(!activeWorkoutSession, {
    onBack:
      !android && scheduleModalWorkout ? () => setScheduleModalWorkout(null) : pressBack,
  });

  const showToast = useCallback((msg, type = "info") => {
    setToast({ msg, type, id: Date.now() });
    setTimeout(() => setToast((t) => (t && t.msg === msg ? null : t)), 3200);
  }, []);

  useEffect(() => {
    if (notice) showToast(notice);
  }, []);

  const provider = useProviders(showToast);
  // Riders choose these in the setup on first start, and later in Settings.
  const intervalsOn = profile.useIntervals !== false;
  const aiOn = profile.useAi !== false;
  const intervalsApiKey = (intervalsOn && provider.data.intervals?.trim()) || "";
  const switchConnection = (name) => (on) => setProfile((prev) => ({ ...prev, [name]: on }));
  const [catalog, setCatalog] = useState({ rows: [] });
  const [importing, setImporting] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [adding, setAdding] = useState(false);
  const retries = useRef(0);
  const [onlyMatches, setOnlyMatches] = useState(false);
  const [custom, setCustom] = useState([]);
  const imported = useRef(null); // Until they are loaded, nothing is known to have changed.
  /** `changed` is for what the rider did, here or on a computer in the home network. */
  function showImported(rows, changed) {
    if (changed && imported.current) noteWorkouts(imported.current, rows);
    imported.current = rows;
    setCustom(rows);
  }
  const [customMessage, setCustomMessage] = useState("");

  const [scheduleDate, setScheduleDate] = useState(dayKey());
  const [monthly, setMonthly] = useState(false);
  const picker = useRef(null);
  const [source, setSource] = useState("");
  const [page, setPage] = useState(0);
  const WORKOUT_LIBRARY = useMemo(
    () => [...BUILTIN, ...trainerTests, ...catalog.rows, ...custom].map(buildWorkout),
    [catalog, custom],
  );
  const CALENDAR_LIBRARY = useMemo(
    () => [...WORKOUT_LIBRARY, createRampTestWorkout(profile.ftp)],
    [WORKOUT_LIBRARY, profile.ftp],
  );
  async function importFiles(selected = [], remove = "") {
    setImporting(true);
    try {
      if (selected.length > 50 || selected.some((f) => f.size > 500000))
        throw Error("Select up to 50 files, each 500 kB or smaller");
      const files = await Promise.all(
        selected.map(async (f) => ({ name: f.name, text: await f.text() })),
      );
      const data = await api("import-files", {
        files,
        remove,
        ftp: profile.ftp,
      });
      showImported(data.rows, true);
      if (selected.length) {
        clearFilters();
        setSource("Local");
        setCustomMessage(
          data.added +
            " new • " +
            data.rows.length +
            " saved" +
            (data.skipped.length
              ? " • Could not import " + data.skipped.join(", ")
              : ""),
        );
      }
      if (remove) {
        setFavorites((old) => old.filter((id) => id !== remove));
        setPlans((old) =>
          Object.fromEntries(
            Object.entries(old).filter(([, id]) => id !== remove),
          ),
        );
        setCustomMessage("Workout removed");
      }
    } catch (e) {
      setCustomMessage(e.message);
    } finally {
      setImporting(false);
    }
  }
  /** Downloads the free Domestique library, and keeps the saved one if that fails. */
  async function addLibrary() {
    setAdding(true);
    setCatalogError("");
    try {
      setCatalog(await api("import", { source: "Domestique" }));
    } catch (e) {
      setCatalogError(
        android
          ? e.message.replace(/^Import • /, "")
          : e.message + " • Check the local Aero server and network.",
      );
    } finally {
      setAdding(false);
    }
  }
  useEffect(() => {
    api("library", { source: "Domestique" })
      .then((saved) => {
        setCatalog(saved);
        // A new install gets the library by itself.
        if (!saved.rows.length) return addLibrary();
      })
      .catch((e) => setCatalogError(e.message));
    api("import-files")
      .then((result) => showImported(result.rows))
      .catch((e) => setCustomMessage(e.message));
  }, []);
  const libraryMissing =
    !!catalogError && !adding && !catalog.rows.length && !activeWorkoutSession;
  useEffect(() => {
    if (!libraryMissing) return;
    const again = () => document.visibilityState === "visible" && addLibrary();
    // After half a minute, then less often. Coming back to Aero also tries again.
    const timer =
      retries.current < 4 && setTimeout(again, 30000 * 3 ** retries.current++);
    document.addEventListener("visibilitychange", again);
    window.addEventListener("online", again);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("online", again);
    };
  }, [libraryMissing]);
  const [plans, setPlans] = useSaved("plans");
  const [planMeta, setPlanMeta] = useSaved("planMeta");
  const [ftpRescueBanner, setFtpRescueBanner] = useSaved("ftpRescueBanner");
  const [logs, setLogs] = useState([]);
  const [pending, setPending] = useState(null);
  const [archiveReady, setArchiveReady] = useState(false);
  useEffect(() => {
    Promise.all([recordings("logs"), recordings("get", "pending")])
      .then(([list, recovery]) => {
        setLogs(list);
        setPending(recovery);
        setArchiveReady(true);
      })
      .catch((e) =>
        showToast("Could not open local recordings • " + e.message),
      );
  }, [showToast]);
  /** After a sync with the account, or `nearby` with the phone or the computer. */
  const loadSynced = useCallback((nearby) => {
    recordings("logs")
      .then((list) =>
        // A ride that ended meanwhile may not be in the list yet.
        setLogs((old) => [...old.filter((l) => !list.some((n) => n.id === l.id)), ...list]),
      )
      .catch(() => {});
    api("import-files")
      .then((result) => showImported(result.rows, nearby))
      .catch(() => {});
  }, []);
  useEffect(() => {
    const stop = account.onData(() => loadSynced(false));
    void account.start();
    return stop;
  }, []);
  useEffect(() => {
    let { again } = account.info();
    return account.watch(() => {
      if (account.info().again && !again) showToast("Signed out of your account. Sign in again in Settings.");
      ({ again } = account.info());
    });
  }, []);
  const [today, setToday] = useState(dayKey());
  useEffect(() => {
    const id = setInterval(() => setToday(dayKey()), 30000);
    return () => clearInterval(id);
  }, []);
  const recentLogs = useMemo(
    () => logs.filter((l) => l.dateLabel >= dayKey(-6) && l.dateLabel <= today),
    [logs, today],
  );
  const calendarDays = Array.from({ length: 7 }, (_, i) => {
    const key = dayKey(i),
      date = new Date(key + "T12:00:00");
    const done = recentLogs.find((l) => l.dateLabel === key);
    return {
      key,
      day: date.toLocaleDateString("en-US", { weekday: "short" }),
      date: date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      }),
      workoutId: plans[key] || done?.workoutId,
      status: done ? "completed" : i === 0 ? "today" : "planned",
    };
  });
  const hw = useHardware(
    showToast,
    activeTab === "devices" || !!activeWorkoutSession,
  );
  const hardware = hw.state;
  useEffect(() => {
    if (hardware.synced) loadSynced(true);
  }, [hardware.synced, loadSynced]);
  // Nothing changes during a ride, and until it is saved.
  useEffect(() => account.pause(!!activeWorkoutSession || !!rpeSummary), [activeWorkoutSession, rpeSummary]);
  const [asking, setAsking] = useState(null); // The session that waits for the rider's answer.
  function launch(session) {
    if (!archiveReady) {
      showToast("Local recordings are still loading");
      return;
    }
    if (pending && !session.resume) {
      showToast("Resume, save or discard your interrupted ride first");
      window.scrollTo(0, 0);
      return;
    }
    // A trainer test is about the trainer.
    if (!session.resume && !session.workout.isTrainerTest && session.feeling == null) {
      setAsking(session);
      return;
    }
    setAsking(null);
    if (session.layout === "dual") video(showToast);
    // A late profile refresh must never change power targets during a ride.
    if (syncRequest.current) {
      syncRequest.current.abort();
      syncRequest.current = null;
      setSyncing(false);
      setSyncMessage("Refresh cancelled when the workout opened");
    }
    setToast(null);
    setActiveWorkoutSession(session);
  }
  const connectedSensorCount = Object.keys(hardware.devices).length;
  const rampReady = !!hardware.devices.trainer || hardware.route.mode === "free";
  function startRampTest() {
    if (rampReady)
      return launch({ workout: createRampTestWorkout(profile.ftp), scale: 100, layout: "single" });
    setActiveTab("devices");
    showToast("Connect your trainer, then start the test on Today");
  }
  const [wellness, setWellness] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [pref, setPref] = useState(() => coachQuery(""));
  const tiredToday = recentLogs.some((l) => l.dateLabel === today && isTired(l.feeling));
  const { time: timeChip, focus: vibeChip } = selectedChips(pref);
  const [swap, setSwap] = useState(false);
  const loadState = useMemo(
    () => computeLocalLoadState(logs, activities, today, intervalsOn ? wellness : null),
    [logs, activities, today, wellness, intervalsOn],
  );
  const trafficLight = useMemo(
    () => evaluateReadiness(loadState, recentLogs, tiredToday),
    [loadState, recentLogs, tiredToday],
  );
  const todayPlannedWorkout = useMemo(
    () => (plans[today] ? findWorkout(CALENDAR_LIBRARY, plans[today]) : null),
    [plans, today, CALENDAR_LIBRARY],
  );
  const swapHint = trafficLight.state !== "GREEN" && !!todayPlannedWorkout?.isKeyStress;
  function applyGeneratedPlan(preview, replaceFuture = false) {
    const { next, dayMeta, added } = mergeSchedule(plans, preview, replaceFuture, planMeta);
    if (!added) {
      showToast("These days already have workouts");
      return false;
    }
    setPlans(next);
    setPlanMeta({
      config: preview.config,
      phases: preview.phases,
      dayMeta,
      createdAt: preview.createdAt,
    });
    setActiveTab("calendar");
    setMonthly(true);
    showToast(added + " workouts added");
    return true;
  }
  const syncRequest = useRef(null);
  useEffect(() => {
    setSyncing(false);
    setSyncMessage("");
    setImportedFtp(null);
    setActivities([]);
    setWellness(null);
    return () => {
      syncRequest.current?.abort();
      syncRequest.current = null;
    };
  }, [intervalsApiKey]);
  // A saved key is restored once by the vault. Never send a partially typed key.
  useEffect(() => {
    if (provider.restored && intervalsApiKey && !activeWorkoutSession)
      void sync(false);
  }, [provider.restored]);
  // Turned on again in Settings, with the key that was kept.
  useEffect(() => {
    if (intervalsOn && intervalsApiKey && provider.saved) void sync(false);
  }, [intervalsOn]);
  const refused = useRef(""); // Why the last profile refresh failed.
  async function sync(includeProfile) {
    if (syncRequest.current) return;
    const req = new AbortController();
    syncRequest.current = req;
    setSyncing(true);
    setSyncMessage("");
    const [daily, past, athlete] = await Promise.allSettled([
      api("wellness", { key: intervalsApiKey, day: today }, req.signal),
      api(
        "activities",
        {
          key: intervalsApiKey,
          from: dayKey(-89),
          day: today,
        },
        req.signal,
      ),
      includeProfile && api("athlete", { key: intervalsApiKey }, req.signal),
    ]);
    if (req !== syncRequest.current) return;
    syncRequest.current = null;
    if (daily.status === "fulfilled") {
      setWellness({ ...daily.value, day: today });
      setSwap(false);
    }
    if (past.status === "fulfilled") setActivities(past.value);
    let profileMessage = "";
    if (includeProfile && athlete.status === "fulfilled") {
      const { ftp, ...fields } = athlete.value;
      setImportedFtp(ftp ?? null);
      const { weight, restingHR } = daily.value || {};
      if (typeof weight === "number" && weight >= 20 && weight <= 300)
        fields.weightKg ??= weight;
      if (Number.isInteger(restingHR) && restingHR >= 25 && restingHR <= 160)
        fields.restingHr ??= restingHR;
      if (Object.keys(fields).length) {
        setProfile((prev) => ({
          ...prev,
          ...fields,
          ftp: prev.ftp,
        }));
        profileMessage = "Profile updated • FTP unchanged";
      } else profileMessage = "No usable profile fields found";
      if (ftp) profileMessage = `FTP unchanged • ${ftp} W available in Athlete Profile`;
    } else if (includeProfile) profileMessage = athlete.reason.message;
    setSyncMessage(
      [
        profileMessage,
        daily.status === "fulfilled"
          ? "Wellness refreshed"
          : daily.reason.message,
        past.status === "fulfilled"
          ? past.value.length + " activity summaries loaded"
          : past.reason.message,
      ]
        .filter(Boolean)
        .join(" • "),
    );
    setSyncing(false);
    refused.current = athlete.reason?.message.replace(/^Athlete • /, "") || "";
    return includeProfile && athlete.status === "fulfilled" ? athlete.value : null;
  }
  const [override, setOverride] = useState(null);
  const findWorkouts = (query, ignoreReadiness) =>
    recommend(WORKOUT_LIBRARY, query, loadState, [
      ...recentLogs,
      ...activities.map((a) => ({
        start: Date.parse(a.start),
        rpe: a.rpe,
        ifVal: a.intensity == null ? 0 : a.intensity / 100,
      })),
    ], {
      ignoreReadiness,
      levels: riderLevels(profile),
    });
  const coachRec = useMemo(
    () => findWorkouts(pref, override?.pref === pref && override.loadState === loadState),
    [WORKOUT_LIBRARY, pref, loadState, recentLogs, activities, override, profile],
  );
  const primaryWorkout = WORKOUT_LIBRARY.find(
    (w) => w.id === ((swap && coachRec.backupId) || coachRec.primaryId),
  );
  const backupWorkout =
    coachRec.backupId &&
    WORKOUT_LIBRARY.find(
      (w) => w.id === (swap ? coachRec.primaryId : coachRec.backupId),
    );
  function scheduleOn(key, workout) {
    setPlans((old) => ({ ...old, [key]: workout.id }));
    showToast("Added to " + shortDay(key));
  }
  function swapPlanned() {
    const red = trafficLight.state === "RED";
    setPlans((old) => ({ ...old, [today]: red ? "w-z1-rec-30" : "w-z2-flush-45" }));
    showToast(`Swapped today to ${red ? "Active Recovery Spin" : "Aerobic Flush 45"}`);
  }
  function applyRescue() {
    setProfile((prev) => ({
      ...prev,
      ftp: ftpRescueBanner.suggestedFtp,
      ftpToMapRatio: ftpRescueBanner.suggestedMapRatio,
      saved: true,
    }));
    setFtpRescueBanner(null);
    showToast(`FTP calibrated to ${ftpRescueBanner.suggestedFtp}W`);
  }
  function adjustCoach(which, value) {
    setPref((previous) => overrideQuery(previous, which, value));
    setSwap(false);
  }
  const libQuery = useMemo(
    () => (libSearch.trim() ? parseQuery(libSearch) : null),
    [libSearch],
  );
  const searchResults = useMemo(
    () =>
      libQuery || libZones.length || ranges.minutes || ranges.level
        ? searchLibrary(WORKOUT_LIBRARY, libQuery || parseQuery(""), {
            duration: ranges.minutes, zones: libZones, level: ranges.level?.target,
          })
        : WORKOUT_LIBRARY,
    [libQuery, libZones, ranges.minutes, ranges.level, WORKOUT_LIBRARY],
  );
  const filteredLibrary = useMemo(() => {
    if (alternativeView)
      return alternativesFor(WORKOUT_LIBRARY, alternativeView.anchor, alternativeView.kind);
    const ranks = new Map(coachRec.matches.map((id, i) => [id, i]));
    const { minutes, ...metrics } = ranges;
    let list = searchResults.filter((w) => {
      if (onlyMatches && !ranks.has(w.id)) return false;
      if (source && w.source !== source) return false;
      if (libFavOnly && !favorites.includes(w.id)) return false;
      return withinRanges(w, metrics);
    });
    if (libSort === "shortest")
      list = [...list].sort((a, b) => a.durationMin - b.durationMin);
    if (libSort === "tss") list = [...list].sort((a, b) => b.tss - a.tss);
    if (libSort === "if") list = [...list].sort((a, b) => b.ifVal - a.ifVal);
    if (libSort === "recommended" && onlyMatches && !libQuery && !libZones.length && !minutes)
      list.sort(
        (a, b) =>
          Number(b.id === primaryWorkout?.id) -
            Number(a.id === primaryWorkout?.id) ||
          (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity),
      );
    return list;
  }, [
    searchResults,
    alternativeView,
    WORKOUT_LIBRARY,
    libQuery,
    libZones,
    libFavOnly,
    favorites,
    ranges,
    libSort,
    source,
    primaryWorkout,
    coachRec,
    onlyMatches,
  ]);
  useEffect(() => setPage(0), [filteredLibrary]);
  function clearFilters(matches = false) {
    setAlternativeView(null);
    setRanges({});
    setLibSearch("");
    setLibZones([]);
    setLibFavOnly(false);
    setSource("");
    setOnlyMatches(matches);
    setLibSort("recommended");
  }
  const real = recentLogs;
  const trainingStatus = {
    total7dMin: real.reduce((n, l) => n + l.seconds / 60, 0),
    total7dTss: real.reduce((n, l) => n + l.tss, 0),
    status:
      loadState.tsb <= -15
        ? "High recent load"
        : loadState.sleepHrs < 6
          ? "Short sleep"
          : real.length
            ? "Training logged"
            : "Building history",
    color: "#34d399",
    desc:
      "Load totals include recorded trainer rides in Aero." +
      (intervalsOn ? " Intervals.icu wellness informs suggestions when refreshed." : ""),
  };
  const [history, setHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const pendingUnfinished =
    pending?.elapsedSec <
    (pending?.intervals ?? pending?.workout.intervals)?.reduce((n, b) => n + b.durationSec, 0);
  const resumePending = () =>
    launch({ workout: pending.workout, scale: pending.intensityPct, resume: pending });
  /** Without a summary, the rider left before the start. */
  function finishRide(summary) {
    // A rider whose FTP is an estimate did the test to replace it.
    setApplyRampFtp(!!summary?.workout.isRampTest && !profile.saved);
    setRpeSummary(summary);
  }
  const savePending = () =>
    finishRide(rideSummary({ ...pending, ftp: pending.ftp ?? profile.ftp }));
  async function discardPending() {
    if (!confirm(android ? "Discard this ride?" : "Discard this interrupted ride?")) return;
    await recordings("delete", "pending");
    setPending(null);
  }
  function discardRide() {
    if (!confirm(android ? "Discard this ride?" : "Discard this recording?")) return;
    recordings("delete", "pending")
      .then(() => {
        setPending(null);
        setApplyRampFtp(false);
        setFailureCause("");
        setRpeSummary(null);
      })
      .catch((e) => showToast(e.message));
  }
  async function handleSaveRpe() {
    if (!rpeSummary || saving) return;
    setSaving(true);
    try {
      const {
        samples,
        workout,
        elapsedSec,
        start,
        tss,
        avgWatts,
        ifVal,
        minIntensityPct,
        ergBailoutCount,
        decouplingPct,
        feeling,
      } = rpeSummary;
      const rampResult = workout.isRampTest
        ? calculateRampTestResult(samples, profile.ftpToMapRatio)
        : null;
      const id = crypto.randomUUID();
      const log = {
        id,
        workoutId: workout.id,
        name: workout.name,
        dateLabel: dayKey(0, start),
        start,
        tss,
        avgWatts,
        ifVal,
        rpe: selectedRpe,
        seconds: elapsedSec,
        ftp: rpeSummary.ftp,
        minIntensityPct: minIntensityPct ?? 100,
        ergBailoutCount: ergBailoutCount ?? 0,
        decouplingPct: decouplingPct ?? null,
        failureCauseCode: failureCause || null,
        feeling: feeling || null,
      };
      const adaptation = workout.isTrainerTest || workout.isRampTest || avgWatts == null
        ? null
        : evaluatePostRideAdaptation(log, workout, profile, logs);
      if (adaptation) {
        log.uncorroboratedHard = adaptation.uncorroboratedHard;
      }
      if (rampResult) {
        log.rampMapWatts = rampResult.mapWatts;
        log.rampCalculatedFtp = rampResult.calculatedFtp;
      }
      await recordings("finish", id, { samples, workout, log });
      const savedRide = await recordings("get", id).catch(() => null);
      const savedLog = savedRide?.log || log;
      let syncNote = "";
      if (intervalsApiKey && profile.autoUploadIntervals !== false) {
        try {
          const xml = tcx({ ...savedLog, samples });
          const up = await api("upload", {
            key: intervalsApiKey,
            name: savedLog.name,
            rpe: savedLog.rpe,
            tcx: xml,
          });
          savedLog.uploaded = true;
          savedLog.queued = false;
          await recordings("put", id, { samples, workout, log: savedLog });
          syncNote = up.duplicate
            ? " • Already on Intervals.icu"
            : " • Synced to Intervals.icu";
        } catch {
          savedLog.queued = true;
          await recordings("put", id, { samples, workout, log: savedLog }).catch(
            () => {},
          );
          syncNote = " • Intervals.icu sync queued (retry from Calendar/Profile)";
        }
      }
      setLogs((prev) => [savedLog, ...prev]);
      if (rampResult?.sufficientData && applyRampFtp) {
        setProfile((prev) => ({
          ...prev,
          ftp: rampResult.calculatedFtp,
          saved: true,
        }));
        setFtpRescueBanner(null);
      } else if (adaptation) {
        setProfile((prev) => ({
          ...prev,
          progressionLevels: adaptation.updatedLevels,
          levelsFtp: prev.ftp,
        }));
        if (adaptation.ftpRescueSuggested) {
          setFtpRescueBanner({
            originalFtp: profile.ftp,
            suggestedFtp: adaptation.suggestedFtp,
            suggestedMapRatio: adaptation.suggestedMapRatio,
            summary: adaptation.summary,
          });
        }
      }
      setPending(null);
      setRpeSummary(null);
      setActiveTab("profile");
      setHistory(false);
      setSelectedRpe(6);
      setFailureCause("");
      setApplyRampFtp(false);
      const fitNote = android ? "" : savedLog.fitFilename ? ` • FIT: ${savedLog.fitFilename}` : " • FIT archive unavailable. Use Export FIT to save a copy.";
      showToast(
        (rampResult?.sufficientData && applyRampFtp
          ? `Ramp Test saved • FTP updated to ${rampResult.calculatedFtp}W (MAP ${rampResult.mapWatts}W)`
          : adaptation?.summary || "Saved locally") +
          syncNote +
          fitNote,
      );
    } catch (e) {
      showToast("Save failed • " + e.message);
    } finally {
      setSaving(false);
    }
  }
  const [sending, setSending] = useState("");
  async function exportRide(log, upload, format = "tcx") {
    if (upload && !intervalsApiKey) {
      openAccount();
      showToast("Enter an Intervals.icu key before uploading");
      return;
    }
    setSending(log.id);
    let ride;
    const change = async (patch) => {
      const updated = { ...log, ...patch };
      await recordings("put", log.id, { ...ride, log: updated });
      setLogs((old) => old.map((l) => (l.id === log.id ? updated : l)));
    };
    try {
      if (format === "fit") {
        const data = await api("fit", { id: log.id });
        await download(
          Uint8Array.from(atob(data.fit), (c) => c.charCodeAt(0)),
          data.filename || "aero-" + log.start + ".fit",
        );
        if (data.fitDir) showToast("FIT ready • Folder: " + data.fitDir);
        return;
      }
      ride = await recordings("get", log.id);
      if (format === "erg") {
        const csv = ergReport(ride.samples);
        if (csv.trimEnd().includes("\n")) await download(csv, "Aero-ERG-" + log.start + ".csv");
        else showToast("This ride has no recorded ERG or PowerMatch intervals.");
        return;
      }
      if (format === "sensors") {
        await download(sensorCsv(ride.samples), "Aero-sensors-" + log.start + ".csv");
        return;
      }
      const xml = tcx({ ...log, samples: ride.samples });
      if (upload) {
        const data = await api("upload", {
          key: intervalsApiKey,
          name: log.name,
          rpe: log.rpe,
          tcx: xml,
        });
        await change({ uploaded: true, queued: false });
        showToast(
          data.duplicate
            ? "Already on Intervals.icu"
            : "Uploaded to Intervals.icu",
        );
      } else await download(xml, "aero-" + log.start + ".tcx");
    } catch (e) {
      if (upload && ride) await change({ queued: true }).catch(() => {});
      showToast(e.message);
    } finally {
      setSending("");
    }
  }
  async function uploadUnsyncedRides() {
    if (!intervalsApiKey) {
      if (android) openAccount();
      else setActiveTab("settings");
      showToast("Enter your Intervals.icu API key in Settings to upload rides");
      return;
    }
    const pendingList = logs.filter((l) => !l.uploaded);
    if (!pendingList.length) {
      showToast("All recorded rides are already synced to Intervals.icu");
      return;
    }
    for (const item of pendingList) {
      await exportRide(item, true);
    }
  }

  const filterCount =
    Object.keys(ranges).length +
    libZones.length +
    [source, libFavOnly, onlyMatches, libSort !== "recommended"].filter(Boolean).length;

  if (activeWorkoutSession) {
    return (
      <>
        <style>{`
          .glass-1 { background: rgba(255,255,255,0.05); backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px); border: 1px solid rgba(255,255,255,0.10); }
          .glass-2 { background: rgba(20,24,36,0.78); backdrop-filter: blur(28px); -webkit-backdrop-filter: blur(28px); border: 1px solid rgba(255,255,255,0.16); }
          .tabular { font-variant-numeric: tabular-nums; }
        `}</style>
        <WorkoutHUD
          workout={activeWorkoutSession.workout}
          initialScale={activeWorkoutSession.scale}
          sessionFtp={activeWorkoutSession.ftp}
          feeling={activeWorkoutSession.feeling}
          profile={profile}
          hw={hw}
          resume={activeWorkoutSession.resume}
          setProfile={setProfile}
          onFinish={(summary) => {
            setActiveWorkoutSession(null);
            setPending(null);
            finishRide(summary);
          }}
          showToast={showToast}
        />
        {toast && (
          <div className={android ? "app-toast" : "fixed top-14 right-4 z-[60] glass-2 px-4 py-2.5 rounded-2xl text-xs font-bold text-white shadow-2xl border border-emerald-400/40"} role="status">
            {toast.msg}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#090B10] text-white flex flex-col md:flex-row selection:bg-emerald-400/30">
      <style>{`
        .glass-1 { background: rgba(255,255,255,0.05); backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px); border: 1px solid rgba(255,255,255,0.10); }
        .glass-2 { background: rgba(20,24,36,0.78); backdrop-filter: blur(28px); -webkit-backdrop-filter: blur(28px); border: 1px solid rgba(255,255,255,0.16); }
        .tabular { font-variant-numeric: tabular-nums; }
      `}</style>

      {/* DESKTOP LEFT FROSTED RAIL */}
      {!android && (
      <aside className="hidden md:flex flex-col w-60 shrink-0 glass-1 border-r border-white/10 p-4 justify-between sticky top-0 h-screen">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2 pt-1">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center text-[#090B10] font-black shadow-lg">
              <Zap className="w-5 h-5 fill-current" />
            </div>
            <div>
              <div className="font-extrabold tracking-wider text-sm">
                AERO // {version}
              </div>
              <div className="text-[10px] tracking-widest text-[#A1A7B8] uppercase">
                Indoor training
              </div>
            </div>
          </div>

          <nav className="space-y-1.5">
            {[
              { id: "today", label: aiOn ? "Today's Coach" : "Today", icon: Sparkles },
              { id: "planner", label: "Plan Builder", icon: Flame },
              { id: "calendar", label: "Calendar", icon: CalendarIcon },
              { id: "library", label: "Workout Library", icon: Library },
              {
                id: "devices",
                label: "Devices & Plex",
                icon: Bluetooth,
                badge: connectedSensorCount,
              },
              { id: "profile", label: "Athlete Profile", icon: User },
              { id: "settings", label: "Settings", icon: Settings2 },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  data-pad-page={item.id}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold transition ${
                    active
                      ? "bg-white/12 text-white border border-white/15 shadow-lg"
                      : "text-[#A1A7B8] hover:text-white hover:bg-white/5"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`w-4 h-4 ${active ? "text-emerald-400" : ""}`}
                    />
                    {item.label}
                  </span>
                  {item.badge !== undefined && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Athlete Card */}
        <button
          onClick={() => setActiveTab("profile")}
          className="glass-1 rounded-2xl p-3 text-left hover:bg-white/10 transition flex items-center gap-3"
        >
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-orange-400 to-rose-500 flex items-center justify-center font-extrabold text-xs text-[#090B10]">
            {profile.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold truncate">
              {profile.name}
            </div>
            <div className="text-[11px] text-[#A1A7B8] tabular">
              FTP {profile.ftp}W • {(profile.ftp / profile.weightKg).toFixed(1)}{" "}
              W/kg
            </div>
          </div>
        </button>
      </aside>
      )}

      {/* MAIN CONTENT SHELL */}
      <main className={android ? "app-main" : "flex-1 min-w-0 pb-24 md:pb-8"}>
        {/* TOP HEADER BAR */}
        {android ? (
          <AppBar
            active={activeTab}
            profile={profile}
            ready={!readiness(hardware)}
            status={
              readiness(hardware)
                ? connectedSensorCount
                  ? connectedSensorCount + " connected"
                  : "Connect"
                : modes[hardware.route.mode] + " • Ready"
            }
            onSelect={openTab}
            onUp={goUp}
          />
        ) : (
        <header className="sticky top-0 z-30 bg-[#090B10]/85 backdrop-blur-xl border-b border-white/10 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="md:hidden w-7 h-7 rounded-lg bg-emerald-400 text-[#090B10] flex items-center justify-center">
              <Zap className="w-4 h-4 fill-current" />
            </span>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight capitalize">
                {activeTab === "today"
                  ? aiOn ? "Today's Smart Coach" : "Today"
                  : activeTab === "planner"
                    ? "Training Plan Builder"
                    : activeTab === "devices"
                      ? "Devices, Controllers & Plex"
                      : activeTab}
              </h1>
              {intervalsOn && (
                <p className="text-[11px] text-[#A1A7B8] hidden sm:block">
                  {wellness?.day === today ? "Intervals.icu" : "Local"} • CTL{" "}
                  {loadState.ctl} • ATL {loadState.atl} • TSB{" "}
                  {loadState.tsb > 0 ? `+${loadState.tsb}` : loadState.tsb}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {update?.latest && update.canInstall && (
              <button
                onClick={applyUpdate}
                disabled={update.busy || !!rpeSummary || saving}
                className="px-3 py-1.5 rounded-full bg-emerald-400 text-slate-950 text-xs font-bold disabled:opacity-60"
              >
                {update.ready
                  ? update.busy ? "Restarting…" : "Restart to update"
                  : update.busy ? "Downloading update…" : "Update to " + update.latest}
              </button>
            )}
            <button
              title={hw.desktop.open ? "Switch controls • " + hw.desktop.config.combo : "Open Plex"}
              onClick={() => {
                if (hw.desktop.config?.plexEnabled === false && !hw.desktop.open) {
                  setActiveTab("settings");
                  showToast("Secondary Plex screen is off — enable it in Settings");
                  return;
                }
                if (hw.desktop.open) window.aero.toggle();
                else video(showToast);
              }}
              className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-1 hover:bg-white/10 text-xs font-bold border ${
                hw.desktop.config?.plexEnabled === false && !hw.desktop.open
                  ? "text-slate-400 border-white/10"
                  : hw.desktop.open && !hw.desktop.mediaFocus
                    ? "text-emerald-300 border-emerald-400/40"
                    : "text-amber-300 border-amber-500/30"
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              {hw.desktop.open
                ? controlLabel(hw.desktop.mediaFocus)
                : hw.desktop.config?.plexEnabled === false
                  ? "Plex off"
                  : "Open Plex"}
            </button>
            <button
              onClick={() => setActiveTab("devices")}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-bold"
            >
              <span
                className={
                  "w-2 h-2 rounded-full " +
                  (readiness(hardware)
                    ? "bg-slate-400"
                    : "bg-emerald-400 animate-pulse")
                }
              />
              {readiness(hardware)
                ? connectedSensorCount
                  ? connectedSensorCount + " connected"
                  : "Connect devices"
                : modes[hardware.route.mode] + " • Ready"}
            </button>
          </div>
        </header>
        )}

        <div
          key={android ? activeTab : undefined}
          data-pad-content
          className={
            "max-w-6xl mx-auto p-4 sm:p-6 space-y-6 " +
            (activeTab === "today" ? "today" : "")
          }
        >
          {android && pending && (
            <InterruptedRide
              ride={pending}
              unfinished={pendingUnfinished}
              onResume={resumePending}
              onSave={savePending}
              onDiscard={discardPending}
            />
          )}
          {!android && pending && (
            <div className="glass-1 p-4 rounded-2xl text-sm flex flex-wrap gap-3 items-center">
              <b>Interrupted ride • {pending.workout.name}</b>
              <span>
                {formatTime(pending.samples.length)} recorded • FTP{" "}
                {pending.ftp ?? profile.ftp} W
              </span>
              {pendingUnfinished && (
                <button className="action text-emerald-300" onClick={resumePending}>
                  Resume paused
                </button>
              )}
              <button className="action text-cyan-300" onClick={savePending}>
                Save recorded ride
              </button>
              <button className="action" onClick={discardPending}>
                Discard
              </button>
            </div>
          )}
          {/* TAB 1: TODAY'S SUGGESTED WORKOUT + GEMINI SMART COACH          */}
          {/* ============================================================== */}
          {android && activeTab === "today" && (
            <MobileToday
              coach={coachRec}
              workout={primaryWorkout}
              backup={backupWorkout}
              profile={profile}
              mode={modes[hardware.route.mode]}
              onStart={() =>
                launch({ workout: primaryWorkout, scale: coachRec.intensityScale, layout: "single" })
              }
              onSwap={() => setSwap(!swap)}
              onSchedule={() => setScheduleModalWorkout(primaryWorkout)}
              onMatches={() => {
                clearFilters(true);
                setActiveTab("library");
              }}
              onAlternatives={() => findAlternatives(primaryWorkout)}
              onOverride={() => {
                setOverride(coachRec.recovery ? { pref, loadState } : null);
                setSwap(false);
              }}
              time={timeChip}
              focus={vibeChip}
              onAdjust={adjustCoach}
              load={intervalsOn && loadState}
              light={trafficLight}
              planned={todayPlannedWorkout}
              onStartPlanned={() =>
                launch({ workout: todayPlannedWorkout, scale: 100, layout: "single" })
              }
              onEasier={swapPlanned}
              hasPlan={!!planMeta}
              onPlan={() => setActiveTab("planner")}
              offerIntervals={intervalsOn && !intervalsApiKey}
              onConnect={openAccount}
              findFtp={!profile.saved && !todayPlannedWorkout?.isRampTest}
              onRampTest={startRampTest}
              onKeepFtp={() => setProfile((prev) => ({ ...prev, saved: true }))}
              rescue={ftpRescueBanner?.originalFtp === profile.ftp ? ftpRescueBanner : null}
              onRescue={applyRescue}
              onDismissRescue={() => setFtpRescueBanner(null)}
            />
          )}
          {!android && activeTab === "today" && (
            <>
              {/* The plan for today, in a card with the fitness and the coach if they are on */}
              <div className={"space-y-4 " + (aiOn || intervalsOn ? "glass-1 rounded-3xl p-4 sm:p-5" : "")}>
                {(aiOn || intervalsOn) && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                        {!aiOn
                          ? "Intervals.icu"
                          : (provider.ready
                              ? provider.provider + " + local matching"
                              : "Local coach") + ` • ${WORKOUT_LIBRARY.length} workouts`}
                      </span>
                    </div>
                    <button
                      onClick={() => setShowApiPanel((v) => !v)}
                      className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] font-bold text-[#A1A7B8] flex items-center gap-1"
                    >
                      <Key className="w-3 h-3" /> API Keys & Sync
                    </button>
                  </div>
                )}

                {showApiPanel && (aiOn || intervalsOn) && (
                  <ProviderPanel
                    ai={aiOn}
                    intervals={intervalsOn}
                    p={provider}
                    vault={hw.desktop.vault}
                    sync={sync}
                    syncing={syncing}
                    syncMessage={syncMessage}
                  />
                )}

                {/* Fitness and wellness, with Intervals.icu */}
                {intervalsOn && <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 tabular wellness">
                  <div className="rounded-2xl bg-black/35 border border-white/10 px-3 py-2">
                    <div className="text-[10px] text-[#A1A7B8] font-bold uppercase">
                      Fitness (CTL)
                    </div>
                    <div className="text-lg font-extrabold text-cyan-300">
                      {loadState.ctl}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-black/35 border border-white/10 px-3 py-2">
                    <div className="text-[10px] text-[#A1A7B8] font-bold uppercase">
                      Fatigue (ATL)
                    </div>
                    <div className="text-lg font-extrabold text-orange-300">
                      {loadState.atl}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-black/35 border border-white/10 px-3 py-2">
                    <div className="text-[10px] text-[#A1A7B8] font-bold uppercase">
                      Form (TSB)
                    </div>
                    <div
                      className={`text-lg font-extrabold ${loadState.tsb >= 0 ? "text-emerald-400" : "text-rose-400"}`}
                    >
                      {loadState.tsb > 0 ? `+${loadState.tsb}` : loadState.tsb}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-black/35 border border-white/10 px-3 py-2">
                    <div className="text-[10px] text-[#A1A7B8] font-bold uppercase">
                      HRV / RHR
                    </div>
                    <div className="text-lg font-extrabold text-white">
                      {loadState.hrv}
                      <span className="text-xs text-[#A1A7B8]">ms</span> /{" "}
                      {loadState.rhr}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 rounded-2xl bg-black/35 border border-white/10 px-3 py-2">
                    <div className="text-[10px] text-[#A1A7B8] font-bold uppercase">
                      Sleep
                    </div>
                    <div className="text-lg font-extrabold text-white">
                      {loadState.sleepHrs}h
                    </div>
                  </div>
                </div>}

                {/* Traffic Light Readiness & Active Plan Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/35 border border-white/10 px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {intervalsOn ? (
                      <>
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-extrabold text-[10px] uppercase tracking-wider border ${
                            trafficLight.state === "RED"
                              ? "bg-rose-500/20 border-rose-400 text-rose-300"
                              : trafficLight.state === "YELLOW"
                                ? "bg-amber-500/20 border-amber-400 text-amber-300"
                                : "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                          }`}
                        >
                          {trafficLight.state} Readiness
                        </span>
                        <span className="text-slate-300">
                          Load {loadState.loadRatio}× • {trafficLight.drivers[0]}
                        </span>
                      </>
                    ) : (
                      <span className="text-slate-300">
                        {!todayPlannedWorkout
                          ? planMeta ? "No ride planned today" : "No plan yet"
                          : swapHint ? "Planned today • " + trafficLight.brief : "Planned today"}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {todayPlannedWorkout && (
                      <>
                        {swapHint ? (
                          <button
                            className="action text-amber-300"
                            onClick={swapPlanned}
                          >
                            Swap Planned ({todayPlannedWorkout.name}) → Easy
                          </button>
                        ) : (
                          <button
                            className="action text-emerald-300"
                            onClick={() =>
                              launch({
                                workout: todayPlannedWorkout,
                                scale: 100,
                                layout: "single",
                              })
                            }
                          >
                            Start Planned: {todayPlannedWorkout.name}
                          </button>
                        )}
                      </>
                    )}
                    <button
                      className="action text-cyan-300"
                      onClick={() => setActiveTab("planner")}
                    >
                      {planMeta ? "Edit Plan" : "Build Plan"}
                    </button>
                  </div>
                </div>

                {!profile.saved && !todayPlannedWorkout?.isRampTest && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-500/15 border border-amber-400/40 px-3.5 py-2.5 text-xs text-amber-100">
                    <span>Find your FTP • Aero uses {profile.ftp} W for now</span>
                    <div className="flex gap-2">
                      <button className="action !bg-amber-400 !text-[#090B10]" onClick={startRampTest}>
                        Ramp test
                      </button>
                      <button className="action" onClick={() => setProfile((prev) => ({ ...prev, saved: true }))}>
                        Keep {profile.ftp} W
                      </button>
                    </div>
                  </div>
                )}

                {ftpRescueBanner?.originalFtp === profile.ftp && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-500/15 border border-amber-400/40 px-3.5 py-2.5 text-xs text-amber-100">
                    <span>{ftpRescueBanner.summary}</span>
                    <div className="flex gap-2">
                      <button
                        className="action !bg-amber-400 !text-[#090B10]"
                        onClick={applyRescue}
                      >
                        Apply {ftpRescueBanner.suggestedFtp}W (-4%)
                      </button>
                      <button
                        className="action"
                        onClick={() => setFtpRescueBanner(null)}
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}

              </div>

              {coachRec.reason && (
                <div className="flex flex-wrap gap-3 items-center text-sm text-amber-200">
                  {coachRec.recovery ? "Recovery suggested" : coachRec.reason}
                  <button
                    className="action text-emerald-300"
                    onClick={() => {
                      setOverride(coachRec.recovery ? { pref, loadState } : null);
                      setSwap(false);
                    }}
                  >
                    {coachRec.recovery ? "Use my request" : "Use suggestion"}
                  </button>
                </div>
              )}
              {!primaryWorkout ? (
                <div className="glass-1 rounded-3xl p-5 text-sm">
                  {coachRec.rationale}
                  <button
                    className="action text-emerald-300 ml-3"
                    onClick={() => {
                      clearFilters();
                      setActiveTab("library");
                    }}
                  >
                    Browse all workouts
                  </button>
                </div>
              ) : (
                <div
                  className="glass-1 rounded-3xl p-4 sm:p-5 space-y-3 relative overflow-hidden hero"
                  style={{
                    boxShadow: `0 0 80px -30px ${ZONES[primaryWorkout.zone]?.color || "#3B82F6"}55`,
                    borderColor: `${ZONES[primaryWorkout.zone]?.color || "#3B82F6"}45`,
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <div
                        className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider border"
                        style={{
                          backgroundColor: `${ZONES[primaryWorkout.zone]?.color}20`,
                          borderColor: `${ZONES[primaryWorkout.zone]?.color}55`,
                          color: ZONES[primaryWorkout.zone]?.color,
                        }}
                      >
                        Recommended Today • {ZONES[primaryWorkout.zone]?.name} (
                        {ZONES[primaryWorkout.zone]?.short})
                        {coachRec.intensityScale !== 100 &&
                          ` • Scaled ${coachRec.intensityScale}%`}
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                        {primaryWorkout.name}
                      </h2>
                      <div className="flex flex-wrap items-center gap-3 text-sm text-[#A1A7B8] font-semibold tabular">
                        <span>{primaryWorkout.durationMin} min</span>
                        <span>•</span>
                        <span>{stimulusLabel(primaryWorkout, coachRec.query)} · Level {primaryWorkout.level}</span>
                        <span>{primaryWorkout.tss} TSS</span>
                        <span>•</span>
                        <span>{workoutKcal(primaryWorkout, profile.ftp, coachRec.intensityScale)} kcal</span>
                        <span>•</span>
                        <span>{primaryWorkout.ifVal.toFixed(2)} IF</span>
                        <span>•</span>
                        <span>
                          {primaryWorkout.source} •{" "}
                          {Math.round(
                            (primaryWorkout.peak * profile.ftp) / 100,
                          )}{" "}
                          W peak
                        </span>
                      </div>
                    </div>

                    {backupWorkout && (
                      <button
                        onClick={() => setSwap(!swap)}
                        className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/15 text-xs font-bold text-slate-200"
                      >
                        Swap to Backup: {backupWorkout.name}
                      </button>
                    )}
                  </div>

                  {/* Coach Rationale */}
                  <div className="rounded-2xl bg-black/35 border border-white/10 px-4 py-3 text-xs sm:text-sm text-slate-200 leading-relaxed">
                    {aiOn && <span className="font-extrabold text-emerald-400 mr-1.5">Coach</span>}
                    {coachRec.rationale}
                    <button
                      onClick={() => {
                        clearFilters(true);
                        setActiveTab("library");
                      }}
                      className="text-emerald-300 ml-2 font-bold"
                    >
                      See matches →
                    </button>
                    <button
                      className="text-cyan-300 ml-3 font-bold"
                      onClick={() => findAlternatives(primaryWorkout)}
                    >
                      Alternatives
                    </button>
                    <button
                      onClick={() => setScheduleModalWorkout(primaryWorkout)}
                      className="text-cyan-300 ml-3 font-bold"
                    >
                      Schedule
                    </button>
                  </div>

                  {/* Full Interactive Wattage Graph (hover to inspect actual watts) */}
                  <div className="rounded-2xl bg-black/45 border border-white/10 p-3.5">
                    <div className="flex items-center justify-between gap-3 text-[10px] font-bold uppercase tracking-wider text-[#A1A7B8] mb-2">
                      <span>
                        Interval Power Profile (Hover any block for exact target
                        watts)
                      </span>
                      <span className="tabular">
                        FTP {profile.ftp}W • Scale {coachRec.intensityScale}%
                      </span>
                    </div>
                    <IntervalProfileChart
                      intervals={primaryWorkout.intervals}
                      ftp={profile.ftp}
                      intensityScale={coachRec.intensityScale}
                      height={165}
                      className="hero-chart"
                      mode="full"
                    />
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <button
                      onClick={() =>
                        launch({
                          workout: primaryWorkout,
                          scale: coachRec.intensityScale,
                          layout: "single",
                        })
                      }
                      className="flex-1 py-4 rounded-2xl bg-gradient-to-r from-emerald-400 to-green-400 text-[#090B10] font-extrabold text-base flex items-center justify-center gap-2 shadow-[0_0_30px_rgba(52,211,153,0.35)] hover:brightness-110 transition"
                    >
                      <Play className="w-5 h-5 fill-current" /> START WORKOUT •{" "}
                      {modes[hardware.route.mode]}
                    </button>
                    <button
                      onClick={() =>
                        launch({
                          workout: primaryWorkout,
                          scale: coachRec.intensityScale,
                          layout: "dual",
                        })
                      }
                      className="px-6 py-4 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 font-extrabold text-sm flex items-center justify-center gap-2 transition"
                    >
                      <Monitor className="w-4 h-4" /> LAUNCH DUAL-DISPLAY + PLEX
                    </button>
                  </div>
                </div>
              )}
              <div className="glass-1 rounded-2xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold uppercase text-[#A1A7B8] mr-1">
                      Time
                    </span>
                    {["Any", "30m", "45m", "60m", "90m"].map((t) => (
                      <button
                        key={t}
                        onClick={() => {
                          adjustCoach("time", t);
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                          timeChip === t
                            ? "bg-white text-[#090B10] border-white"
                            : "bg-white/5 border-white/10 text-[#A1A7B8] hover:text-white"
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold uppercase text-[#A1A7B8] mr-1">
                      Focus
                    </span>
                    {[
                      { id: "any", label: "Any" },
                      { id: "recovery", label: "Recovery" },
                      { id: "endurance", label: "Endurance" },
                      { id: "sweet", label: "Sweet Spot" },
                      { id: "threshold", label: "Threshold" },
                      { id: "vo2", label: "VO2 / Attack" },
                    ].map((v) => (
                      <button
                        key={v.id}
                        onClick={() => {
                          adjustCoach("focus", v.id);
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                          vibeChip === v.id
                            ? "bg-orange-500 text-white border-orange-400"
                            : "bg-white/5 border-white/10 text-[#A1A7B8] hover:text-white"
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ============================================================== */}
          {/* TAB 2: FILTERABLE WORKOUT LIBRARY                              */}
          {/* ============================================================== */}
          {activeTab === "planner" && (
            <PlanScreen
              profile={profile}
              setProfile={setProfile}
              library={WORKOUT_LIBRARY}
              plans={plans}
              intervalsApiKey={intervalsApiKey}
              onPullIntervals={() => sync(true)}
              pullingIcu={syncing}
              importedFtp={importedFtp}
              syncMessage={syncMessage}
              onApplyPlan={applyGeneratedPlan}
              activePlanMeta={planMeta}
              showToast={showToast}
            />
          )}

          {android && activeTab === "library" && (
            <MobileLibrary
              list={filteredLibrary}
              shown={page * 12 + 12}
              onMore={() => setPage((p) => p + 1)}
              search={libSearch}
              setSearch={setLibSearch}
              summary={libQuery ? describeQuery(libQuery) : ""}
              message={customMessage}
              problem={catalogError}
              filters={{
                ranges, setRanges,
                zones: libZones, setZones: setLibZones,
                sort: libSort, setSort: setLibSort,
                source, setSource,
                favorites: libFavOnly, setFavorites: setLibFavOnly,
                matches: onlyMatches, setMatches: setOnlyMatches,
                clear: () => clearFilters(),
              }}
              filterCount={filterCount}
              alternatives={alternativeView}
              onAlternatives={findAlternatives}
              onCloseAlternatives={() => setAlternativeView(null)}
              importing={importing}
              hasDomestique={catalog.rows.length > 0}
              adding={adding}
              onDomestique={addLibrary}
              onFiles={(files) => importFiles(files)}
              onRemove={(id) => importFiles([], id)}
              favorites={favorites}
              setFavorites={setFavorites}
              ftp={profile.ftp}
              onRide={(workout) => launch({ workout, scale: 100, layout: "single" })}
              addTo={addTo}
              onCancelAdd={() => setAddTo("")}
              onAdd={(workout) => {
                scheduleOn(addTo, workout);
                setActiveTab("calendar");
              }}
              onSchedule={setScheduleModalWorkout}
            />
          )}
          {android && activeTab === "calendar" && (
            <MobileCalendar
              today={today}
              monthly={monthly}
              setMonthly={setMonthly}
              plans={plans}
              setPlans={setPlans}
              hasPlan={!!planMeta}
              onPlan={() => setActiveTab("planner")}
              logs={logs}
              activities={activities}
              library={CALENDAR_LIBRARY}
              ftp={profile.ftp}
              launch={launch}
              onAdd={(key) => {
                setActiveTab("library");
                setAddTo(key);
              }}
              uploads={intervalsOn}
              waiting={intervalsApiKey ? logs.filter((l) => !l.uploaded).length : 0}
              uploading={!!sending}
              onUpload={uploadUnsyncedRides}
              exportRide={exportRide}
            />
          )}
          {!android && activeTab === "library" && (
            <div className="space-y-5">
              {alternativeView ? (
                <section className="glass-1 p-4 rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    <b>Alternatives to {alternativeView.anchor.name}</b>
                    <span>{alternativeView.anchor.durationMin} min · Level {alternativeView.anchor.level}</span>
                    <button className="action ml-auto" onClick={() => setAlternativeView(null)}>
                      Back to results
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {["Similar", "Easier", "Harder", "Shorter", "Longer"].map((kind) => (
                      <button key={kind} className={"action " + (alternativeView.kind === kind ? "text-emerald-300 bg-emerald-400/15" : "")}
                        aria-pressed={alternativeView.kind === kind}
                        onClick={() => findAlternatives(alternativeView.anchor, kind)}
                      >
                        {kind}
                      </button>
                    ))}
                    <span>{filteredLibrary.length} matches across all sources</span>
                  </div>
                </section>
              ) : (
              <>
              <div className="glass-1 p-4 rounded-2xl flex flex-wrap gap-3 items-center text-xs">
                <button
                  className="action text-emerald-300"
                  onClick={addLibrary}
                  disabled={adding}
                >
                  {adding
                    ? "Adding Domestique…"
                    : catalogError && !catalog.rows.length
                      ? "Try Domestique again"
                      : "Refresh Domestique"}
                </button>
                <input
                  type="file"
                  accept=".zwo,.erg,.mrc"
                  multiple
                  hidden
                  ref={picker}
                  onChange={(e) => {
                    if (e.target.files.length) importFiles([...e.target.files]);
                    e.target.value = "";
                  }}
                />
                <button
                  className="action"
                  onClick={() => picker.current.click()}
                  disabled={importing}
                >
                  Import ZWO / ERG / MRC
                </button>
                <select
                  aria-label="Workout source"
                  className="field"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                >
                  <option value="">All sources</option>
                  <option>Aero</option>
                  <option>Domestique</option>
                  <option>Trainer tests</option>
                  <option>Local</option>
                </select>
                <button
                  aria-pressed={onlyMatches}
                  className={
                    "action " +
                    (onlyMatches ? "text-emerald-300 bg-emerald-400/15" : "")
                  }
                  onClick={() => setOnlyMatches(!onlyMatches)}
                >
                  Coach matches {onlyMatches ? "✓" : ""}
                </button>
                <span>
                  {filteredLibrary.length} matches • {catalog.rows.length}{" "}
                  Domestique{" "}
                  {catalog.skipped
                    ? "• " +
                      catalog.skipped +
                      " unsupported • " +
                      catalog.revision
                    : ""}
                </span>
                <button
                  className="action ml-auto"
                  onClick={() => {
                    clearFilters();
                  }}
                >
                  Show all
                </button>
                {catalogError && (
                  <p className="text-rose-300">{catalogError}</p>
                )}
              </div>
              {/* Sticky Frosted Filter Bar */}
              <div className="glass-1 rounded-3xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#A1A7B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      value={libSearch}
                      onChange={(e) => setLibSearch(e.target.value)}
                      aria-label="Search workouts"
                      maxLength={250}
                      placeholder="Try “45 min threshold or longer sweet spot”"
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setLibSearch("");
                      }}
                      className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-black/45 border border-white/15 text-sm text-white outline-none focus:border-emerald-400"
                    />
                  </div>
                  <select
                    value={libSort}
                    onChange={(e) => setLibSort(e.target.value)}
                    className="px-3.5 py-2.5 rounded-2xl bg-black/45 border border-white/15 text-xs font-bold text-white outline-none"
                  >
                    <option value="recommended">Sort: Best match</option>
                    <option value="shortest">Sort: Shortest Duration</option>
                    <option value="tss">Sort: Highest TSS</option>
                    <option value="if">Sort: Highest IF</option>
                  </select>
                  <button
                    onClick={() => setLibFavOnly((f) => !f)}
                    className={`px-3.5 py-2.5 rounded-2xl text-xs font-bold border flex items-center gap-1.5 ${
                      libFavOnly
                        ? "bg-rose-500/20 border-rose-400 text-rose-300"
                        : "bg-white/5 border-white/10 text-[#A1A7B8]"
                    }`}
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${libFavOnly ? "fill-current" : ""}`}
                    />{" "}
                    Favorites
                  </button>
                </div>

                {onlyMatches && (
                  <div className="flex items-center gap-3 text-emerald-300 text-xs flex-wrap">
                    <span>{(aiOn ? "Coach • " : "") + coachRec.summary}</span>
                    <button
                      className="underline"
                      onClick={() => setOnlyMatches(false)}
                    >
                      Remove coach filters
                    </button>
                  </div>
                )}
                <div
                  className="flex flex-wrap items-center gap-2 text-xs text-slate-400"
                  role="status"
                >
                  {libQuery ? (
                    <>
                      <span className="text-cyan-200 font-semibold">
                        {describeQuery(libQuery) || "All workouts"}
                      </span>
                      <button
                        className="text-slate-300 underline"
                        onClick={() => setLibSearch("")}
                      >
                        Clear search
                      </button>
                    </>
                  ) : (
                    <>
                      <span>Try</span>
                      {[
                        "90 min threshold",
                        "3×10 threshold",
                        "Sweet Spot, no sprints",
                        "Z2, TSS under 65",
                      ].map((sample) => (
                        <button
                          key={sample}
                          className="px-2.5 py-1 text-slate-300 font-medium rounded-xl bg-white/5 hover:text-cyan-200 border border-white/10"
                          onClick={() => setLibSearch(sample)}
                        >
                          {sample}
                        </button>
                      ))}
                    </>
                  )}
                </div>
                {/* Zone Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {Object.values(ZONES).map((z) => {
                    const active = libZones.includes(z.id);
                    return (
                      <button
                        key={z.id}
                        onClick={() =>
                          setLibZones((prev) =>
                            prev.includes(z.id)
                              ? prev.filter((id) => id !== z.id)
                              : [...prev, z.id],
                          )
                        }
                        className="px-3 py-1 rounded-full text-xs font-bold border transition"
                        style={
                          active
                            ? {
                                backgroundColor: `${z.color}30`,
                                borderColor: z.color,
                                color: "#fff",
                              }
                            : {
                                backgroundColor: "rgba(255,255,255,0.04)",
                                borderColor: "rgba(255,255,255,0.10)",
                                color: "#A1A7B8",
                              }
                        }
                      >
                        {z.short} • {z.id === 4 ? "Threshold" : z.name.split(" ")[0]}
                      </button>
                    );
                  })}
                  {libZones.length > 0 && (
                    <button
                      onClick={() => setLibZones([])}
                      className="text-xs text-cyan-300 font-bold ml-1 hover:underline"
                    >
                      Clear Zones
                    </button>
                  )}
                </div>

                {customMessage && (
                  <p
                    role="status"
                    className="text-xs text-amber-300 break-words"
                  >
                    {customMessage}
                  </p>
                )}
                <WorkoutFilters ranges={ranges} setRanges={setRanges} />
              </div>
              </>
              )}

              {filteredLibrary.length > 12 && (
                <div className="flex items-center gap-3 text-xs">
                  <button
                    className="action"
                    disabled={!page}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </button>
                  Page {page + 1} / {Math.ceil(filteredLibrary.length / 12)}
                  <button
                    className="action"
                    disabled={(page + 1) * 12 >= filteredLibrary.length}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
              {!filteredLibrary.length && (
                <p>{alternativeView ? "No alternatives in that direction. Try Similar or go back to results." : "No matching workouts. Try Show all to reset the filters."}</p>
              )}
              {/* Workout Cards Grid */}
              <div className="grid md:grid-cols-2 gap-4">
                {filteredLibrary.slice(page * 12, page * 12 + 12).map((w) => {
                  const isFav = favorites.includes(w.id);
                  const z = ZONES[w.zone];
                  return (
                    <div
                      key={w.id}
                      data-workout-seconds={w.durationSec}
                      className="glass-1 rounded-3xl p-4 flex flex-col justify-between space-y-3 hover:border-white/25 transition"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-extrabold text-base text-white">
                              {w.name}
                            </h3>
                            <p
                              title={w.description}
                              className="text-xs text-[#A1A7B8] mt-0.5 line-clamp-2"
                            >
                              {w.description}
                            </p>
                          </div>
                          {w.source === "Local" && (
                            <button
                              className="text-slate-400 hover:text-rose-300"
                              aria-label={"Remove " + w.name}
                              onClick={() => {
                                if (
                                  confirm(
                                    "Remove this workout and its scheduled dates? Saved rides will be kept.",
                                  )
                                )
                                  importFiles([], w.id);
                              }}
                            >
                              <X size={14} />
                            </button>
                          )}
                          <span
                            className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0"
                            style={{
                              backgroundColor: `${z.color}22`,
                              borderColor: `${z.color}60`,
                              color: z.color,
                            }}
                          >
                            {z.short}
                          </span>
                        </div>

                        <div className="mt-3 rounded-2xl bg-black/45 border border-white/10 p-2.5">
                          <IntervalProfileChart
                            intervals={w.intervals}
                            ftp={profile.ftp}
                            height={95}
                            mode="full"
                          />
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span>{stimulusLabel(w, alternativeView ? null : libQuery || (onlyMatches ? coachRec.query : null))} · Level {w.level}</span>
                          <button className="text-cyan-300 font-bold" onClick={() => findAlternatives(w)}>Alternatives</button>
                        </div>
                        <div className="flex items-center justify-between text-xs font-bold text-[#A1A7B8] tabular pt-1">
                          <span>{w.durationMin} min</span>
                          <span>{w.tss} TSS</span>
                          <span>{workoutKcal(w, profile.ftp)} kcal</span>
                          <span>{w.ifVal.toFixed(2)} IF</span>
                          <span>
                            {w.source} •{" "}
                            {Math.round((w.peak * profile.ftp) / 100)} W peak
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() =>
                              launch({
                                workout: w,
                                scale: 100,
                                layout: "single",
                              })
                            }
                            className="flex-1 py-2.5 rounded-xl bg-emerald-400 text-[#090B10] font-extrabold text-xs hover:brightness-110 transition"
                          >
                            Ride Now
                          </button>
                          <button
                            onClick={() =>
                              launch({ workout: w, scale: 100, layout: "dual" })
                            }
                            className="px-3 py-2.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 font-bold text-xs"
                          >
                            Dual
                          </button>
                          <button
                            onClick={() => setScheduleModalWorkout(w)}
                            className="px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-bold text-slate-200"
                          >
                            Schedule
                          </button>
                          <button
                            aria-label={"Favorite " + w.name}
                            aria-pressed={isFav}
                            onClick={() =>
                              setFavorites((f) =>
                                f.includes(w.id)
                                  ? f.filter((x) => x !== w.id)
                                  : [...f, w.id],
                              )
                            }
                            className={`p-2.5 rounded-xl border ${isFav ? "bg-rose-500/20 border-rose-400 text-rose-400" : "bg-white/5 border-white/10 text-[#A1A7B8]"}`}
                          >
                            <Heart
                              className={`w-4 h-4 ${isFav ? "fill-current" : ""}`}
                            />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: WEEKLY CALENDAR PLANNER                                 */}
          {/* ============================================================== */}
          {!android && activeTab === "calendar" && (
            <div className="space-y-5">
              <div className="flex gap-2 flex-wrap items-center">
                <button
                  className="action"
                  aria-pressed={!monthly}
                  onClick={() => setMonthly(false)}
                >
                  Next seven days
                </button>
                <button
                  className="action"
                  aria-pressed={monthly}
                  onClick={() => setMonthly(true)}
                >
                  Month & history
                </button>
                {intervalsOn && logs.some((l) => !l.uploaded) && (
                  <button
                    className="action text-cyan-300"
                    disabled={!!sending}
                    onClick={uploadUnsyncedRides}
                  >
                    Upload previous rides ({logs.filter((l) => !l.uploaded).length})
                  </button>
                )}
                <button
                  className="action text-emerald-300 ml-auto"
                  onClick={() => setActiveTab("planner")}
                >
                  {planMeta ? "Edit Training Plan" : "Open Plan Builder"}
                </button>
              </div>
              {monthly ? (
                <Month
                  today={today}
                  ftp={profile.ftp}
                  plans={plans}
                  planMeta={planMeta}
                  setPlans={setPlans}
                  logs={logs}
                  activities={activities}
                  library={CALENDAR_LIBRARY}
                  launch={launch}
                  openPlanner={() => setActiveTab("planner")}
                  exportRide={exportRide}
                  sending={sending}
                  onUploadUnsynced={intervalsOn && uploadUnsyncedRides}
                  add={(key) => {
                    setScheduleDate(key);
                    setActiveTab("library");
                    showToast("Select Schedule for " + key);
                  }}
                />
              ) : (
                <>
                  {/* Weekly Rollup Summary */}
                  {(() => {
                    const scheduled = calendarDays
                      .map((d) =>
                        findWorkout(CALENDAR_LIBRARY, d.workoutId),
                      )
                      .filter(Boolean);
                    const totalMin = scheduled.reduce(
                      (a, w) => a + w.durationMin,
                      0,
                    );
                    const totalTss = scheduled.reduce((a, w) => a + w.tss, 0);
                    const completedTss = real
                      .filter((l) => l.dateLabel === today)
                      .reduce((n, l) => n + l.tss, 0);
                    return (
                      <div className="glass-1 rounded-3xl p-4 sm:p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 tabular">
                          <div>
                            <div className="text-xs font-bold uppercase tracking-wider text-[#A1A7B8]">
                              Next seven days • {calendarDays[0].date} –{" "}
                              {calendarDays[6].date}
                            </div>
                            <div className="text-xl font-extrabold mt-0.5">
                              {(totalMin / 60).toFixed(1)} hrs •{" "}
                              <span className="text-emerald-400">
                                {completedTss}
                              </span>{" "}
                              / {totalTss} TSS
                            </div>
                          </div>
                          <button
                            onClick={() => setActiveTab("library")}
                            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add from Library
                          </button>
                        </div>
                        <div className="h-2.5 rounded-full bg-white/10 overflow-hidden flex">
                          {Object.values(ZONES).map((z) => {
                            const seconds = scheduled
                              .flatMap((w) => w.intervals)
                              .filter((b) => b.zone === z.id)
                              .reduce((v, b) => v + b.durationSec, 0);
                            return (
                              <div
                                key={z.id}
                                style={{
                                  background: z.color,
                                  width:
                                    (seconds / (totalMin * 60 || 1)) * 100 +
                                    "%",
                                }}
                                title={z.short + " " + formatTime(seconds)}
                              />
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* 7-Day Grid (Stacks cleanly on mobile, 7 cols on desktop) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
                    {calendarDays.map((dayObj, idx) => {
                      const w = findWorkout(CALENDAR_LIBRARY, dayObj.workoutId);
                      const isToday = idx === 0;
                      const zColor = w ? ZONES[w.zone]?.color : "#636A7E";
                      return (
                        <div
                          key={dayObj.day}
                          className={`glass-1 rounded-2xl p-3 flex flex-col justify-between min-h-[220px] border transition ${
                            isToday
                              ? "border-orange-400/70 shadow-[0_0_25px_rgba(249,115,22,0.2)]"
                              : "border-white/10"
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <div>
                                <div
                                  className={`text-[10px] font-extrabold uppercase ${isToday ? "text-orange-400" : "text-[#A1A7B8]"}`}
                                >
                                  {dayObj.day}
                                </div>
                                <div className="text-xs font-bold text-white">
                                  {dayObj.date}
                                </div>
                              </div>
                              {dayObj.status === "completed" && (
                                <div className="flex items-center gap-1">
                                  {(() => {
                                    const dayRide = recentLogs.find(
                                      (l) => l.dateLabel === dayObj.key,
                                    );
                                    if (!intervalsOn || !dayRide || dayRide.uploaded) return null;
                                    return (
                                      <button
                                        disabled={!!sending}
                                        onClick={() => exportRide(dayRide, true)}
                                        className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[9px] font-extrabold hover:bg-cyan-500/30"
                                        title="Upload ride to Intervals.icu"
                                      >
                                        Upload
                                      </button>
                                    );
                                  })()}
                                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                                </div>
                              )}
                              {isToday && (
                                <span className="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-300 text-[9px] font-extrabold">
                                  TODAY
                                </span>
                              )}
                            </div>

                            {w ? (
                              <div className="space-y-2 pt-1">
                                <div
                                  className="border-l-2 pl-2"
                                  style={{ borderColor: zColor }}
                                >
                                  <div className="text-xs font-extrabold leading-snug text-white">
                                    {w.name}
                                  </div>
                                  <div className="text-[10px] text-[#A1A7B8] tabular mt-0.5">
                                    {w.durationMin}m • {w.tss} TSS •{" "}
                                    {w.ifVal.toFixed(2)} IF • {workoutKcal(w, profile.ftp)} kcal
                                  </div>
                                </div>
                                <div className="rounded-xl bg-black/45 p-1.5 border border-white/5">
                                  <IntervalProfileChart
                                    intervals={w.intervals}
                                    ftp={profile.ftp}
                                    height={62}
                                    mode="compact"
                                  />
                                </div>
                              </div>
                            ) : (
                              <div className="py-6 text-center text-xs text-[#636A7E] font-semibold">
                                Rest &amp; Mobility Day
                              </div>
                            )}
                          </div>

                          <div className="pt-2 mt-2 border-t border-white/10 flex gap-1.5">
                            {w && (
                              <button
                                onClick={() =>
                                  launch({
                                    workout: w,
                                    scale: 100,
                                    layout: "single",
                                  })
                                }
                                className="flex-1 py-1.5 rounded-lg bg-emerald-400 text-[#090B10] font-extrabold text-[10px]"
                              >
                                Start
                              </button>
                            )}
                            <button
                              onClick={() => {
                                if (plans[dayObj.key])
                                  setPlans((old) => ({
                                    ...old,
                                    [dayObj.key]: null,
                                  }));
                                else {
                                  setScheduleDate(dayObj.key);
                                  setActiveTab("library");
                                }
                              }}
                              className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-[10px] font-bold text-[#A1A7B8]"
                            >
                              {plans[dayObj.key] ? "Clear" : "+ Ride"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 4: DEVICES, CONTROLLERS & PLEX CONNECTIONS                 */}
          {/* ============================================================== */}
          {android && activeTab === "settings" && (
            <MobileSettings
              profile={profile}
              setProfile={setProfile}
              route={hardware.route}
              provider={provider}
              intervalsOn={intervalsOn}
              aiOn={aiOn}
              onAccount={setSheet}
              version={version}
              onRestore={onRestore}
              onSynced={() => loadSynced(true)}
              notify={showToast}
            />
          )}
          {!android && activeTab === "settings" && (
            <div className="space-y-5">
              <div className="glass-1 p-5 rounded-3xl space-y-3 text-xs">
                <h2 className="text-base flex items-center gap-2 font-bold">
                  <Tv size={18} className="text-amber-300" />
                  Display, Sync & FIT Archive
                </h2>
                <label className="flex items-center justify-between gap-3 rounded-2xl bg-black/25 border border-white/10 px-4 py-3 cursor-pointer">
                  <div>
                    <div className="font-bold text-slate-200">
                      Enable secondary Plex screen
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      Turn off to keep Aero strictly single-screen and close any open Plex window.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="Enable secondary Plex screen"
                    checked={hw.desktop.config?.plexEnabled !== false}
                    onChange={(e) =>
                      hw.configure({ plexEnabled: e.target.checked })
                    }
                  />
                </label>
                {intervalsOn && <label className="flex items-center justify-between gap-3 rounded-2xl bg-black/25 border border-white/10 px-4 py-3 cursor-pointer">
                  <div>
                    <div className="font-bold text-slate-200">
                      Auto-sync completed workouts to Intervals.icu
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      Automatically uploads rides after saving when an Intervals.icu API key is configured.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={profile.autoUploadIntervals !== false}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        autoUploadIntervals: e.target.checked,
                      })
                    }
                  />
                </label>}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-black/25 border border-white/10 px-4 py-3">
                  <div>
                    <div className="font-bold text-slate-200">
                      Automatic FIT Ride Archive Folder
                    </div>
                    <div className="text-slate-400 mt-0.5 break-all">
                      {hardware.fitDir || "~/Documents/Aero Rides"} • Saved automatically as YYYY-MM-DD_Workout_Name.fit
                    </div>
                  </div>
                  <button
                    className="action text-emerald-300"
                    onClick={() =>
                      window.aero
                        ?.openRidesFolder?.()
                        .catch((e) => showToast("Could not open folder • " + e.message))
                    }
                  >
                    Open FIT folder
                  </button>
                </div>
              </div>
              <InputPanel hw={hw} />
              <section className="glass-1 p-5 rounded-3xl space-y-3 text-sm">
                <h2 className="font-bold">Workout sounds and automatic starts</h2>
                <RideOptions profile={profile} setProfile={setProfile} route={hardware.route}/>
              </section>
              <div className="glass-1 p-5 rounded-3xl space-y-4">
                <h2 className="text-base flex items-center gap-2 font-bold">
                  <Key size={18} className="text-emerald-300" />
                  AI & Intervals.icu
                </h2>
                <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                  {[
                    ["useIntervals", "Use Intervals.icu", intervalsOn],
                    ["useAi", "Use an AI coach", aiOn],
                  ].map(([name, label, on]) => (
                    <label key={name} className="flex items-center gap-2">
                      <input type="checkbox" checked={on} onChange={(e) => switchConnection(name)(e.target.checked)} />
                      {label}
                    </label>
                  ))}
                </div>
                {(aiOn || intervalsOn) && <ProviderPanel
                  ai={aiOn}
                  intervals={intervalsOn}
                  p={provider}
                  vault={hw.desktop.vault}
                  sync={sync}
                  syncing={syncing}
                  syncMessage={syncMessage}
                />}
              </div>
              <AccountPanel />
              <PhonePanel />
              <section className="glass-1 p-5 rounded-3xl space-y-3 text-sm">
                <h2 className="font-bold">Aero {version}</h2>
                {!update?.ready && (
                  <button className="action" disabled={update?.busy} onClick={checkUpdates}>
                    {update?.busy && !update.latest ? "Checking…" : "Check for updates"}
                  </button>
                )}
                {update && (!update.busy || update.latest) && (
                  <div role="status" className="space-y-3">
                    {update.latest ? (
                      <>
                        <p>{update.ready ? "Ready: " : "New version: "}{update.latest}</p>
                        {update.canInstall ? (
                          <button
                            className="action bg-emerald-400/15 text-emerald-300"
                            disabled={update.busy || !!rpeSummary || saving}
                            onClick={applyUpdate}
                          >
                            {update.ready
                              ? (update.busy ? "Restarting…" : "Restart to update")
                              : (update.busy ? "Downloading…" : "Download update")}
                          </button>
                        ) : (
                          <p>This copy can’t update itself. Install the new version from Releases.</p>
                        )}
                      </>
                    ) : !update.error && <p>You’re up to date.</p>}
                    {update.error && <p className="text-amber-300">{update.error}</p>}
                    <button className="action ml-2" onClick={()=>window.aero.openReleases()}>Open GitHub Releases</button>
                  </div>
                )}
              </section>
              <Diagnostics hw={hw} />
            </div>
          )}
          {android && activeTab === "devices" && (
            <MobileDevices hw={hw} imperial={profile.imperial} />
          )}
          {!android && activeTab === "devices" && (
            <Devices
              hw={hw}
              profile={profile}
              openControls={() => setActiveTab("settings")}
              openSetup={openAccount}
            />
          )}

          {/* ============================================================== */}
          {/* TAB 5: ATHLETE PROFILE + TRAINING STATUS + ROLLING 7-DAY LOG   */}
          {/* ============================================================== */}
          {android && activeTab === "profile" && (
            <MobileProfile
              profile={profile}
              setProfile={setProfile}
              syncing={syncing}
              syncMessage={syncMessage}
              importedFtp={importedFtp}
              intervalsOn={intervalsOn}
              connected={!!intervalsApiKey}
              onImport={() =>
                intervalsApiKey ? sync(true) : openAccount()
              }
              onUseFtp={() => {
                setProfile((prev) => ({ ...prev, ftp: importedFtp, saved: true }));
                setSyncMessage("");
              }}
              onRampTest={(workout) => launch({ workout, scale: 100, layout: "single" })}
              status={trainingStatus}
              rampRate={loadState.rampRate}
              logs={logs}
              recentLogs={recentLogs}
              library={WORKOUT_LIBRARY}
              sending={sending}
              exportRide={exportRide}
            />
          )}
          {!android && activeTab === "profile" && (
            <div className="space-y-5">
              <div className="glass-1 rounded-2xl p-4 flex items-center gap-4 flex-wrap text-xs">
                <strong className="text-sm">Display units</strong>
                <div
                  role="group"
                  aria-label="Display units"
                  className="rounded-xl bg-black/40 p-1 flex"
                >
                  {[false, true].map((v) => (
                    <button
                      key={String(v)}
                      aria-pressed={v === imperial}
                      className={
                        "rounded-lg font-bold px-4 py-2 " +
                        (v === imperial
                          ? "bg-emerald-400 text-slate-950"
                          : "text-slate-300")
                      }
                      onClick={() => setProfile({ ...profile, imperial: v })}
                    >
                      {v ? "Imperial" : "Metric"}
                    </button>
                  ))}
                </div>
                <span className="text-slate-300">
                  {imperial ? "Pounds • mph • miles" : "Kilograms • km/h • km"}{" "}
                  • Cycling power stays in W/kg
                </span>
                {!profile.saved && (
                  <span className="text-amber-300">
                    Check your FTP and profile before riding.
                  </span>
                )}
                {intervalsOn && <button
                  className="action text-cyan-300"
                  disabled={syncing}
                  onClick={() => {
                    if (intervalsApiKey) return sync(true);
                    openAccount();
                  }}
                >
                  {syncing
                    ? "Refreshing…"
                    : intervalsApiKey
                      ? "Import profile from Intervals.icu"
                      : "Connect Intervals.icu"}
                </button>}
                {importedFtp && importedFtp !== profile.ftp && (
                  <button className="action text-emerald-300" disabled={syncing}
                    onClick={() => {
                      setProfile(prev => ({...prev, ftp: importedFtp, saved: true}));
                      setSyncMessage("Using Intervals.icu FTP • " + importedFtp + " W");
                    }}>
                    Use Intervals.icu FTP ({importedFtp} W)
                  </button>
                )}
                {syncMessage && (
                  <span role="status" className="text-cyan-200">
                    {syncMessage}
                  </span>
                )}
              </div>
              <form
                className="glass-1 rounded-2xl p-4 flex gap-3 items-end flex-wrap text-xs"
                onSubmit={(e) => {
                  e.preventDefault();
                  const values = Object.fromEntries(
                    new FormData(e.currentTarget),
                  );
                  setProfile({
                    ...profile,
                    name: values.name,
                    ftp: +values.ftp,
                    weightKg:
                      +values.weightKg === displayWeight
                        ? profile.weightKg
                        : +values.weightKg / (imperial ? lbs : 1),
                    saved: true,
                    maxHr: +values.maxHr,
                    restingHr: +values.restingHr,
                    audioCues: !!values.audioCues,
                  });
                  showToast("Athlete profile saved");
                }}
              >
                {[
                  ["name", "Name"],
                  ["ftp", "FTP (W)", 50, 600],
                  [
                    "weightKg",
                    imperial ? "Weight (lb)" : "Weight (kg)",
                    imperial ? 44 : 20,
                    imperial ? 662 : 300,
                  ],
                  ["maxHr", "Max HR", 90, 240],
                  ["restingHr", "Resting HR", 25, 160],
                ].map(([key, label, min, max]) => (
                  <label
                    key={
                      key +
                      ":" +
                      profile[key] +
                      (key === "weightKg" ? imperial : "")
                    }
                    className="grid gap-1"
                  >
                    {label}
                    <input
                      className={"field " + (min ? "w-24" : "w-40")}
                      type={min ? "number" : "text"}
                      ref={key === "ftp" ? ftpInput : null}
                      name={key}
                      disabled={syncing}
                      defaultValue={
                        key === "weightKg" ? displayWeight : profile[key]
                      }
                      required
                      min={min}
                      max={max}
                      step={key === "weightKg" ? 0.1 : 1}
                      maxLength={40}
                    />
                  </label>
                ))}
                <label className="py-2">
                  <input
                    type="checkbox"
                    defaultChecked={profile.audioCues}
                    name="audioCues"
                  />{" "}
                  Audio cues
                </label>
                <button className="action text-emerald-300" disabled={syncing}>
                  Save profile
                </button>
              </form>
              {/* Top Athlete Stats & Editable FTP */}
              <div className="grid md:grid-cols-4 gap-3 tabular">
                <div className="glass-1 rounded-3xl p-4 md:col-span-2 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-orange-400 to-rose-500 flex items-center justify-center font-black text-lg text-[#090B10]">
                      {profile.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h2 className="text-lg font-extrabold">{profile.name}</h2>
                      <div className="text-xs text-[#A1A7B8]">
                        {profile.riderType}
                      </div>
                      <div className="text-[11px] text-emerald-400 font-bold mt-1">
                        {(profile.ftp / profile.weightKg).toFixed(2)} W/kg •{" "}
                        {displayWeight} {imperial ? "lb" : "kg"}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Interactive FTP Stepper */}
                <div className="glass-1 rounded-3xl p-4 flex flex-col justify-between">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A7B8]">
                    Functional Threshold Power
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <button
                      disabled={syncing}
                      onClick={() => stepFtp(-5)}
                      className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 font-extrabold text-sm"
                    >
                      -
                    </button>
                    <div className="text-2xl font-extrabold text-white">
                      {profile.ftp}{" "}
                      <span className="text-xs text-emerald-400">W</span>
                    </div>
                    <button
                      disabled={syncing}
                      onClick={() => stepFtp(5)}
                      className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 font-extrabold text-sm"
                    >
                      +
                    </button>
                  </div>
                  <button
                    onClick={() =>
                      launch({
                        workout: createRampTestWorkout(profile.ftp),
                        scale: 100,
                        layout: "single",
                      })
                    }
                    className="mt-2 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 text-[11px] font-bold"
                  >
                    Run Ramp Test
                  </button>
                </div>

                <div className="glass-1 rounded-3xl p-4 flex flex-col justify-between">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A7B8]">
                    Heart Rate Profile
                  </div>
                  <div className="flex items-baseline justify-between mt-1">
                    <div>
                      <span className="text-2xl font-extrabold text-white">
                        {profile.maxHr}
                      </span>
                      <span className="text-[10px] text-rose-400 font-bold ml-1">
                        MAX
                      </span>
                    </div>
                    <div>
                      <span className="text-lg font-bold text-slate-300">
                        {profile.restingHr}
                      </span>
                      <span className="text-[10px] text-[#A1A7B8] font-bold ml-1">
                        RHR
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Training status and daily stress */}
              <div className="grid lg:grid-cols-3 gap-5">
                <div className="glass-1 rounded-3xl p-5 lg:col-span-2 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#A1A7B8]">
                        Current Training Status
                      </div>
                      <div className="flex items-center gap-2.5 mt-1">
                        <span
                          className="text-2xl font-extrabold"
                          style={{ color: trainingStatus.color }}
                        >
                          {trainingStatus.status}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-xs font-bold tabular">
                          7d Load: {trainingStatus.total7dTss} TSS (
                          {(trainingStatus.total7dMin / 60).toFixed(1)}h)
                        </span>
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 text-xs font-bold tabular">
                      Ramp Rate: {loadState.rampRate} TSS/wk
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {trainingStatus.desc}
                  </p>
                </div>
                <div className="glass-1 rounded-3xl p-5 text-xs space-y-3">
                  <h3 className="font-bold">Daily stress • last 7 days</h3>
                  {Array.from({ length: 7 }, (_, i) => {
                    const day = dayKey(i - 6),
                      tss = real
                        .filter((l) => l.dateLabel === day)
                        .reduce((n, l) => n + l.tss, 0);
                    return (
                      <div key={day} className="flex items-center gap-3">
                        <span>{day.slice(5)}</span>
                        <div className="flex-1 rounded bg-white/10">
                          <div
                            className="rounded h-2 bg-cyan-400"
                            style={{
                              width:
                                (tss / Math.max(trainingStatus.total7dTss, 1)) *
                                  100 +
                                "%",
                            }}
                          />
                        </div>
                        {tss}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* ROLLING 7-DAY WORKOUT LOG (EACH WITH INTERACTIVE RIGHT-AXIS WATTAGE GRAPH) */}
              <div className="glass-1 rounded-3xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-extrabold text-base">
                      {history
                        ? "All saved rides"
                        : "Rolling 7-Day Workout Log"}
                    </h3>
                    <p className="text-xs text-[#A1A7B8]">
                      Hover a block to see planned watts. FIT files auto-save to{" "}
                      <span className="text-slate-200 font-semibold">
                        {hardware.fitDir || "~/Documents/Aero Rides"}
                      </span>
                      .{" "}
                      <button
                        className="text-emerald-300 underline font-bold ml-1"
                        onClick={() =>
                          window.aero
                            ?.openRidesFolder?.()
                            .catch((e) => showToast(e.message))
                        }
                      >
                        Open folder
                      </button>
                    </p>
                  </div>
                  <span className="text-xs font-bold text-emerald-400 tabular">
                    {history ? logs.length : recentLogs.length} Sessions Logged
                  </span>
                </div>
                {logs.some((l) => l.queued) && (
                  <button
                    disabled={!!sending}
                    className="action text-amber-300"
                    onClick={async () => {
                      for (const l of logs.filter((l) => l.queued))
                        await exportRide(l, true);
                    }}
                  >
                    Retry queued uploads ({logs.filter((l) => l.queued).length})
                  </button>
                )}
                <div className="space-y-3">
                  {logs.length > recentLogs.length && (
                    <button
                      className="action"
                      onClick={() => setHistory(!history)}
                    >
                      {history ? "Last seven days" : "All saved rides"}
                    </button>
                  )}
                  {!history && !recentLogs.length && (
                    <p className="text-sm text-slate-400">
                      No rides recorded this week.
                    </p>
                  )}
                  {(history ? logs : recentLogs).map((log) => {
                    const w = findWorkout(WORKOUT_LIBRARY, log.workoutId) || { name: log.name, zone: 1, intervals: [] };
                    const z = ZONES[w.zone];
                    return (
                      <div
                        key={log.id}
                        className="rounded-2xl bg-black/35 border border-white/10 p-3.5 grid md:grid-cols-[1.2fr_1.5fr] gap-4 items-center"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-[#A1A7B8]">
                              {log.dateLabel}
                            </span>
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-extrabold"
                              style={{
                                backgroundColor: `${z.color}25`,
                                color: z.color,
                              }}
                            >
                              {z.short}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-200">
                              RPE {log.rpe}/10
                            </span>
                            {feltText(log) && (
                              <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-200">
                                {feltText(log)}
                              </span>
                            )}
                          </div>
                          <div className="font-extrabold text-sm text-white">
                            {w.name}
                          </div>
                          <div className="flex flex-wrap gap-3 text-xs text-[#A1A7B8] font-semibold tabular">
                            <span>{formatTime(log.seconds)}</span>
                            <span>{log.tss ?? "—"} TSS</span>
                            <span>{log.ifVal?.toFixed(2) ?? "—"} IF</span>
                            <span className="text-emerald-300">
                              Avg {log.avgWatts ?? "—"}W
                            </span>
                            <span>{rideKcal(log.avgWatts, log.seconds) ?? "—"} kcal</span>
                          </div>
                          <div className="flex flex-wrap gap-2 items-center text-xs">
                            <button
                              className="action"
                              disabled={!!sending}
                              onClick={() => exportRide(log, false, "sensors")}
                            >
                              Sensor CSV
                            </button>
                            <button
                              className="action"
                              disabled={!!sending}
                              onClick={() => exportRide(log, false, "erg")}
                            >
                              ERG report CSV
                            </button>
                            <button
                              className="action"
                              disabled={!!sending}
                              onClick={() => exportRide(log, false)}
                            >
                              Export TCX
                            </button>
                            <button
                              className="action"
                              disabled={!!sending}
                              onClick={() => exportRide(log, false, "fit")}
                            >
                              Export FIT
                            </button>
                            {!intervalsOn ? null : log.uploaded ? (
                              <span className="text-emerald-300">Uploaded</span>
                            ) : (
                              <button
                                className="action text-emerald-300"
                                disabled={!!sending}
                                onClick={() => exportRide(log, true)}
                              >
                                Upload to Intervals.icu
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="rounded-xl bg-black/45 border border-white/5 p-2">
                          <IntervalProfileChart
                            intervals={w.intervals}
                            ftp={log.ftp ?? profile.ftp}
                            height={68}
                            mode="compact"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 7-Zone Wattage & HR Table */}
              <div className="glass-1 rounded-3xl p-5 space-y-3">
                <h3 className="font-extrabold text-base">
                  7-Zone Power Table (FTP {profile.ftp}W)
                </h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 tabular">
                  {Object.values(ZONES).map((z) => {
                    const minW = Math.round((profile.ftp * z.pctMin) / 100);
                    const maxW =
                      z.id === 7
                        ? "MAX"
                        : `${Math.round((profile.ftp * z.pctMax) / 100)}W`;
                    return (
                      <div
                        key={z.id}
                        className="rounded-2xl bg-black/35 border border-white/10 p-3 flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: z.color }}
                          />
                          <div>
                            <div className="text-xs font-extrabold">
                              {z.short} • {z.name}
                            </div>
                            <div className="text-[10px] text-[#A1A7B8]">
                              % FTP • {z.pctMin}–{z.id === 7 ? "max" : z.pctMax}
                            </div>
                          </div>
                        </div>
                        <div className="text-xs font-extrabold text-white text-right">
                          {minW}–{maxW}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* MOBILE FLOATING BOTTOM GLASS DOCK */}
      {android ? (
        <NavBar active={activeTab} onSelect={openTab} connected={connectedSensorCount} />
      ) : (
      <nav className="md:hidden fixed bottom-3 left-3 right-3 z-40 glass-2 rounded-2xl p-1.5 flex items-center justify-around shadow-2xl border border-white/15">
        {[
          { id: "today", label: "Today", icon: Sparkles },
          { id: "planner", label: "Plan", icon: Flame },
          { id: "calendar", label: "Calendar", icon: CalendarIcon },
          { id: "library", label: "Library", icon: Library },
          { id: "devices", label: "Devices", icon: Bluetooth },
          { id: "profile", label: "Profile", icon: User },
          { id: "settings", label: "Settings", icon: Settings2 },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              data-pad-page={item.id}
              aria-current={active ? "page" : undefined}
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center py-1.5 px-1.5 rounded-xl transition ${active ? "bg-white/12 text-emerald-400" : "text-[#A1A7B8]"}`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-bold mt-0.5">{item.label}</span>
            </button>
          );
        })}
      </nav>
      )}

      {/* SCHEDULE TO CALENDAR MODAL */}
      {android && scheduleModalWorkout && (
        <ScheduleSheet
          workout={scheduleModalWorkout}
          today={today}
          first={scheduleDate}
          plans={plans}
          library={CALENDAR_LIBRARY}
          onClose={() => setScheduleModalWorkout(null)}
          onAdd={(key) => {
            scheduleOn(key, scheduleModalWorkout);
            setScheduleModalWorkout(null);
          }}
        />
      )}
      {!android && scheduleModalWorkout && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Schedule workout"
          className="modal fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="glass-2 rounded-3xl max-w-md w-full p-6 border border-white/20 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-base">
                Schedule "{scheduleModalWorkout.name}"
              </h3>
              <button
                onClick={() => setScheduleModalWorkout(null)}
                className="p-1.5 rounded-lg bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (
                  plans[scheduleDate] &&
                  plans[scheduleDate] !== scheduleModalWorkout.id &&
                  !confirm(
                    "Replace the workout scheduled for " + scheduleDate + "?",
                  )
                )
                  return;
                setPlans((old) => ({
                  ...old,
                  [scheduleDate]: scheduleModalWorkout.id,
                }));
                setScheduleModalWorkout(null);
                showToast("Scheduled for " + scheduleDate);
              }}
            >
              <input
                type="date"
                aria-label="Schedule date"
                className="field flex-1"
                required
                min={today}
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
              />
              <button className="action text-emerald-300">Save date</button>
            </form>
            <div className="grid grid-cols-4 gap-2">
              {calendarDays.map((d, idx) => (
                <button
                  key={d.day}
                  onClick={() => {
                    if (
                      plans[d.key] &&
                      plans[d.key] !== scheduleModalWorkout.id &&
                      !confirm(
                        "Replace the workout scheduled for " + d.date + "?",
                      )
                    )
                      return;
                    setPlans((old) => ({
                      ...old,
                      [d.key]: scheduleModalWorkout.id,
                    }));
                    showToast(`Scheduled on ${d.day} (${d.date})`, "success");
                    setScheduleModalWorkout(null);
                  }}
                  className="py-2.5 rounded-xl bg-white/5 hover:bg-emerald-400 hover:text-[#090B10] border border-white/10 text-xs font-extrabold transition"
                >
                  {d.day}
                  <div className="text-[10px] opacity-70">{d.date}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* POST-RIDE RPE SUMMARY MODAL */}
      {android && rpeSummary && (
        <RideCompleteSheet
          ride={rpeSummary}
          ramp={rpeSummary.workout.isRampTest && calculateRampTestResult(rpeSummary.samples, profile.ftpToMapRatio)}
          applyFtp={applyRampFtp}
          setApplyFtp={setApplyRampFtp}
          effort={selectedRpe}
          setEffort={setSelectedRpe}
          cause={failureCause}
          setCause={setFailureCause}
          saving={saving}
          uploads={!!intervalsApiKey && profile.autoUploadIntervals !== false}
          onSave={handleSaveRpe}
          onDiscard={discardRide}
        />
      )}
      {!android && rpeSummary && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ride complete"
          className="modal fixed inset-0 overflow-y-auto z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="glass-2 rounded-3xl max-w-md w-full p-6 border border-emerald-400/40 space-y-5 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-400/20 text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-xl font-extrabold">Ride complete</h3>
              <p className="text-xs text-[#A1A7B8] mt-1">
                {rpeSummary.workout.name}
              </p>
            </div>
            <div className="grid grid-cols-4 gap-2 tabular">
              <div className="rounded-xl bg-black/40 p-2.5">
                <div className="text-[10px] text-[#A1A7B8] uppercase font-bold">
                  Time
                </div>
                <div className="text-base font-extrabold">
                  {formatTime(rpeSummary.elapsedSec)}
                </div>
              </div>
              <div className="rounded-xl bg-black/40 p-2.5">
                <div className="text-[10px] text-[#A1A7B8] uppercase font-bold">
                  Avg Power
                </div>
                <div className="text-base font-extrabold text-emerald-400">
                  {rpeSummary.avgWatts ?? "—"}W
                </div>
              </div>
              <div className="rounded-xl bg-black/40 p-2.5">
                <div className="text-[10px] text-[#A1A7B8] uppercase font-bold">
                  TSS
                </div>
                <div className="text-base font-extrabold text-orange-400">
                  {rpeSummary.earnedTss ?? "—"}
                </div>
              </div>
              <div className="rounded-xl bg-black/40 p-2.5">
                <div className="text-[10px] text-[#A1A7B8] uppercase font-bold">
                  Calories
                </div>
                <div className="text-base font-extrabold">
                  {rideKcal(rpeSummary.avgWatts, rpeSummary.elapsedSec) ?? "—"}
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#A1A7B8]">
                How hard did that feel? (RPE {selectedRpe}/10)
              </div>
              <div className="flex justify-between gap-1">
                {[2, 4, 6, 8, 10].map((val) => (
                  <button
                    key={val}
                    onClick={() => setSelectedRpe(val)}
                    className={`flex-1 py-2 rounded-xl text-xs font-extrabold border ${
                      selectedRpe === val
                        ? "bg-emerald-400 text-[#090B10] border-emerald-300"
                        : "bg-white/5 border-white/10 text-slate-300"
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>
            {rpeSummary.workout.isRampTest &&
              (() => {
                const res = calculateRampTestResult(
                  rpeSummary.samples,
                  profile.ftpToMapRatio,
                );
                if (!res?.sufficientData) return <p>Ramp test incomplete. Your FTP will stay unchanged.</p>;
                return (
                  <div className="rounded-2xl bg-amber-500/15 border border-amber-400/40 p-3 text-left text-xs space-y-2">
                    <div className="font-extrabold text-amber-300">
                      Ramp Test Result • Peak 1-min MAP {res.mapWatts}W
                    </div>
                    <div className="text-slate-200 tabular">
                      Calculated FTP:{" "}
                      <b className="text-emerald-300 text-sm">
                        {res.calculatedFtp}W
                      </b>{" "}
                      ({Math.round(res.ratio * 100)}% MAP •{" "}
                      {(res.calculatedFtp / profile.weightKg).toFixed(2)} W/kg)
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer text-slate-200">
                      <input
                        type="checkbox"
                        checked={applyRampFtp}
                        onChange={(e) => setApplyRampFtp(e.target.checked)}
                      />
                      Update profile FTP to {res.calculatedFtp}W on save
                    </label>
                  </div>
                );
              })()}
            {!rpeSummary.workout.isRampTest && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-[#A1A7B8]">
                  Any outside factor affecting this ride? (Optional)
                </div>
                <div className="flex flex-wrap justify-center gap-1">
                  {[
                    ["", "None"],
                    ["sleep", "Sleep"],
                    ["nutrition", "Fueling"],
                    ["illness", "Illness"],
                    ["time", "Short Time"],
                    ["hardware", "Hardware"],
                  ].map(([code, lbl]) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setFailureCause(code)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                        failureCause === code
                          ? "bg-cyan-400/20 border-cyan-400 text-cyan-200"
                          : "bg-white/5 border-white/10 text-slate-400"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              onClick={handleSaveRpe}
              disabled={saving}
              className="w-full py-3.5 rounded-2xl bg-emerald-400 text-[#090B10] font-extrabold text-sm"
            >
              {intervalsApiKey && profile.autoUploadIntervals !== false
                ? "Save ride & sync to Intervals.icu"
                : "Save ride locally"}
            </button>
            <button
              className="text-slate-300 text-sm"
              disabled={saving}
              onClick={discardRide}
            >
              Discard ride
            </button>
          </div>
        </div>
      )}

      {android && sheet === "account" && <AccountSheet onClose={() => setSheet("")} />}
      {android && sheet === "intervals" && (
        <IntervalsSheet
          p={provider}
          on={intervalsOn}
          onSwitch={switchConnection("useIntervals")}
          sync={sync}
          syncing={syncing}
          syncMessage={syncMessage}
          onClose={() => setSheet("")}
        />
      )}
      {android && sheet === "coach" && (
        <CoachSheet p={provider} on={aiOn} onSwitch={switchConnection("useAi")} onClose={() => setSheet("")} />
      )}
      {android && <FileSheet notify={showToast} />}
      {asking && (
        <StartSurvey
          session={asking}
          coach={aiOn && provider.ready && provider}
          suggest={(query) => {
            const { primaryId } = findWorkouts(query);
            return WORKOUT_LIBRARY.find((w) => w.id === primaryId);
          }}
          // The FTP of a ramp test belongs to that test only.
          onStart={(feeling, changes) =>
            launch({ ...asking, ...(changes?.workout && { ftp: undefined }), ...changes, feeling })
          }
          onClose={() => setAsking(null)}
        />
      )}
      {archiveReady && !profile.welcomed && !pending && !rpeSummary && (
        <Welcome
          p={provider}
          profile={profile}
          newRider={newRider}
          setProfile={setProfile}
          syncing={syncing}
          trainer={rampReady}
          connect={async () => ((await sync(true)) ? "" : refused.current || "Could not connect. Try again.")}
          importedFtp={importedFtp}
          workouts={WORKOUT_LIBRARY.length}
          adding={adding}
          onDone={(test) => {
            setProfile((prev) => ({
              ...prev,
              useIntervals: prev.useIntervals !== false,
              useAi: prev.useAi !== false,
              welcomed: true,
            }));
            if (test) startRampTest();
          }}
        />
      )}

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div className={android ? "app-toast" : "fixed bottom-20 md:bottom-5 right-4 z-[60] glass-2 px-4 py-2.5 rounded-2xl text-xs font-bold text-white shadow-2xl border border-emerald-400/40"} role="status">
          {toast.msg}
        </div>
      )}
    </div>
  );
}

const PlanScreen = android ? MobilePlanner : Planner;

export default function App() {
  // A restored backup changes what the screens have loaded, so they start again.
  const [start, setStart] = useState({ id: 0, notice: "" });
  return (
    <ErrorBoundary>
      <AeroTrainerApp
        key={start.id}
        notice={start.notice}
        onRestore={(notice) => {
          reload();
          setStart((s) => ({ id: s.id + 1, notice }));
        }}
      />
    </ErrorBoundary>
  );
}
