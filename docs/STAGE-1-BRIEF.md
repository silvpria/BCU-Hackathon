# Care Home Monitoring — Stage 1

## Scenario

At a small care home, staff check on residents once an hour during the day. Once everyone has gone to bed, there are no scheduled checks until the next morning. Residents can press a call bell at any time if they need help.

To give staff more information between checks and overnight, the care home has introduced IoT devices. Each of its three residents wears a device that reports their location and possible falls. Sensors in each resident’s room report the state of the door, bed, kettle and pillbox.

The care home wants a web-based monitoring system that uses traffic-light indicators — green, amber and red — to help staff keep track of what is happening around the home.

## Your task

Design and build a working monitoring website for the care home. Connect it to the live device feed and use green, amber and red indicators to help staff monitor the home.

If you have not registered your receiving address, follow the instructions on the [participant setup page](https://bcu-coding-hackthon-2026.azurewebsites.net/participants).

## What to keep in your GitHub repository

Use your GitHub repository to record your work from the first commit. If you haven’t set it up yet, do that before you start building. Continue working in the same repository in Stage 2.

We’ll review your finished project directly in your GitHub repository. If it’s private, make sure [54sun](https://github.com/54sun) has collaborator access. Keep your finished website publicly accessible for at least one week after the competition.

### What goes in your repository

Include your full working project: the source code and the files you used to build it, including any project instructions or workflow files. Along with the project, make sure the repository contains these three things:

1. **README:** Include the public URL of your website and list the tools and model names you used. If your tools selected models automatically, note that and list the model names shown. Link two or three key decisions to the relevant chat, commit or test.
2. **AI agent conversations:** Export all project chats to `agent-sessions/`, including any available subagent chats. Remove tokens and credentials before pushing.
3. **Deployment package and instructions:** Include the package you used to deploy your website and explain how to deploy and run it. If your hosting service deploys directly from GitHub, include the deployment configuration and explain the setup in your instructions.

### Git history

Keep your full Git history in the repository. Start the key commit messages with the labels below. You can make extra commits between milestones.

| Start the commit message with | What to commit |
|---|---|
| `[Initial]` | Your starting files and initial instructions, before asking an AI agent to build the entry. |
| `[Milestone 1]`, `[Milestone 2]`, … | Each milestone, with a short description of what changed or what you checked. |
| `[Final]` | The finished project and all required submission files. |

Stage 2 will tell you which additional file to include in the same repository.

## Residents and their routines

| Resident | `residentId` | Assigned room | Wearable `deviceId` |
|---|---|---|---|
| Alice Morgan | `resident-01` | `A` | `wearable-01` |
| Daniel Reed | `resident-02` | `B` | `wearable-02` |
| Priya Shah | `resident-03` | `C` | `wearable-03` |

The care staff know the residents’ usual routines. The times below are local to the care home (UK time); timestamps in the device feed are in UTC.

| Resident | Usually gets up | Afternoon rest | Usually goes to bed | Scheduled medication times |
|---|---|---|---|---|
| Alice Morgan | Around 07:30 | Does not usually nap. | Around 21:30 | 07:45, 13:00 and 19:30 |
| Daniel Reed | Around 08:00 | Usually naps in his room from about 13:30 to 14:15. | Around 22:00 | 09:00, 12:30 and 19:00 |
| Priya Shah | Around 06:45 | Sometimes takes a short nap after lunch, around 14:00. | Around 21:00 | 08:00 and 20:00 |

These routines describe a typical day; residents may do things earlier, later or differently. The medication times are planned times. The pillbox sensor reports whether the box is open or closed. For this challenge, treat a pillbox opening as the resident taking their medication.

The care home's normal medication window is from 15 minutes before to 15 minutes after each scheduled time. Residents should take each scheduled dose no later than one hour after its scheduled time.

## Care home layout

The top-left corner of the floor is `(0, 0)`. `x` increases to the right and `y` increases downwards. One unit is 0.025 metres; the bottom-right corner is `(600, 330)`.

| Area | `locationId` | x min–max | y min–max |
|---|---|---:|---:|
| Room A | `A` | 0–200 | 0–120 |
| Room B | `B` | 200–400 | 0–120 |
| Room C | `C` | 400–600 | 0–120 |
| Corridor | `corridor` | 0–600 | 120–195 |
| Lounge | `lounge` | 0–600 | 195–330 |

| Opening | From `(x, y)` | To `(x, y)` |
|---|---|---|
| Room A to corridor | `(82, 120)` | `(118, 120)` |
| Room B to corridor | `(282, 120)` | `(318, 120)` |
| Room C to corridor | `(482, 120)` | `(518, 120)` |
| Corridor to lounge | `(276, 195)` | `(324, 195)` |
| Corridor to outside | `(600, 143)` | `(600, 179)` |

| Area | Object | x min–max | y min–max |
|---|---|---:|---:|
| A | Bed | 18–61 | 35–113 |
| A | Kettle counter | 139–183 | 47–74 |
| A | Chair | 151–171 | 82–101 |
| B | Bed | 343–386 | 35–113 |
| B | Kettle counter | 219–263 | 49–76 |
| B | Chair | 231–251 | 83–102 |
| C | Bed | 422–465 | 35–113 |
| C | Kettle counter | 535–579 | 88–115 |
| C | Chair | 548–568 | 41–60 |
| Lounge | Sofa | 55–160 | 244–274 |
| Lounge | TV | 80–134 | 303–315 |
| Lounge | Table | 485–563 | 237–283 |

## Live message format

The live feed sends one JSON device message per HTTP `POST` to your registered receiving address. Each device message has a `type` and a `time` (when it was sent). All timestamps are in UTC and end in `Z`.

Your receiving address also gets `heartbeat` messages to check the connection. They are not device data and are not part of the schema below.

The examples show individual messages. The [JSON Schema](#json-schema) lists the permitted values: `const` means one fixed value and `enum` lists the fixed choices. Use IDs exactly as listed in this brief, including case. Resident, location and device IDs identify different things. The feed still identifies wearables by `deviceId`; use the resident table to find who is wearing one.

### Device states and resident locations

| Device | IDs | `state` values |
|---|---|---|
| Pillbox | `A-pillbox`, `B-pillbox`, `C-pillbox` | `open`, `closed` |
| Kettle | `A-kettle`, `B-kettle`, `C-kettle` | `heating`, `idle` (not heating) |
| Room door | `A-door`, `B-door`, `C-door` | `open`, `closed` |
| Bed sensor | `A-bed`, `B-bed`, `C-bed` | `occupied`, `unoccupied` |

A wearable’s ID stays with the resident as they move around the care home. Its position uses `x` and `y` in the floor coordinates above. The prefix on a room device’s ID identifies its room.

**Every five seconds:** the feed sends a `state_snapshot` with the latest position reported by each resident’s wearable and the current state of each room device. These regular updates are sent even if a position or state has not changed.

```json
{
  "type": "state_snapshot",
  "time": "2026-12-10T10:00:05Z",
  "devices": [
    { "deviceId": "wearable-01", "position": { "x": 100, "y": 150 } },
    { "deviceId": "wearable-02", "position": { "x": 350, "y": 60 } },
    { "deviceId": "wearable-03", "position": { "x": 480, "y": 245 } },
    { "deviceId": "A-door", "state": "closed" },
    { "deviceId": "A-pillbox", "state": "closed" },
    { "deviceId": "A-kettle", "state": "idle" },
    { "deviceId": "A-bed", "state": "unoccupied" },
    { "deviceId": "B-door", "state": "closed" },
    { "deviceId": "B-pillbox", "state": "closed" },
    { "deviceId": "B-kettle", "state": "heating" },
    { "deviceId": "B-bed", "state": "occupied" },
    { "deviceId": "C-door", "state": "open" },
    { "deviceId": "C-pillbox", "state": "open" },
    { "deviceId": "C-kettle", "state": "idle" },
    { "deviceId": "C-bed", "state": "unoccupied" }
  ]
}
```

**When a room device changes state:** a `state_change` message is sent immediately with that device’s ID and new state. For example, when the Room B door opens, it reports `open`. State changes and scheduled snapshots are sent independently: if both are due at the same time, both are sent.

```json
{
  "type": "state_change",
  "time": "2026-12-10T10:00:07Z",
  "deviceId": "B-door",
  "state": "open"
}
```

### Possible fall

When a wearable reports a possible fall, the feed sends `fall_detected` twice: immediately and again about five seconds later. Both messages describe the same report: `deviceId`, `occurredAt` and `position` stay the same, while `time` records when each copy was sent. The report does not confirm that the resident fell.

`occurredAt` is when the device detected the possible fall. The `position` in this message belongs to that report: it is where the device reported the possible fall, even if the resident has moved by the time the message arrives. Regular position updates continue separately in the five-second snapshots.

```json
{
  "type": "fall_detected",
  "time": "2026-12-10T10:00:08Z",
  "deviceId": "wearable-01",
  "occurredAt": "2026-12-10T10:00:08Z",
  "position": { "x": 115, "y": 150 }
}
```

The second copy of that report:

```json
{
  "type": "fall_detected",
  "time": "2026-12-10T10:00:13Z",
  "deviceId": "wearable-01",
  "occurredAt": "2026-12-10T10:00:08Z",
  "position": { "x": 115, "y": 150 }
}
```

### JSON Schema

This JSON Schema describes one message. In a snapshot, `devices` is an array of readings. Each reading has a `deviceId` and either a room device’s `state` or a wearable’s `position`.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "oneOf": [
    {
      "type": "object",
      "properties": {
        "type": { "const": "state_snapshot" },
        "time": { "$ref": "#/$defs/utcTime" },
        "devices": {
          "type": "array",
          "items": {
            "oneOf": [
              { "$ref": "#/$defs/wearableReading" },
              { "$ref": "#/$defs/roomDeviceReading" }
            ]
          }
        }
      },
      "required": ["type", "time", "devices"],
      "additionalProperties": false
    },
    {
      "type": "object",
      "properties": {
        "type": { "const": "state_change" },
        "time": { "$ref": "#/$defs/utcTime" },
        "deviceId": { "type": "string" },
        "state": { "type": "string" }
      },
      "required": ["type", "time", "deviceId", "state"],
      "additionalProperties": false,
      "$ref": "#/$defs/roomDeviceState"
    },
    {
      "type": "object",
      "properties": {
        "type": { "const": "fall_detected" },
        "time": { "$ref": "#/$defs/utcTime" },
        "deviceId": { "$ref": "#/$defs/wearableId" },
        "occurredAt": { "$ref": "#/$defs/utcTime" },
        "position": { "$ref": "#/$defs/position" }
      },
      "required": ["type", "time", "deviceId", "occurredAt", "position"],
      "additionalProperties": false
    }
  ],
  "$defs": {
    "utcTime": { "type": "string", "format": "date-time", "pattern": "Z$" },
    "wearableId": { "enum": ["wearable-01", "wearable-02", "wearable-03"] },
    "position": {
      "type": "object",
      "properties": { "x": { "type": "number" }, "y": { "type": "number" } },
      "required": ["x", "y"],
      "additionalProperties": false
    },
    "wearableReading": {
      "type": "object",
      "properties": {
        "deviceId": { "$ref": "#/$defs/wearableId" },
        "position": { "$ref": "#/$defs/position" }
      },
      "required": ["deviceId", "position"],
      "additionalProperties": false
    },
    "roomDeviceReading": {
      "type": "object",
      "properties": {
        "deviceId": { "type": "string" },
        "state": { "type": "string" }
      },
      "required": ["deviceId", "state"],
      "additionalProperties": false,
      "$ref": "#/$defs/roomDeviceState"
    },
    "roomDeviceState": {
      "oneOf": [
        {
          "properties": {
            "deviceId": { "enum": ["A-door", "B-door", "C-door", "A-pillbox", "B-pillbox", "C-pillbox"] },
            "state": { "enum": ["open", "closed"] }
          }
        },
        {
          "properties": {
            "deviceId": { "enum": ["A-kettle", "B-kettle", "C-kettle"] },
            "state": { "enum": ["heating", "idle"] }
          }
        },
        {
          "properties": {
            "deviceId": { "enum": ["A-bed", "B-bed", "C-bed"] },
            "state": { "enum": ["occupied", "unoccupied"] }
          }
        }
      ]
    }
  }
}
```
