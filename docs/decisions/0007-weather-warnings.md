# 0007: Official weather warnings

_Status: Accepted · Date: 2026-12-20_

## Context

The owner asked for official warnings (X-01) at the top of a place. Open-Meteo has none. MeteoAlarm collects the warnings of the national weather services of 39 European countries, but it names each warning's areas by code (EMMA_ID), and matching a place to its area needs the area outlines, which EUMETNET counts as its own content.

## Options

- **MeteoAlarm's Atom and CAP feeds:** free, but almost no message carries an outline (checked 2026-12-20 for SK, ES, AT, CZ, PL, IT, DE and FR), so a place can not be matched without the outline files.
- **MeteoAlarm's own API (`api.meteoalarm.org`):** answers point queries, but only with a token for members and re-distributors.
- **EUMETNET's MeteoGate warnings API:** free, no key, CC BY 4.0 ("EUMETNET – MeteoAlarm"). It lists a country's warning areas with a bounding box and links to each area's outline and CAP message. About 50 requests an hour per caller.
- **National services one by one** (DWD's point query for Germany, NWS for the US): exact, but one integration per country.

## Decision

MeteoGate, through `/api/forecast` like the other extras (`src/lib/server/warnings.ts`). The server knows the place's country already (Nominatim, F-26) and asks MeteoGate for that country's areas under a yellow, orange or red warning, sent in the last 23 hours and in force within a day. It fetches the outline only of areas whose box holds the place, tests the place against it, and fetches the CAP message of each warning that covers it. The outlines never leave the server. The page shows the level and the hazard in the reader's language and the service's own text in the reader's language where the service wrote one, otherwise in English.

## Consequences

- Each country's list is shared for 10 minutes, an outline for a day and a message for an hour, to stay within the request limit. A first visit to a country costs one to four list pages, plus an outline and a message per warning near the place; when that takes longer than the forecast's 1.5 seconds for extras, the page shows none until the next request.
- The API takes a "sent" interval under 24 hours, so a warning sent earlier and still in force is missed. Most services renew their warnings daily.
- Outside the MeteoAlarm countries there are no warnings, and the page says nothing rather than "no warnings".
- The warning credits the service and links meteoalarm.org; the About and Privacy pages name MeteoAlarm and what the server sends (the country only).
- Open question for the owner (K-11): whether EUMETNET is content with outlines fetched for matching on the server only, and whether a token would raise the request limit.
- Fixtures `warnings-*` hold a recorded Slovak list, one area's outline and its CAP message (a wind warning for the district of Malacky).
