# Security policy for SlotLedger

SlotLedger is a local demo for fictional data. The API binds to loopback and requires a configured bearer token on every booking route. Each token maps to one demo identity. An identity can list and cancel only its own bookings. A booking conflict can reveal whether a room is occupied.

Keep the port private and restrict access to the credentials, database files and backups. The demo tokens do not expire and anyone who obtains one can act as that identity. Shared deployment requires operational controls such as TLS, managed credentials and request limits. See [the README](README.md) for the demo's setup and limits.

## Private reports

For concerns on the current `main` branch, [email Nicolas Braine](mailto:brainenicolas@gmail.com) with the repository, revision, impact and a minimal example using synthetic data. Keep details out of public issues and pull requests. Omit secrets, personal files and real records.
