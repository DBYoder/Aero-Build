// What a new profile meets on its first start, for the tests of the desktop app.

/** Aero downloads its workout library by itself. Tests don't need 4,000 workouts. */
export async function noDownloads(app) {
  const seen = { imports: 0 };
  await app.context().route("**/api/import", (route) => {
    seen.imports++;
    return route.fulfill({ json: { rows: [] } });
  });
  return seen;
}

/** The setup covers the app. This rider skips all of it. */
export async function skipSetup(w) {
  const setup = w.getByRole("dialog", { name: "Set up Aero" });
  for (const name of ["No thanks", "No thanks", "Later", "Take a ramp test", "No thanks", "No thanks", "Later"])
    await setup.getByRole("button", { name, exact: true }).click();
  await setup.waitFor({ state: "detached" });
}
