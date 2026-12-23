# Glossary

The words of this service, as the code and the pages use them.

## Reports

**Report**: one submission from one person: project, category, title, description and what they attached. The API path calls it `feedback`. Do not call it a ticket or an issue.

**Project**: a product that accepts reports, listed in `projects.json`. In metrics, `project` means this service and `feedback_project` means the report's project.

**Repository**: the GitHub repository of a project, where staff file issues. A GitHub issue starts from a report but is not one, and nothing links them except a comment.

**Kind**: a named type of report with extra data in a fixed shape, such as `datetime` in `immich`. It belongs to one project. Not the same as category.

**Category**: what the person says the report is: bug, feature, improvement, question, correction, thank you or other. Every report has one. Not the same as kind.

**Improvement**: something that works but is confusing or could work better. Something that does not exist yet is a feature.

**Correction**: a report that a tool gave a wrong result. It says what went in, what the tool returned and what is right. It always has a kind, which decides the fields.

**Actual**: the result the tool returned. The field is `actual`. Empty when the tool returned nothing.

**Expected**: the right result, according to the person. The field is `expected`.

**Tool**: the program that gave the result, with its version and build. Only an app fills it in; a person who types a correction does not name one.

**Typed data**: the structured data of a report that has a kind. The field is `data`. It is not an attachment.

**Diagnostics**: typed data that says where in an app a problem happened: the page, the browser, the build and the error on the screen, if any. It is not a correction, and it names no person and no server.

**Attachment**: a file on a report. Typed data is never called an attachment.

**Handoff**: a link from an app that opens the form already filled in, with typed data if the app has it. Nothing is sent until the person sends the form.

**Submit**: sending a report. A submit is accepted when it gets an id.

**Trace id**: an id that the sending app adds to a report to find it in that app's own logs. Not a trace of this service.

## Handling reports

**Triage**: reading reports and closing them with a reason.

**Status**: `open` or `closed`. A new report is `open`. A closed report can be reopened.

**Close reason**: why a report is closed: `resolved`, `not-planned`, `duplicate` or `spam`. Every closed report has one, and an open report has none.

**Resolve**: the button on a report's page that closes it with a reason and, if wanted, a comment. The reason does not have to be `resolved`. The comment is where the GitHub issue, pull request or commit goes.

**Read**: staff has seen the report. A new report is unread, and opening it in `/admin` marks it read. It is one marker for everyone, not one per person, and does not count as a change in the `updated` order.

**Comment**: a note on a report from an admin or an API key, in plain text. The person who sent the report never sees it. Do not call it a reply. The text a person sends is the description.

**Deleted report**: a report that is hidden from everyone, with its comments.

**Admin**: a signed-in member of staff with the `feedback-admin` role. It is the only role.

**Session**: the time an admin is signed in. API keys have no session.

**API key**: a secret for a script that does triage. Also "triage key" in conversation; the code says API key. It is not needed to submit.

**Permission**: one thing an API key may do. Admins have all of them.

| Permission        | Allows                                             |
| ----------------- | -------------------------------------------------- |
| `feedback.read`   | list and open reports                              |
| `feedback.update` | close, reopen and mark read; needs `feedback.read` |
| `comment.create`  | add comments to reports; needs `feedback.read`     |
| `contact.read`    | see the contact email of a report                  |
| `ip.read`         | see the IP address of a report, and filter by it   |
| `attachment.read` | download attachments; needs `feedback.read`        |

**Order**: `newest` or `updated`. `updated` puts the oldest change first, for scripts that follow changes.

## Intake

**Intake**: the way of an accepted report into the database. A report in intake is not in the admin list yet.

**Dead-letter lane**: where a report goes when intake fails too often. It is retried there slowly and is not lost. Do not use "dead letter" for a refused submit.

**Unreadable message**: a report in the dead-letter lane whose shape the service does not know. It waits for a person.

**Replay**: sending a report from the dead-letter lane through intake again.

## Environments

**Env**: `dev` or `prod`. Previews and private stages are in `dev`.

**Stage**: a separate copy of the service inside `dev`. dev itself and prod have no stage. Do not use it for an env.

**Preview**: the stage of one pull request, `pr-<N>`.

**Private stage**: the stage of one developer, `local-<name>`. It runs on Cloudflare; local development is something else.
