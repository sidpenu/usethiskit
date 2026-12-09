---
updated: 2026-12-08
steps:
  - title: Paste or open your table
    text: Paste CSV into the left box, drop a file anywhere on the page, or press Open file. To go the other way, choose JSON to CSV.
  - title: Check the two options
    text: Say whether the first row holds the column names, and whether plain numbers should become numbers.
  - title: Copy or download the result
    text: The right box updates as you type. Copy it, or save it as a file.
goodToKnow:
  - A cell becomes a number only when the number is written back exactly the same. So 42 and 4.5 become numbers, and 007, 4.50, a phone number and a 20-digit ID stay text.
  - Commas, semicolons, tabs and upright bars are all understood as separators. The one used is worked out from the first line.
  - Cells in quotes may hold the separator, line breaks and quotes.
  - A column without a name is called "column 3", and a name used twice gets "(2)". The tool tells you when it had to do this.
  - Going from JSON to CSV, numbers are copied as they were written. A list or a record inside a cell is kept as JSON text, because a table cell cannot hold it.
  - Input larger than about 1.5 MB is processed when you press the button, not on every keystroke.
questions:
  - q: Is my data sent to a server?
    a: No. The conversion happens on your own device, inside your browser. UseThisKit never receives what you paste. You can check this yourself by switching on airplane mode. The tool keeps working.
  - q: Why do other converters change my codes and IDs?
    a: They turn anything made of digits into a number. A number cannot hold a leading zero, so the postcode 01234 becomes 1234, and it holds only about 15 digits, so a long ID is rounded. This tool leaves such cells as text.
  - q: My file uses semicolons. Does that work?
    a: Yes. Spreadsheets in many countries export with semicolons, because the comma is used in prices there. The tool notices and says which separator it found.
  - q: Can I open the CSV it makes in Excel or Google Sheets?
    a: Yes. It is ordinary CSV with commas. Be aware that a spreadsheet program may itself drop leading zeros when it opens any CSV. That happens in the spreadsheet, not in the file.
tested: Checked by unit tests on made-up tables, including quoted cells with commas, line breaks and quotes, four kinds of separator, short and long rows, repeated column names, and a table that goes to JSON and back unchanged. Not tested with exports from real spreadsheet programs, or with files in old encodings such as Windows-1252.
---

## A table and a list of records are the same thing

A CSV file is a table: one line for each row, with a separator between the cells. JSON holds the same information as a list of records, each with named values. Programs and web services mostly want JSON. People and spreadsheets mostly have CSV.

Converting between them is simple, and still goes wrong in one common way.

## The one thing that goes wrong

Most converters look at each cell and, if it is made of digits, turn it into a number. That silently damages anything that only looks like a number: a postcode that starts with zero, a product code, a phone number, a bank reference, a long ID.

This tool makes a cell a number only when nothing would be lost by it. Everything else stays text, and it tells you how many cells it kept as text for that reason. You can also switch the conversion off and keep every cell as text.

## The other direction

JSON to CSV takes a list of records and makes one column for every name it finds, in the order they first appear. A record that lacks a name gets an empty cell there.
