// In-app replacement for the desktop's local HTTP service (aero.py api()).
// Same operation names and response shapes, so the screens stay unchanged.
import { Refusal, type Trainer } from "./trainer.ts";

const LATER = "Not available in the Android preview yet";

const title = (op: string) =>
  op.replace(/(^|[^a-z])([a-z])/g, (_, before, c) => before + c.toUpperCase());

export function createService(
  trainer: Trainer,
  record: (body: Record<string, any>) => unknown,
  intervals: (op: string, body: Record<string, any>) => Promise<unknown>,
) {
  async function handle(op: string, body: Record<string, any>) {
    switch (op) {
      case "status":
        break;
      case "scan":
        return trainer.scan(body.protocol ?? "ble");
      case "connect":
        await trainer.connect(body.kind, body.address);
        break;
      case "connect-zwift":
        return { ...trainer.status(), linked: [], fitDir: "" };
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
        return { rows: [] };
      case "import-files":
        if (body.files?.length || body.remove)
          throw new Refusal("Importing workout files is " + LATER.toLowerCase());
        return { rows: [], added: 0, skipped: [] };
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
