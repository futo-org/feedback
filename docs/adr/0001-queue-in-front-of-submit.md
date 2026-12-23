# 1. A queue sits between submit and the database

Date: 2026-12-22

## Context

`POST /v1/submit` is public and has to keep accepting reports when D1 is slow, locked or down. D1 takes one write at a time, so a burst of submits would also queue behind every triage write. A report can carry up to 256 KiB of typed `data`, and D1 holds 10 GB in total.

## Decision

Submit never touches D1.

1. Submit validates the report and the Turnstile token when there is one, then reads, checks and writes one attachment at a time to R2 under the report's id, and the typed `data` after them. If a later attachment is refused or a write fails, submit deletes what it wrote and answers `4xx` or `503`.
2. It sends one message to the intake queue with the rest of the report (title, description, contact, attachment names and sizes) and answers `201` with the id. The message is far below the 128 KB queue limit because `data` is not in it.
3. If the send fails, submit keeps the R2 objects, logs the report's id and answers `503`. A failed send may still have stored the message, and deleting then would leave a report without its files.
4. One consumer inserts the report into D1. The insert ignores an id that already exists, so a redelivered message changes nothing.
5. The consumer acknowledges or retries each message on its own. A message that keeps failing moves to the dead-letter queue.
6. The same consumer reads the dead-letter queue with slow retries that span days. It saves each message to R2 under `dead-letter/` on arrival and deletes the copy once the report is in D1. When the retries end after 4 days, the copy stays for 90 days and a person can replay it.

Typed `data` stays in R2 until its report is purged; D1 keeps only what lists and search need.

## Consequences

- A report shows up in the admin list a moment after `201`, not at once.
- A D1 outage of up to 4 days delays reports and loses none. The queue holds them and the dead-letter queue retries for days. After a longer one a person replays the copies in R2 within 90 days.
- Reading one report costs a D1 read and, for a typed report, an R2 read.
- A submit whose send fails, or that dies before it, can leave orphaned R2 objects. They hold a reporter's files that no admin can see or delete; the logged id finds the ones from a failed send.
- A client that retries a submit after a `503` or no answer can create a second report. Submit takes no idempotency key.

## Rejected

- **Write to D1 in the request, as before.** Simpler, but a D1 outage turns into lost reports and 500s on a public form.
- **Put the whole report in the queue message.** Typed `data` does not fit in 128 KB.
- **Keep every pending report as an R2 object and sweep them with a cron.** Survives a queue outage too, but adds a second delivery path to keep correct.
