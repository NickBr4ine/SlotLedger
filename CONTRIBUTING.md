# Contributing

Open a focused pull request against `main`. Describe the problem and verify the [acceptance criteria](SPEC.md). Keep examples synthetic and follow the [security policy](SECURITY.md).

Cover fixes with a regression test and update the README for contract changes. Run from the project root on Node.js 22.14 or newer.

```sh
npm ci --ignore-scripts
npm audit --audit-level=high
npm test
npm run build
```

Run the booking example. Check an overlapping request, an adjacent request and a cancellation on a fresh instance.
