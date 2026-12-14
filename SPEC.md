# Book one room without overlaps

The HTTP API accepts a room slug and two UTC instants. The in-memory ledger owns conflict detection within one process. A booking blocks the interval from start inclusive to end exclusive.

## Acceptance criteria

For one room, two simultaneous attempts at the same interval yield one 201 and one 409. The next slot may start at the previous end. A different room is independent. Cancelling twice returns 204 then 404. Restart clears the ledger.

[Usage and limits](README.md) · [Security](SECURITY.md)
