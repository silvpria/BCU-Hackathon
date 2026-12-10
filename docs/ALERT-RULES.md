# Traffic-light rules

Each resident gets the **worst** colour among their active alerts. Green means nothing needs attention.
The code is in [`src/lib/rules.ts`](../src/lib/rules.ts), the numbers are in [`src/lib/config.ts`](../src/lib/config.ts) (`THRESHOLDS`), and the tests are in [`tests/rules.test.ts`](../tests/rules.test.ts).

| Situation | Amber | Red | Clears when |
|---|---|---|---|
| **Possible fall** (`fall_detected`) | – | Immediately | A member of staff acknowledges it |
| **Medication** | Not taken 15 min after the scheduled time (outside the normal window) · taken early (>15 min before) or late (15–60 min after) is recorded amber on the timeline · pillbox opened when no dose is due | Not taken 60 min after the scheduled time (the brief's limit) · taken after the 1-hour limit (shown red on the timeline, amber alert for a nurse to check) | Dose taken, or staff acknowledge |
| **Out of bed during the night** | As soon as the bed is empty at night | Empty for 20 min or more | Back in bed, or night ends |
| **Left the building** | – | Wearable position outside the floor plan | Back inside |
| **By the outside door** | During the day | During the night | Moves away |
| **In another resident's room** | During the day | During the night | Leaves the room |
| **Kettle** | Heating 5+ min, or heating for 1+ min while the resident is out of their room | Heating 10+ min | Kettle idle |
| **Room door open overnight** | Open 10+ min at night | – | Door closed |
| **Not up in the morning** | Still in bed 1 h after usual rising time (until midday) | – | Gets up |
| **Bed occupied, resident elsewhere** | 2+ min (someone else in the bed, or a sensor fault) | – | Mismatch ends |
| **Wearable not reporting** | No position for 30 s | No position for 2 min | Position arrives |
| **Feed quiet** (whole home) | No device data for 20 s | No device data for 60 s | Data arrives |

## Definitions and decisions

- **Night** for each resident runs from 1 hour after their usual bedtime until 30 minutes before their usual rising time. This allows for the brief's point that residents "may do things earlier, later or differently" before raising an alert. For example, Alice's night is 22:30–07:00, Daniel's is 23:00–07:30 and Priya's is 22:00–06:15.
- **Naps:** Daniel's usual 13:30–14:15 nap and Priya's occasional 14:00 nap are labelled "usual nap time" and never raise an alert.
- **Medication matching:** each pillbox opening (`closed → open`) is matched to the nearest untaken dose, from 1 h before to 2 h after its scheduled time. A second opening in the same window is treated as normal fiddling, not a second dose. Openings outside every window raise the "no dose was due" alert.
- **Doses we couldn't have seen:** if monitoring started after a dose's window opened, the dose shows grey ("before monitoring started") and never turns red. This stops a server restart from making everyone's morning dose look missed.
- **Time:** all rules run on the feed's own clock (the `time` field in UTC), converted to UK local time with `Europe/London`, so BST is handled. Between messages, that clock moves on in step with the server clock. Whether the feed itself has gone quiet is judged on the server clock.
- **Duplicate falls:** the two copies of a fall report share the same `deviceId` and `occurredAt`, so they count as one fall. The fall's own `position` is shown, not the resident's current position.
- **Out-of-order messages:** a reading older than the newest one already applied to a device is ignored, so a late snapshot can't undo a `state_change`.
- **Acknowledging:** for events (falls, missed or unexpected medication), acknowledging resolves the alert. For conditions (e.g. out of bed), acknowledging only marks the alert as seen. The colour stays until the situation itself changes, so staff can't hide a live problem.
- **Colour is never the only signal:** every light also has an icon and words, for colour-blind staff.
