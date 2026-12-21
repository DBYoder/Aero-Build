# Aero 0.4.8 sensor and trainer checks

Use **Workout Library → Workout source → Trainer tests**. Start with Trainer Check 15. The 30 and 45 minute versions extend the same first 13 minutes. Each has a two-minute cooldown. These are repeatable equipment checks, with no all-out sprints or FTP recalculation. The files in [workouts](../workouts) are for importing elsewhere. Aero already includes them.

| Workout | Additional work | Peak | Estimated IF | Estimated TSS |
|---|---|---:|---:|---:|
| [15 minutes](../workouts/TEST-ERG-0015.zwo) | Four-minute warmup, 75% baseline, three 30s steps at 105% with 30s at 55%, then 82% hold and recovery | 105% | 0.71 | 13 |
| [30 minutes](../workouts/TEST-ERG-0030.zwo) | Two 3 min holds at 85% with 90s recovery, three 15s steps at 110% with 45s recovery, 3 min at 70% | 110% | 0.73 | 27 |
| [45 minutes](../workouts/TEST-ERG-0045.zwo) | Six minutes at 78% with 80/90/80 rpm cues, 2 min recovery, four 45s changes from 92% to 62%, easy reset | 110% | 0.74 | 41 |

Percentages are relative to rider FTP. Stay seated at a comfortable cadence, use one gear and avoid surging into each change. The 85 rpm cue is a reference. Reduce intensity or stop if needed and note any changes. Run the comparisons on separate occasions if fatigue would distort them.

## Comparing crank, pedal and trainer power

Assign the trainer to Trainer, the crank to Power meter A and the pedals to Power meter B. Check both names before each test, especially after connecting in a different order. Each active second records the latest readings and power sample ages. Connect each physical meter once, even if the same device appears over both Bluetooth and ANT+. Use separate slots for separate meters.

For the baseline, choose ERG and trainer power. For a second pass, keep ERG and choose the crank for power. This changes the main recording, while the same workout targets still go directly to the trainer. For feedback, select the intended meter and choose **Use this meter for PowerMatch**. Keep cadence pinned. PowerMatch requires agreement between the two halves of its review window before changing resistance. The display average resets after a pause or target change.

Use **Sensor CSV** from ride history. Compare the same seconds across all meters. The primary source keys power, powerB and powerC correspond to A, B and C. Empty readings mean unavailable. Check the age columns before interpreting repeated values. Examine the first six seconds after each change separately from the steady effort. The trainer command is in watts for ERG and PowerMatch. Other modes use the selected level or leave it blank. Older rides only contain the channels originally saved.

