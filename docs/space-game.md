# Aero Space

Aero with a space game on top. Riding pays for a spaceship and flies it to Alpha Centauri. It lives on the branch `space` and nowhere else.

## A separate app

- `space` gets the changes of `main` with `git merge origin/main`. **It never goes back into `main`, and never to another repository.** The game is in `space/`. Everything outside it is changed as little as possible, so merging stays easy.
- On Android it's its own app, `app.aero.space`, and installs beside Aero. Sign in to the same account in both, and both have your rides and plan. The game's own data is in the account too. Aero ignores it.
- Don't publish a release or a version tag from this branch. `android.yml` builds `Aero-Space.apk` after every push.
- On a computer the branch has only the new data, and no game screens yet.

## The rules

| What you do | What it pays |
| --- | --- |
| A minute in zones 1 and 2 | 2 fuel |
| A minute in zone 3 or higher | 3 alloy |
| A planned ride, finished | Crystal. All of a week's rides together pay 70. |
| All planned rides of a week | 150 fuel, 40 alloy and 30 crystal |
| Reaching a stop | Alloy and crystal |

Fuel flies the ship. A ride's fuel burns evenly for seven days, so the ship also flies on rest days. Alloy and crystal build parts. When a ship has all six parts, the next ship opens.

The training plan comes first, so the rules follow it:

- **Harder never pays more.** Zone 3 and zone 6 pay the same. There's no reason to ride above the workout.
- **More never pays crystal.** Rides beyond the plan give fuel and alloy, and nothing else.
- **Easy weeks and the taper pay the full bonus.** The bonus is for doing what the plan says.
- **Rest costs nothing.** Nothing decays or runs out. Without rides the ship waits.
- **The same workout pays every rider the same.** Zones come from the rider's own FTP.
- Without a plan, three finished workouts are a full week. Finished means 90% of the time.

Two years of simulated plans gave these times: the first part after 5 to 10 days, the first ship after 3 to 6 weeks, and the end of the trip after about a year with 3 to 5 hours a week.

## The parts

| Part | What it does, for each ship that has it |
| --- | --- |
| Engine | Fly 10% further per ride |
| Tanks | 10% more fuel from rides |
| Power | 10% more alloy from rides |
| Habitat | Full weeks pay 15% more |
| Shield | Miss one ride, and keep 25% of the bonus |
| Comms | 15 alloy and 5 crystal in every week with a ride |

## How it's built

- `space/rules.mjs` has all rules and no screens. `tests/space.test.mjs` tests them.
- The game is a log book: `ride-<id>`, `week-<Monday>`, `crate-<Monday>`, `stop-<name>` and `part-<ship>-<part>`. Entries are only added, and what you have is their sum. That's why two devices can both add some without a connection.
- What a ride paid stays, also when the FTP, the plan or the ship changes later.
- `space/useSpace.js` pays every ride that isn't in the book yet, from its recording. That includes rides from other devices, and rides from the two weeks before the game was installed.
- The book is the setting `space`. It's in backups, and in the account as items of the kind `space`.
- The drawings are in `space/art`. `Art.jsx` knows where each one is on the sheet.

## The look

The phone app is black, blue and red on this branch only. The desktop app keeps its own look.

- `space/look.css` has nearly all of it. It loads after `styles.css` and changes colors, type and corners, not the layout, so updates from `main` still fit.
- `space/colors.js` sets the colors of zones and plan phases. `space/look.jsx` has the icons, the steps of a setup, and the colors of the ride screen.
- Red is the main action and the current tab. Blue is what's selected. Blue text can be tapped.
- Inter is for headings and buttons, Public Sans for text, DM Mono for numbers. Jersey 10 is only for the game.
