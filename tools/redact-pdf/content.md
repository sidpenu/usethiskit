---
updated: 2026-12-08
steps:
  - title: Choose a PDF
    text: Open the document. On a computer you can drop it onto the page. A locked PDF asks for its password, which is checked on your device.
  - title: Cover what should not be read
    text: Go to a page and drag across a name, a number or a paragraph. A box can be any width and height, or an oval for a face, a stamp or a signature. Do the same on every page that needs it.
  - title: Save the redacted copy
    text: Press the button. The covered parts are removed, the copy is checked, and you can download or share it. Your original PDF is not changed.
goodToKnow:
  - The text under a box is removed from the page, not hidden. Selecting, copying and searching the saved file cannot find it.
  - A letter that a box only touches is removed whole, so half-covered letters are not left readable.
  - An oval is removed as a pile of thin strips, so its edge in the saved file is finely stepped, not perfectly round.
  - The part of a picture or a scan under a box is wiped inside the picture itself.
  - Notes, links and form boxes that a box touches are removed with it, including what was typed into the form box.
  - Before you get the file, it is opened again and looked at under every box. If anything is still there, no file is made.
  - It removes only what you cover. The same words on another page, in a bookmark, in the document's title or in an attached file are not touched.
  - The saved copy has no password, even if the original had one.
questions:
  - q: Is my PDF uploaded?
    a: No. It is opened and changed on your own device, inside your browser. UseThisKit never receives it. You can check this yourself by switching on airplane mode. The tool keeps working.
  - q: What is wrong with drawing a black rectangle over the text?
    a: A rectangle drawn in an ordinary PDF or document editor sits on top of the text. The text is still in the file. Anyone can select it under the rectangle, copy it, or delete the rectangle. This has exposed names in court papers and government reports more than once.
  - q: How do I know it worked?
    a: The tool opens the saved copy again and reads what is under each box. You can check too. Open the saved file, press Ctrl+A to select everything and paste it into a text editor, or search for a word you covered.
  - q: Does it find private details for me?
    a: No. You decide what to cover. Read the whole document, including headers, footers, page margins and the last page.
  - q: Does it work on scanned pages?
    a: Yes. A scanned page is a picture. The part under a box is wiped inside that picture.
tested: Checked with made-up test PDFs only, not with documents from real offices. In those, covered words are gone from the page and from the saved file, a letter that a box only touches is removed whole, the covered part of a picture is wiped, and notes, links and a filled form box under a cover are gone along with their text. Not tested with scanned documents from a real scanner, with right-to-left writing, or with very large files.
---

## Covered is not removed

Redacting means taking information out of a document before it is shown to someone else. On paper it is done with a marker pen and a photocopy. In a PDF the same gesture, a black box, often does nothing of the kind: the box is one object and the text is another, and both are saved.

The result looks redacted and is not. The text can be copied from under the box, found by search, or read by any program that opens the file.

## What this tool does

For each box you draw it removes the letters underneath from the page, wipes that part of any picture, and removes notes, links and form boxes it touches. Then it draws the black box, so a reader can see that something was taken out.

It saves the result as a new file that does not carry the old page contents, opens that file again, and looks under every box. Only then do you get the download.

## What it cannot do

It does not read the document for you, and it does not look outside your boxes. If a name appears on five pages, cover it on all five. Bookmarks, the title shown in the window bar, and files attached inside the PDF are not changed by this tool.