The [Wahoo ERG smoothing setting](https://support.wahoofitness.com/hc/en-us/articles/28408412793490-Trainer-control-modes-for-KICKR-CORE-SNAP-or-BIKE-in-the-Wahoo-app) affects reported power. For an independent comparison, record the setting and try a baseline with smoothing disabled. The trainer’s own reported power cannot by itself establish that the rider held the target.

## Pairing and replacement

1. Wake the crank, trainer and strap. Scan in **Devices & Plex**. Connect the trainer, power meter and heart rate roles. Select the meter for cadence. Confirm the source names and live readings. An explicit source should leave a gap if it disappears. Only Automatic is allowed to change providers.
2. Repeat with a head unit recording by ANT+ and no second resistance controller. [4iiii pairing guidance](https://4iiii.zendesk.com/hc/en-us/articles/5230176563348-TROUBLESHOOTING-I-am-having-trouble-connecting-pairing-my-power-meter-through-ANT-or-Bluetooth) identifies a single Bluetooth client limit. Its [PRECISION 3+ guide](https://4iiii.com/blog/precision-3-plus-complete-guide/) describes multi-receiver ANT+. Check the strap model separately. [Bleak](https://bleak.readthedocs.io/en/latest/api/client.html) notes that concurrent scanning and radio capacity vary by adapter.
3. Open Quick settings with Q or View. Check that the timer stops and trainer control releases. Scan, replace the strap and confirm a fresh reading. Try an unavailable BLE replacement and confirm the previous working assignment remains. Stay paused until Play. Check that removing required power pauses control and reconnecting does not restart it.
4. Repeat with BLE trainer and ANT+ sensors. Compare with BLE-only. Record adapter model, OS, firmware, link type, role, wake order, time to first data and failures. Avoid real identifiers in shared bug reports.

The role selectors draw on [Zwift’s separate device roles](https://support.zwift.com/en_us/connecting-your-devices-for-cycling-HJIFDrw5S), [TrainerDay’s per-reading assignments](https://home.trainerday.com/help/connect-your-trainer/choose-device-for-each-data) and [Wahoo SYSTM’s cadence selection](https://support.wahoofitness.com/hc/en-us/articles/4402702687378-Connecting-Bluetooth-Sensors). [TrainerRoad’s device details](https://support.trainerroad.com/hc/trainerroad-support/articles/360023678392-how-to-pair-your-devices) informed the separation of device connections from measurement choices.

## Compare resistance modes

Use the same Trainer Check variant, FTP, intensity, chainring, rear cog, bike, meter zero procedure, trainer warmup and reporting settings for all runs. Record firmware and any ERG smoothing. Keep both watt streams connected. Hold cadence source constant at the meter.

| Run | Control | Recorded watts | Question |
|---|---|---|---|
| A | KICKR ERG | Trainer | How quickly does the baseline settle? |
| B | KICKR ERG | Meter | How different is the recorded signal with unchanged control? |
| C | PowerMatch | Meter | Do sustained errors improve without oscillating commands? |

Repeat in reverse order to check for order effects. Compare identical windows. Keep the raw series. For each transition, inspect peak overshoot, undershoot and time to stay within 5% for five consecutive seconds. Record failures to settle. For holds, skip the first 15 seconds and calculate signed bias, mean absolute error, 95th percentile absolute error and command changes per minute. Count gaps, zeroes and cadence disruptions separately. Compare meter readings in B and C. Trainer reporting alone cannot establish resistance quality. Ask the rider to rate surging and perceived effort.

The common block adapts [GPLama’s mix of steady work and transitions](https://www.youtube.com/watch?v=6gTVnpM4Rec) and [DC Rainmaker’s repeated 30/30 test](https://www.trainerroad.com/forum/t/new-wahoo-kickr-trainer-v6-2022/75979/40). [DesFit’s KICKR Bike review](https://www.youtube.com/watch?v=TZsxdppuFUs) motivates a separate ride-feel assessment. The specific targets are Aero’s. [Wahoo’s ERG check](https://support.wahoofitness.com/hc/en-us/articles/37485013874450-ERG-Test-Troubleshooting) and a [systematic review of cycling power meter validation](https://pmc.ncbi.nlm.nih.gov/articles/PMC8749704/) support checking cadence, power range and repeatability. No laboratory reference was used.

## Engineering notes

- **Discovery** uses current advertisements and OS-connected devices. GATT setup and discovery are serialized while established sensor subscriptions remain independent. A fresh scan replaces the list. A failed manual BLE connection can wait for a retry. Disconnect cancels the assignment.
- **Control** keeps the trainer’s inner ERG loop. [TrainerRoad’s PowerMatch guidance](https://support.trainerroad.com/hc/trainerroad-support/articles/204631294-powermatch-using-power-meters-with-smart-trainers) describes the sensitivity tradeoff. Aero waits seven seconds after changes, requires ten fresh pairs spanning at least nine seconds, checks median difference and scatter, and rejects large timing skew or unsettled trainer readings. Offset changes are capped at 2 W per eight-second review and 8% or 20 W overall, whichever is smaller. These are provisional engineering bounds. The learned offset is stored as a fraction of the target and applied with each new target, after coasting and after a pause. Short intervals and ramp steps therefore use the correction learned in longer steady segments. A different trainer, meter or meter slot starts from zero. `python tests/powermatch_sim.py --ref main` compares versions in a closed-loop simulation. It is not hardware evidence. Test with and without trainer smoothing.
- **Local evidence** lives in the eighth element of each new recorded sample. It includes command, controller phase, mode, both power streams, ages and power/cadence roles. The sixth element is the planned target for the completed second. Old rides have no simultaneous stream record. FIT and TCX retain the selected readings. Diagnostics omit raw measurements.
- **Workout family** uses permanent TEST-ERG identifiers, methodology revision 1, complete modules and exact second counts. Levels 2, 2.5 and 3 are provisional. Built-ins are excluded from plan selection, coach recommendations and progression changes. Regenerate ZWO with `node workouts/export.mjs`. Tests compare interval sequences, recovery, duration and importability.
- **Release gate for wider use** requires real BLE reconnection, verified cadence routing and repeated A/B/C ride comparisons. Simulated radio and controller tests cannot certify this hardware combination.
