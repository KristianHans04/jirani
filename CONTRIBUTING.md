# Contributing to Jirani

Start with the [local development instructions](README.md#local-development). The app can be developed and tested with guided replies and a local D1 database.

1. Open an issue for a new product feature or a change to safeguarding, privacy or provider behaviour. Explain what a visitor should be able to do and which fictional scenario it affects.
2. Make the change on a branch. Keep personal data out of fixtures, screenshots, logs, issues and pull requests.
3. Run formatting, linting, type checks, unit tests and the production build. Run Playwright for browser changes.
4. Describe the behaviour you verified and include desktop or mobile screenshots for visual changes. Call out browser or provider restrictions you encountered.

For catalogue contributions, use the organisation’s official public source and record the verification date. Mark sample activities as fictional and omit unverified dates or prices. Keep any change to the offline catalogue and its D1 migration in sync.

For changes to prompts, responses or voice recognition, test that the public API still accepts only approved fictional identifiers and bounded context. Safeguarding decisions belong in application logic. Extend the evaluation fixtures when adding a new safety rule.

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Contributions are licensed under the [Apache License 2.0](LICENSE).
