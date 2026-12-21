// In-app replacement for the desktop's local HTTP service (aero.py api()).
// Same operation names and response shapes, so the screens stay unchanged.
import type { Blocker } from "./pairing.ts";
import { Refusal, type Trainer } from "./trainer.ts";

const LATER = "Not available in the Android preview yet";

const title = (op: string) =>
  op.replace(/(^|[^a-z])([a-z])/g, (_, before, c) => before + c.toUpperCase());

export function createService(
  trainer: Trainer,
  {
    record,
    intervals,
    catalog,
    pairing,
  }: {
    record: (body: Record<string, any>) => Promise<unknown>;
    intervals: (op: string, body: Record<string, any>) => Promise<unknown>;
    catalog: (op: string, body: Record<string, any>) => Promise<unknown>;
    pairing: (fix?: Blocker) => Promise<{ blocker: Blocker }>;
  },
) {
  let blocked = false;

  /** The left half of a Zwift Ride reports the buttons of both sides. */
  async function linkLeftHalf(right: string) {
    const { listing, wanted } = trainer;
    if (listing[right]?.zwiftKind !== "rideRight") return;
    const left = Object.keys(listing).find((a) => listing[a].zwiftKind === "rideLeft");
    if (left && wanted.playLeft !== left)
      await trainer.connect("playLeft", left).catch(() => {});
  }

  async function handle(op: string, body: Record<string, any>) {
    switch (op) {
      case "status":
        break;
      case "scan":
        return trainer.scan(body.protocol ?? "ble");
      case "connect":
        await trainer.connect(body.kind, body.address);
        if (body.kind === "playRight") await linkLeftHalf(body.address);
        break;
      case "connect-zwift": {
        const linked = await trainer.linkZwift();
        return { ...trainer.status(), linked, fitDir: "" };
      }
      case "bluetooth": {
        const phone = await pairing(body.fix);
        // Don't let waiting sensors sit out the pause between two retries.
        if (blocked && !phone.blocker) trainer.nextRetry = {};
        blocked = phone.blocker !== "";
        return phone;
      }
      case "route":
        trainer.configure(body);
        break;
      case "control": {
        const powerFrame = await trainer.control(body.owner, body.watts, {
          start: body.start === true,
          motion: body.motion,
        });
        return { ...trainer.status(), powerFrame, fitDir: "" };
      }
      case "record":
        return record(body);
      case "library":
      case "import":
      case "import-files":
        return catalog(op, body);
      case "athlete":
      case "wellness":
      case "upload":
      case "activities":
        return intervals(op, body);
      case "fit":
      case "coach":
        throw new Refusal(LATER);
      default:
        throw new Refusal("Unknown operation");
    }
    return { ...trainer.status(), fitDir: "" };
  }

  return {
    async call(op: string, body: Record<string, any> = {}) {
      try {
        return await handle(op, body);
      } catch (e) {
        const err = e as Error;
        if (err.name === "TimeoutError")
          throw Error("Connection timed out. Check device or network.");
        throw Error(`${title(op)} • ${err instanceof Refusal ? err.message : err.name}`);
      }
    },
  };
}
