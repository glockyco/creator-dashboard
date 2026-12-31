# Connector rules

- Connectors are pure: HTTP response to Zod parse to typed rows.
- Connectors never read or write D1.
- Connectors never log secrets or raw upstream responses.
- Connectors use sequential awaits. Do not use Promise.all inside connector modules.
- Connectors re-read a lookback window freely. Persistence upserts events by `(source_id, external_id)` and refreshes changed content, so an edited review updates in place.
- A response that parses but lacks what the source needs, such as a missing summary or configured item, throws `InvalidResponseError`. It alerts at once as a permanent failure. Never record zeros or partial data in its place.
- A connector that asks for several independent items, such as the followed games, returns the good ones and an `AggregateError` in `failure` that names the others. The good ones are stored, and the run counts as failed.
- Connectors parameterize `source.id`; never hardcode a source ID inside a fetcher.
- Game versions come from Steam's own connection servers, because public copies of its app info can be days old. `steam/product-info.ts` speaks the few messages this needs. Its fixture holds recorded frames in base64. It leaves out the accepted logon, which carries the caller's IP address and country.
- Unit tests use checked-in fixtures plus synthetic schema-drift and auth-error responses.
