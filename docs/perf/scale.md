# One million reports

Measured 2026-12-23 at commit `5ffd370` on one machine (Intel i9-12900H, 20 threads, 94 GB RAM, ZFS) with `wrangler dev` and local D1. A number that was not measured again says 2026-12-22 next to it.

**These are local SQLite numbers. They leave out D1's network round trip**, which every request pays once per round trip in the table below. They show how much work a query does, not what a user in production waits.

## Commands

```sh
pnpm --filter feedback-server seed:scale        # 1,000,000 reports in server/.wrangler/scale, about 3 minutes
pnpm --filter feedback-server measure:rows      # rows read and round trips per request, on a copy of the database
pnpm --filter feedback-server measure:intake    # reports stored per second, on a copy of the database
pnpm --filter feedback-server measure:delete    # delete every report from one address, on a copy of the database
pnpm --filter feedback-server measure:purge     # purge until done, on a copy of the database; needs a web build

pnpm --filter feedback-server dev:scale         # the Worker on 8791 with a raised API key limit
mise exec -- k6 run --quiet load/read-path.js   # from the repository root, in a second shell, about 10 minutes
```

The API key in the load test is a fixed fake that only the scale seed creates. `wrangler.jsonc` allows a key 120 requests per 60 seconds, so these commands raise that limit to 1,000,000.

The load test changes the newest 100 reports and adds about 2,000 comments to them. Run `seed:scale` again for a clean database.

## Database

|                            |                                                                       |
| -------------------------- | --------------------------------------------------------------------- |
| reports                    | 1,000,000 (980,069 not deleted)                                       |
| open reports, 2026-12-22   | 177,770                                                               |
| closed reports, 2026-12-22 | 451,974 resolved, 150,974 not planned, 150,400 duplicate, 48,951 spam |
| attachments                | 199,631                                                               |
| comments                   | 421,314 on 150,067 reports, 7 of them at the cap of 200               |
| mean description           | 1,073 characters                                                      |
| mean comment, 2026-12-22   | 179 characters                                                        |
| database file              | 2.93 GB, 2,934 bytes per report                                       |
| share of D1's 10 GB cap    | 29%                                                                   |

At this mix the cap is reached near 3.4 million reports. Comments took 0.20 GB of the file with their indexes on 2026-12-22, 484 bytes each. A similar seed without comments took 3.87 GB in the old schema (`64baf69`).

## Reads

Two virtual users per scenario, 10 seconds each, warm cache. The budget is p95 under 300 ms and 10,000 rows read. Rows read is the sum of `meta.rows_read` over the request, including the API key lookup. SQLite does not count the reads inside the full-text index. Round trips are statements or batches sent to D1; a detail and a change send three of them at the same time. `config` never asks D1.

