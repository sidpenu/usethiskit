# Reporting a security problem

Protecting visitors' files is at the heart of UseThisKit. We welcome responsible reports of any problem that could affect file privacy or the integrity of what the tools produce.

## How to report

**Please report privately, not in a public issue.**

- **On GitHub:** the "Report a vulnerability" button on the repository's Security tab. This is a private channel to the project.
- **By email:** `support@usethiskit.com`, with "Security" in the subject.

Please include:

- what an attacker can do (for example: read a file the visitor opened, send data out of a tool's frame, make the offline copy serve something else);
- the steps or a small page that shows it;
- the browser and device you used.

**Never send real personal files.** Make a test file instead. We never need visitors' documents.

## What happens next

We aim to acknowledge a report within seven days, and to agree the fix and its disclosure with you. We are glad to credit you when the fix is published, if you would like that. UseThisKit does not run a paid bug bounty.

## What counts

Most relevant:

- anything that lets a tool, a file or another site get data out of a tool's sealed frame, or read what a visitor opened ([security model](docs/SECURITY-MODEL.md));
- anything that makes the offline copy keep or serve a file that is not on its fixed list ([offline copy](docs/SECURITY-MODEL.md#the-offline-copy));
- a tool that keeps something it says it removes (a redacted text, a photo's location, a PDF's author, a removed page);
- a script, font or request from another site appearing in a page.

Generally out of scope: problems that need a compromised operating system, a malicious browser extension, or prior control of the visitor's device.

## Supported versions

Only the version currently served at the official site is supported. Each page's "Source code" link leads to the exact source of the version it serves.
