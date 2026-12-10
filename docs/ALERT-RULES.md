# Traffic-light rules, staff actions and the report

The live feed and the replays use the same code. [`src/lib/rules.ts`](../src/lib/rules.ts) decides the alerts and actions. [`src/lib/engine.ts`](../src/lib/engine.ts) turns them into staff messages. The thresholds live in [`src/lib/config.ts`](../src/lib/config.ts) (`THRESHOLDS`). The tests are in [`tests/`](../tests/).

## Indicators (alert targets)

There are six indicators:
- **Residents** (`resident-01`, `resident-02`, `resident-03`): problems with the person (falls, medication, where they are, night-time, their wearable).
- **Rooms** (`A`, `B`, `C`): problems with the devices in the room (kettle, door, bed sensor).

Keeping these separate means a kettle left on in Room C doesn't make Priya herself look unwell. Each indicator shows the **worst** of its active alerts; with none it is green.

In the report, every indicator's first colour is recorded once, as soon as device data arrives. After that, only changes are recorded.

## Rules

| Situation | Indicator | Amber | Red | Staff action (issued once, when it first applies) | Clears when |
|---|---|---|---|---|---|
| **Possible fall** (`fall_detected`, the two copies count as one) | resident | Once the wearable shows the resident has moved more than 50 units from the fall position, and 5 min have passed | Immediately | `check_on_resident` with `locationId` = where the fall was reported | Staff acknowledge, or the resident has moved away and 30 min have passed |
| **Medication overdue** | resident | 15 min after the scheduled time, pillbox not opened | – | `remind_resident_to_take_medication` | Pillbox opened |
| **Medication missed** | resident | – | 60 min after the scheduled time (the brief's limit) | `check_on_resident` with `locationId` = the resident's current location | Pillbox opened, staff acknowledge, or the next dose's window opens (midnight after the last dose) |
| **Dose taken after the 1-hour limit** | resident | For 60 min after the late opening | – | – | After 60 min, or staff acknowledge |
| **Pillbox opened when no dose is due** | resident | For 60 min | – | `check_device` on `X-pillbox` | After 60 min, or staff acknowledge |
| **Out of bed during the night** | resident | As soon as the bed is empty at night | After 20 min | `check_on_resident` with `locationId` = where they are (issued at red) | Back in bed, or night ends |
| **Left the building** | resident | – | Position outside the floor plan | `check_on_resident` with `locationId` = `corridor` (the outside door) | Back inside |
| **By the outside door** | resident | Daytime | Night | Night only: `check_on_resident` with `locationId` = `corridor` | Moves away |
| **In another resident's room** | resident | Daytime | Night | Night only: `check_on_resident` with `locationId` = that room | Leaves the room |
| **Not up in the morning** | resident | Still in bed 1 h after usual rising time (until midday) | – | `check_on_resident` with `locationId` = their room | Gets up |
| **Wearable not reporting** | resident | 30 s with no position | 2 min with no position | `check_device` on the wearable (issued at red) | Position arrives |
| **Kettle left on** | room | Heating for 5+ min | Heating for 10+ min | `check_device` on `X-kettle` (issued at amber) | Kettle idle |
| **Kettle on, resident out of the room** | room | Heating 1+ min while the resident is elsewhere | – | – (a short boil is normal) | Kettle idle, or the resident returns |
| **Room door open overnight** | room | Open 10+ min at night | – | `check_device` on `X-door` | Door closed |
| **Bed occupied, resident elsewhere** | room | 2+ min (someone else in the bed, or a sensor fault) | – | `check_device` on `X-bed` | Mismatch ends |
| **Feed quiet** (whole system) | header banner | No device data for 20 s | No device data for 60 s | – (not a resident or place, so not in the report) | Data arrives |

## Definitions and decisions

- **Night** for each resident runs from 1 hour after their usual bedtime until 30 minutes before their usual rising time. For example, Alice's night is 22:30–07:00, Daniel's is 23:00–07:30 and Priya's is 22:00–06:15. This allows for the brief's point that residents "may do things earlier, later or differently".
- **Naps:** Daniel's usual 13:30–14:15 nap and Priya's occasional 14:00 nap are labelled "usual nap time" and never raise an alert.
- **Medication matching:** each pillbox opening (`closed → open`) is matched to the nearest untaken dose, from 1 h before to 2 h after its scheduled time. A second opening in the same window is treated as normal fiddling, not a second dose.
- **Doses we couldn't have seen:** if monitoring started after a dose's window opened, the dose shows grey ("before monitoring started") and never raises an alert. This also covers a replay file that starts late in the day.
- **Unattended means nobody acknowledges.** Stage 2 asks for monitoring with no one at the screen, and the replays have no staff at all. So every alert has an end condition that doesn't need a click:
  - A missed dose stops being red when the next dose is due.
  - A fall eases off only if the wearable shows the resident moving normally again. If they don't move, it stays red.
- **Actions are issued once per alert episode.** An "episode" lasts until the alert clears; if the same problem comes back later, that is a new episode with a new action. Several actions only appear when an alert reaches red (night out of bed, wearable not reporting). That way staff aren't sent running for something that normally sorts itself out within minutes.
- **`locationId`** is always a Stage 1 location ID. "Outside the building" maps to `corridor`, because that's where the outside door is.
- **Time:** all rules run on the feed's own clock (`time`, UTC), converted to UK time with `Europe/London`, so BST is handled. In a replay, the clock is the file's times. Between messages it steps in 5-second ticks, so time-based rules fire at the right simulated moment.
- **Out-of-order messages:** a reading older than the newest one already applied to a device is ignored, so a late snapshot can't undo a `state_change`.
- **Acknowledging on the website:**
  - For events (falls, missed or unexpected medication), acknowledging resolves the alert.
  - For ongoing situations (out of bed, kettle on), acknowledging only marks the alert as seen. The colour stays until the situation itself changes.
- **Colour is never the only signal:** every light also has an icon and words.
