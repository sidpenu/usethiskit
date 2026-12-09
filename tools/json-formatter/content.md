---
updated: 2026-12-07
steps:
  - title: Paste or open your JSON
    text: Paste it into the left box, drop a file anywhere on the page, or press Open file.
  - title: Choose Format or Minify
    text: Format spreads the data over lines so you can read it. Minify removes every space so it is as small as it can be.
  - title: Copy or download the result
    text: The right box updates as you type. Copy it, or save it as a file.
goodToKnow:
  - Numbers are copied character for character. An ID such as 12345678901234567890 comes out exactly as it went in.
  - The order of keys is kept. A key that appears twice in one object is kept twice, and pointed out.
  - Only spaces and line breaks change. Text, escapes such as é, and spellings such as 1.0 or 1E+2 stay as written.
  - Broken JSON is explained with its line and column, in plain words.
  - Comments, single quotes, keys without quotes and a comma after the last entry can be fixed with one press.
  - Input larger than about 1.5 MB is processed when you press Format or Minify, not on every keystroke.
questions:
  - q: Is my JSON sent to a server?
    a: No. Formatting happens on your own device, inside your browser. UseThisKit never receives what you paste. You can check this yourself by switching on airplane mode. The formatter keeps working.
  - q: Why do other formatters change my large numbers?
    a: Most formatters read your JSON into JavaScript numbers and write it out again. A JavaScript number holds about 15 to 17 digits, so a longer ID or a precise amount is silently rounded. UseThisKit never converts a number. It copies the digits you wrote.
  - q: Does it check that my JSON is valid?
    a: Yes. It follows the JSON standard strictly, and tells you the line and column of the first problem. It is checked against all 318 files of the public JSONTestSuite.
  - q: Can it fix broken JSON?
    a: It can fix the most common mistakes, such as comments, single quotes, keys without quotes, Python-style True and None, and a comma after the last entry. It shows what it will change before you accept. It does not guess at anything else.
  - q: Is it safe for API keys, tokens and customer data?
    a: The data is processed on your device and is never uploaded. Remember that anything you copy stays on your clipboard, and a file you download is an ordinary file on your device.
tested: Checked against all 318 files of the public JSONTestSuite. Every file that must be accepted is accepted, every file that must be rejected is rejected, and none of the others causes a crash.
---

## A formatter that leaves your data alone

Most people use a JSON formatter to read something: an API response, a log line, a settings file. The one thing a formatter must never do is change what it shows you. Many do, without saying so.

The usual cause is large numbers. A database ID, a Twitter or Discord ID, a payment amount in the smallest currency unit, or a precise measurement can have more digits than a JavaScript number can hold. A formatter that reads the JSON into memory and writes it back rounds those values. `12345678901234567890` becomes `12345678901234567000`, and nothing tells you.

UseThisKit works on the text itself. It walks through your JSON piece by piece, checks that each piece is allowed where it stands, and copies every number and every piece of text exactly as written. Only the spaces and line breaks between them change. When your data holds numbers that other tools would have rounded, UseThisKit tells you how many it kept exact.

## When the JSON is broken

You get the line, the column and a plain sentence, for example "There is a comma before this closing }". Press **Go to line** to jump there. If the problem is one of the common ones, **Fix it for me** repairs it and lists what changed.