| scenario                                    | p50 ms | p95 ms | p99 ms | rows read   | round trips |
| ------------------------------------------- | ------ | ------ | ------ | ----------- | ----------- |
| list                                        | 10.0   | 12.3   | 13.7   | 65          | 2           |
| list by project                             | 10.0   | 12.9   | 16.2   | 117         | 2           |
| list by small project                       | 9.9    | 13.5   | 15.7   | 113         | 2           |
| list by kind                                | 9.9    | 13.6   | 16.6   | 119         | 2           |
| list by category                            | 10.3   | 14.3   | 17.9   | 117         | 2           |
| list by status closed                       | 10.0   | 14.0   | 18.1   | 120         | 2           |
| list by close reason                        | 10.2   | 14.1   | 19.7   | 112         | 2           |
| list by project and status open             | 9.9    | 14.1   | 18.7   | 119         | 2           |
| list by project and close reason            | 10.0   | 13.8   | 18.5   | 110         | 2           |
| list, next page                             | 9.9    | 14.1   | 19.2   | 75          | 2           |
| one report by id                            | 9.1    | 13.1   | 19.4   | 2           | 2           |
| updated, first page                         | 9.7    | 14.3   | 21.0   | 67          | 2           |
| updated, polling loop with cursor           | 10.4   | 14.6   | 20.5   | 63          | 2           |
| updated by project and status closed        | 11.9   | 16.5   | 21.5   | 1,227       | 3           |
| updated by project and close reason         | 12.3   | 16.8   | 22.4   | 1,200       | 3           |
| updated by a kind the project does not have | 35.4   | 40.4   | 58.7   | 2           | 3           |
| updated with a rare term                    | 11.1   | 15.4   | 22.3   | 84          | 3           |
| updated with a common term                  | 128.7  | 138.6  | 154.3  | **458,591** | 3           |
| search rare term (20 matches)               | 9.6    | 13.6   | 19.1   | 44          | 2           |
| search common term (about 457,000 matches)  | 10.2   | 14.2   | 19.3   | 131         | 2           |
| search two terms                            | 10.7   | 14.4   | 19.7   | 114         | 2           |
| search with two filters                     | 10.5   | 14.4   | 19.8   | 126         | 2           |
| search with a close reason                  | 10.3   | 14.1   | 21.3   | 115         | 2           |
| search with no match                        | 49.7   | 56.3   | 62.0   | 1           | 2           |
| list projects with open counts              | 8.9    | 13.2   | 19.2   | 2,005       | 2           |
| one project                                 | 8.7    | 13.0   | 19.0   | 1,003       | 2           |
| detail of a typed report                    | 12.1   | 17.3   | 26.8   | 2           | 4           |
| detail with 0 comments                      | 10.4   | 15.5   | 21.4   | 2           | 4           |
| detail with 20 comments                     | 10.3   | 14.9   | 26.3   | 23          | 4           |
| detail with 200 comments                    | 11.1   | 15.6   | 20.6   | 203         | 4           |
| download an attachment                      | 10.7   | 15.1   | 21.8   | 3           | 2           |
| patch status                                | 14.2   | 24.0   | 52.4   | 6           | 6           |
| close with a reason                         | 15.3   | 22.6   | 31.2   | 6           | 6           |
| mark read                                   | 13.1   | 19.9   | 41.5   | 4           | 5           |
| create a comment                            | 9.8    | 14.3   | 20.1   | 4           | 2           |
| create a comment at the cap                 | 10.6   | 15.7   | 23.5   | 206         | 3           |
| sign-in status                              | 7.4    | 11.3   | 17.5   | 1           | 1           |
| list API keys                               | 8.8    | 13.0   | 18.9   | 2           | 2           |
| config                                      | 5.6    | 9.0    | 16.3   | none        | none        |

All 82,116 responses had the expected status: 201 for a new comment, 400 for a comment on a full report, 200 for the rest.

- `GET /v1/projects` reads at most 1,001 open reports per project, so its reads grow with the number of projects. The seed has two. Ten projects with more than 1,000 open reports each would pass the row budget.
- A new comment counts the comments of its report first: 4 rows read on a report without comments, 25 on a report with 20.
- Marking a report as read takes 5 round trips. On 2026-12-22 it took 6.

These requests were counted once each, without a load test:

| request           | rows read | round trips |
| ----------------- | --------- | ----------- |
| create an API key | 1         | 2           |
| update an API key | 3         | 2           |
| delete an API key | 2         | 2           |
| delete a comment  | 3         | 2           |
| delete a report   | 12        | 3           |
| sign out          | 2         | 2           |

### Over the row budget

