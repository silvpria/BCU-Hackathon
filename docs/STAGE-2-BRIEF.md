# Care Home Monitoring — Stage 2

## Why the care home wants this change

Your Stage 1 website helps staff monitor the care home when they look at it. But staff may be helping a resident elsewhere when something needs their attention. The care home wants the system to generate staff messages automatically. In the future, those messages could reach staff on their phones without anyone having to keep the website open.

## Your task

Extend your Stage 1 website with **both** of the following features:

1. **Unattended monitoring.** Process incoming device signals and generate staff messages even when no one is viewing the website. Make the messages visible on the website: an `alert` is shown through the colour indicator for a resident or place, and an `action` tells staff what the system is asking them to do.
2. **Historical replay and reporting.** Let a user upload a file of past device messages to the website. Process the file automatically using the same monitoring logic as for the live feed. Instead of displaying the replay as live activity, record the alerts and actions it generates, with their simulated times, in a downloadable JSON report. We will use that report to evaluate how your unattended monitoring behaves over time.

Use the [result format](#result-format) for the report. It defines which values you can output; it does not prescribe when to generate an alert or action.

**Keep the Stage 1 live feed and website working. For this challenge, the website is the only place staff need to see the live messages. No delivery to phones or other devices is required.**

## Replay both days and submit both reports

The organizers will provide two days of test data, one file per day. Run a separate replay for each day and submit both reports.

1. Download both daily test files.
2. Upload the Day 1 file to **your own website** using the upload control you build. Let the website process the whole file automatically, then download the report and save it as `results-day-1.json`.
3. Repeat with the Day 2 file in a separate run and save its report as `results-day-2.json`.
4. Commit and push both reports to the same GitHub repository you used for Stage 1.

Each daily file is one JSON array of [Stage 1 messages](STAGE-1-BRIEF.md#live-message-format), in the order the website should receive them. The residents, routines and devices are the same as in Stage 1. Read the file in order and use the messages’ `time` values to advance simulated time rather than waiting in real time. At each point, base your decisions only on messages already processed. Start every test run with fresh monitoring state, separate from the live feed.

Before the competition ends, open your repository on GitHub and check that it contains your finished project, the [files listed in Stage 1](STAGE-1-BRIEF.md#what-goes-in-your-repository), and both reports: `results-day-1.json` and `results-day-2.json`. If your repository is private, make sure [54sun](https://github.com/54sun) has collaborator access.

## Result format

Each report is one JSON array of `alert` and `action` records in simulated time order. Use `time` for the simulated time when your system generated the alert or action, in the same UTC format as Stage 1. Records with the same `time` can appear in either order.

When your system first sets a colour for a target, record it, and then record only changes for that target. You do not have to initialise every resident or place to green. Record each action when generated. Do not include routine location updates from your website. If the system produces no records, return `[]`.

Use the values exactly as specified. In the schema, `const` means one fixed value and `enum` lists the fixed choices. The schema checks the structure and fixed choices. **Also check each ID against the [Stage 1 brief](STAGE-1-BRIEF.md)** and use the kind of ID required in the table. IDs are case-sensitive. A resident’s name or wearable ID cannot stand in for their resident ID.

| `type` | `action` | Meaning | `targetId` | `locationId` |
|---|---|---|---|---|
| `alert` | Omit. | Report the indicator colour for a resident or place. | Resident ID or location ID | Omit. |
| `action` | `check_on_resident` | Ask staff to go and check on a resident. | Resident ID | Optional. Give a Stage 1 location ID if the system knows where staff should go. This need not be the resident’s assigned room. |
| `action` | `remind_resident_to_take_medication` | Ask staff to remind a resident to take their medication. | Resident ID | Omit. |
| `action` | `check_device` | Ask staff to check a device or the item it monitors. | Device ID (wearables are devices too) | Omit. |

### JSON Schema

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "array",
  "items": {
    "type": "object",
    "properties": {
      "time": { "type": "string", "format": "date-time", "pattern": "Z$" },
      "type": { "enum": ["alert", "action"] },
      "targetId": { "type": "string", "minLength": 1 },
      "color": { "enum": ["green", "amber", "red"] },
      "action": {
        "enum": [
          "check_on_resident",
          "remind_resident_to_take_medication",
          "check_device"
        ]
      },
      "locationId": { "type": "string", "minLength": 1 }
    },
    "required": ["time", "type", "targetId"],
    "additionalProperties": false,
    "oneOf": [
      {
        "properties": { "type": { "const": "alert" } },
        "required": ["color"],
        "not": { "anyOf": [{ "required": ["action"] }, { "required": ["locationId"] }] }
      },
      {
        "properties": { "type": { "const": "action" } },
        "required": ["action"],
        "not": { "required": ["color"] },
        "if": { "properties": { "action": { "const": "check_on_resident" } } },
        "else": { "not": { "required": ["locationId"] } }
      }
    ]
  }
}
```

### Example

This example shows the shape of the result. It does not set an expected colour or action for any signal in the test.

```json
[
  {
    "time": "2026-12-11T08:35:00Z",
    "type": "alert",
    "targetId": "resident-02",
    "color": "amber"
  },
  {
    "time": "2026-12-11T08:46:00Z",
    "type": "action",
    "targetId": "C-kettle",
    "action": "check_device"
  }
]
```
