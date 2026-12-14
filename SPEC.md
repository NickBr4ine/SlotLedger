# Book one room without overlaps

The local HTTP API accepts a room slug and two UTC instants. A booking blocks the interval from start inclusive to end exclusive. SQLite stores bookings and rejects conflicting inserts across processes sharing the same database file.

## Acceptance criteria

- All booking routes require a configured bearer token. Missing or invalid credentials return 401. Each identity lists and cancels only its own bookings. Cancelling an unknown booking or one owned by another identity returns 404.
- For one room, two simultaneous attempts at the same interval yield one 201 and one 409, even from different processes sharing the database. The next slot may start at the previous end. A different room is independent.
- Cancelling your own booking twice returns 204 then 404. Successful cancellation frees the interval.
- Restarting with the same database file preserves bookings and their owners. The service initializes a new database and refuses to start with an unsupported schema version.

[Usage and limits](README.md) · [Security](SECURITY.md)