Seven scenarios read more than 10,000 rows: "updated with a common term" above and six of the [address scenarios](#one-client-address) below. They are the same seven as on 2026-12-22, and their reads moved by at most 119 rows, except "search common term by address", which went from 16,431 to 14,782. None of the requests that were counted for the first time is over the budget. The largest of those reads 1,003 rows.

A text search in `order=updated` with more than 1,000 matches collects every match, then walks the change order. The reads grow with the number of matches, and with the length of the walk when the matches are not spread evenly.

- The full-text index is ordered by report, not by last change, so it cannot return matches in change order.
- Sorting the matches cost about 0.1 ms each on 2026-12-22: 1.2 s at 24,000 matches.
- Testing each report of the walk against the index cost about 0.05 ms each on 2026-12-22. That is fast for a term found everywhere, but about 45 s for a term that only recent reports contain.

The chosen form stays the fastest one that has a bounded worst case. A sync that polls `order=updated` without text is not affected.

### One client address

198.51.100.7 has 10,002 live reports and 2001:db8::bad has 1,003. Measured like the table above.

| scenario                                     | p50 ms | p95 ms | p99 ms | rows read   | round trips |
| -------------------------------------------- | ------ | ------ | ------ | ----------- | ----------- |
| list by busy address                         | 10.0   | 14.2   | 20.2   | 68          | 2           |
| list by quiet address                        | 9.8    | 13.8   | 18.7   | 78          | 2           |
| list by address and status closed            | 10.1   | 13.9   | 20.2   | 136         | 2           |
| list by address and close reason             | 10.0   | 14.3   | 19.3   | 1,404       | 2           |
| list by address, other filters match nothing | 10.0   | 14.0   | 21.5   | **10,003**  | 2           |
| search common term by address                | 13.4   | 17.3   | 22.5   | **14,782**  | 2           |
| updated by busy address                      | 11.2   | 15.4   | 21.7   | **20,023**  | 2           |
| updated by address and status closed         | 12.6   | 16.7   | 22.9   | **18,204**  | 2           |
| updated by address and close reason          | 11.2   | 15.3   | 21.2   | **10,513**  | 2           |
| updated with a common term by address        | 91.0   | 97.0   | 106.0  | **482,219** | 2           |

- The index holds the address, both orders and every filter column, so a filter that matches nothing reads index entries only. With an index on the address alone, that scenario had a p95 of 1,194 ms on 2026-12-22.
- Six scenarios are over the row budget, because their reads grow with the number of reports from the address and not with the table. 10,002 reports from one address is a flood; a normal address stays far below.
- `order=updated` sorts all reports of the address, and reads the index and the table for each one that passes the filters. Most reports are closed, so the status filter saves little. With a common term it also reads every match of the term, like the case above.

## Consumer

`measure:intake` calls the Worker's `queue` handler in workerd, one batch after another, against the 1,000,000 report database. The rows after the change are the median of three runs.

| code               | measured   | batch | round trips per batch | rows read per batch | median batch | reports per second |
| ------------------ | ---------- | ----- | --------------------- | ------------------- | ------------ | ------------------ |
| before (`64baf69`) | 2026-12-22 | 10    | 10                    | 9,800,435           | 15,307 ms    | 0.7                |
| after              | 2026-12-22 | 10    | 1                     | 20                  | 10 ms        | 834                |
| after              | 2026-12-23 | 100   | 1                     | 200                 | 24 ms        | 2,771              |

Production runs one consumer at a time with batches of up to 100. It holds 200 reports per second as long as a full batch finishes in 500 ms.

## Delete by address

`measure:delete` calls the bulk delete for 198.51.100.7 until `hasMore` is `false`, on a copy of the database.

|                                       | before    | after     |
| ------------------------------------- | --------- | --------- |
| reports                               | 1,000,000 | 1,000,000 |
| live reports from the address         | 10,002    | 0         |
| live reports from everywhere else     | 970,067   | 970,067   |
| deleted by this run                   | 0         | 10,002    |
| other reports with a new `update_seq` | 0         | 0         |
| search rows                           | 980,069   | 970,067   |
| search rows of deleted reports        | 0         | 0         |

- A hash over every column of every other report is the same before and after.
- The new `update_seq` values follow the age of the reports, with no exception.
- 101 calls of up to 100 reports. A call reads at most 1,002 rows in 2 round trips and takes 32 ms at the median, 489 ms at worst. The whole address takes 4 seconds, without D1's network time.

## Purge

`measure:purge` marks 20,000 live reports as deleted 31 to 330 days ago, stores a small object for every attachment and data file that must go, and runs the purge until it finds nothing. The seed's own deleted reports older than 30 days go too. 1,000 of the marked reports keep their search row, to exercise the purge's own search cleanup.

|                                      | before    | after    |
| ------------------------------------ | --------- | -------- |
| reports                              | 1,000,000 | 961,040  |
| live reports                         | 960,069   | 960,069  |
| deleted more than 30 days ago        | 38,960    | 0        |
| deleted within 30 days               | 971       | 971      |
| attachments                          | 199,631   | 191,769  |
| comments                             | 421,314   | 404,806  |
| search rows                          | 961,069   | 960,069  |
| objects of the purged reports        | 15,573    | 0        |
| objects of live reports, 1,000 taken | 1,000     | 1,000    |
| database file                        | 2,937 MB  | 2,937 MB |

- A hash over every column of every live report, attachment and comment is the same before and after. No comment is left without its report.
- 156 runs of up to 250 reports. A run reads at most 4,080 rows in 4 round trips and takes 61 ms at the median, 453 ms at worst. With nothing to purge it reads 2 rows.
- At one run every 5 minutes this backlog takes 13 hours. The ceiling is 72,000 reports a day.
- The file does not shrink. SQLite keeps the freed pages (32 MB here) and fills them with new reports.

## Not measured

- Deployed D1: network time, cold cache, its CPU and memory limits, and other traffic on the same database.
- The queue itself: delivery delay, batch filling and acknowledgement.
- Reads and writes at the same time. D1 runs one query at a time per database, so a slow query delays the others.
- The delete by address against deployed D1.
- The purge against deployed R2 and D1, and whether deployed D1 gives freed pages back.
- The one-message-at-a-time fallback at 1,000,000 reports.
- A purge run in which many reports are at the comment cap.
- Filter pairs beyond the ones listed, and text search on real reports. The seed's words are partly invented.
