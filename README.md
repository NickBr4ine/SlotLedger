# SlotLedger

A small TypeScript and NestJS API for booking meeting rooms. Two meetings can share a boundary, even to the millisecond. They cannot share time in the same room.

## Run locally

Use Node.js 22.14 or newer and npm.

```sh
npm ci
npm test
npm run build
npm start
```

The API listens on `http://127.0.0.1:3000`. The test command compiles the source and runs HTTP integration tests against isolated instances on ephemeral loopback ports. No database or credentials are needed.

## Try a booking

Run these commands in a second terminal. Repeat the POST to see a conflict, then use the returned ID to cancel and try again.

```sh
url=http://127.0.0.1:3000/bookings
curl -i "$url" -H 'Content-Type: application/json' \
  -d '{"room":"blue-room","start":"2030-01-10T09:00:00Z","end":"2030-01-10T10:00:00Z"}'
curl -i "$url?room=blue-room"
curl -i -X DELETE "$url/REPLACE_WITH_BOOKING_ID"
```

| Request | Success | Errors |
| --- | --- | --- |
| POST /bookings | 201 with the booking and its generated UUID in `id` | 400 for invalid input, 409 for a conflict |
| GET /bookings | 200 with an array ordered by start time, optionally filtered by `?room=blue-room` | 400 for an invalid room filter |
| DELETE /bookings/:id | 204 with an empty body | 404 for an unknown or previously cancelled booking |

Supply exactly three JSON fields. The room slug must contain 1–64 lowercase ASCII letters or digits with optional single hyphens between groups. Both timestamps must be UTC with seconds, an optional fraction of one to three digits, and a trailing `Z`. Responses normalize timestamps to millisecond precision. The end must follow the start.

## Conflict rule and limits

Intervals are half-open `[start, end)`. A 09:00–10:00 meeting leaves the room free at 10:00. For the same room, a conflict exists when `start < existing.end && existing.start < end`.

The ledger scans bookings and inserts a new booking synchronously in a single Node.js process. Parallel requests for the same slot therefore produce one success and one conflict. This guarantee does not extend to multiple processes.

This is a local demo without authentication or persistence. Restarting clears all bookings. For a shared deployment, add authorization and enforce non-overlap inside a transactional database.
