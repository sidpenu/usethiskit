# Design rules

The look and the wording every page and tool follows. The styles are in [packages/ui](../packages/ui/src/); screenshots of every page at desktop, iPhone and Android sizes are in [design/screens](design/screens/). Show screenshots at those three sizes for any visible change (`pnpm screenshots`).

## The look ("Daylight")

- **White pages, soft sky and lavender tints, deep navy ink**, pill buttons, generous radius, soft blue-tinted shadows. No dark theme.
- **Type:** Plus Jakarta Sans, one variable font served from our own site. Languages it lacks (Hindi, Russian, Japanese) use the device's own fonts.
- **Icons:** Phosphor, inlined as SVG at build time. A pin, not a star, marks pinning.
- **One colour pair per kind of file:** PDF coral, images blue, data violet.
- **Tokens only.** Colours are CSS variables in `theme.css`, sizes and spacing in `tokens.css`. Components read only those.
- **Decoration is CSS and SVG.** No hero images. The homepage leads with a working file box.
- **Line length:** `--measure-read` (44rem) for reading text, `--measure-short` (64rem) for leads and the lines under headings, so short lines do not break early beside empty space (`node scripts/wrap-check.mjs` finds them).

## Words for visitors

The audience is not technical.

- Lead with plain promises: "Free forever", "Your files never leave your device", "safe for personal documents". Do not lead with "open source" or "runs on your device".
- Give a proof anyone can try: switch on airplane mode and the tool still works.
- Say why it is free: the visitor's own device does the work.
- Put reassurance where people decide: under the file button and on the result.
- Do not promise "no ads", and do not mention what the site costs to run.
- No tool counts in visitor words ("See all tools", not "See all 21 tools").
- "100% secure and private" is the site's headline claim; every other claim needs a test behind it (`AGENTS.md`). Each tool's `tested:` line says what was really run.
- Never show what does not work: no greyed-out buttons, no "coming soon".

## The homepage

**The first screen is for doing something.** It holds, in this order on a phone: the headline, the "100% secure and private" paragraph, the tool search, the file box, and "How can I be sure?". It has no pinned tools, no list of tools and no button that repeats the menu. The tools follow right under it in the shelf, pinned ones first. The search and the start of the file box are on a phone's first screen ([pins.spec.ts](../tests/e2e/pins.spec.ts)).

## A tool page

- **The first screen of a tool page on a phone shows the tool's start button** ([first-screen.spec.ts](../tests/e2e/first-screen.spec.ts)).
- Order: breadcrumbs on one line; the icon, the name, a Pin and a Full screen button on one line; the description (two lines on a phone, all of it in the page as text); the tool; then how-to, good to know, questions, what was tested.
- Under the tool's button, four promise tags: "100% secure and private" (green, with the lock), "Never uploaded", "No account", "Free forever".
- **The how-to is a tight numbered list, with all of its text shown.** A phone has the steps under each other, a computer side by side. Nothing is folded behind a tap: the steps are the page's own words, the index gate asks for three, and set tightly they are short enough. Under them, one slim green note: "Safe for personal documents", the airplane-mode check, and "How can I be sure?".
- The tool's box runs nearly edge to edge under 900 px wide (a 3 px coloured rim, 6 px from the window's edge); the page text keeps the page's margin.

## Results show the size

- **A result shows the new size, large and bold**, with "52% smaller" beside it in green when the file got smaller (under 2% is not shown as a saving) and the old size small, grey and crossed out. No sentence repeats the numbers.
- Dimensions only where they changed or matter.
- **The size sits right above the control that changes it**, so a thumb on a slider never covers it.
- At most one short line of advice, only when it helps a decision.
- On a phone, explanations fold away once the work starts, so the work is on the first screen.

[size-first.spec.ts](../tests/e2e/size-first.spec.ts) checks these.

## Waiting

- **While something is worked out, a turning ring** stands where the number will appear, not a sentence such as "Working on 1 picture…". A number already shown stays, paler, with the ring beside it.
- **The getting-ready ring.** While a tool's engine downloads for the first time, a ring fills with the real percent, then becomes a green tick with "Tool ready" for 1.8 seconds. "This happens once. After that it works without the internet…" is said only where this browser keeps the offline copy. Nothing shows when the engine is already on the device or arrives within 0.4 seconds. The button works all the time. Screen readers hear it at the start and at the end, never at every percent. The words are in [ready-words.ts](../packages/tool-sdk/src/ready-words.ts); [ready-ring.spec.ts](../tests/e2e/ready-ring.spec.ts) checks it.
- Long work with a real percent (the PDF tools) shows a progress bar.

## Touch and keyboard

- Every control takes taps of at least 44 px, even when drawn smaller (the Pin is drawn 36 px).
- Text fields are at least 16 px.
- Nothing depends on hover or on dragging: every drag has a tap or keyboard alternative (Arrange on the shelf, Move in the PDF tools).
- With reduced motion, rings and ticks simply appear.

## Image Studio on a phone

Under 64rem wide, Image Studio is a dark editor that fills the screen once a picture is open (manifest `phoneEditor`). It follows the common pattern of phone photo editors, in UseThisKit's own look:

- **A slim bar on top:** Back (closes the editor; it asks first when something was changed), Undo, Redo, the zoom button when zoomed, three dots for what is rarely used (Start over, Add pictures, Remove this picture), and a bright Save. **One press on Save saves the file** with the settings as they are (the kind chosen in Convert, the quality in Compress), then shows the Save bar. Pressed just as the picture changed, before its file is made again, Save says "Preparing…"; when the file is made within a second and the browser still counts the press (an Android phone), it is saved then, and otherwise a bright Download is offered, so one more tap always saves (Safari's engine may drop a save after a wait without a word).
- **The picture as large as it can be**, on the dark ground. Its size is in a band above it and never over it. Over its bottom corners: Original (hold to compare) on the left; on the right, with several pictures, "2 of 3" with the one before and after (the counter shows all of them in the bar of options), and Add.
- **One row of tools at the very bottom** (Crop, Rotate, Adjust, Blur, Resize, Compress, Convert): icon over name, scrolling sideways with a fade so the next one shows. The open tool is lit; a tool with a change in the picture has a dot.
- **A tap on a tool shows its options as a second bar just above that row**: icon over one or two short words, scrolling sideways the same way. A second tap on the tool hides the bar. There are no headings, no paragraphs and no panel to drag. Both bars are toolbars: the arrow keys, Home and End move between their buttons.
- **At most one slim line above the options**, about one control high, and only when an option needs it: Adjust's one slider (name, slider, value; a tap on the value or a double tap puts it back to 0), Straighten's slider, Resize's number with its unit and the size it makes, Compress's quality with the new file's size, or a few words: the Find faces download, then its answer ("3 faces covered. Check for any it missed."), which opens to the whole of it when tapped and goes after a while.
- **Per tool:** Crop has Apply and the ratios drawn as shapes. Rotate has Turn left, Turn right, Mirror, Upside down and Straighten: it was inside Crop at first, where the owner looked for it and did not find it, so it is a tool of its own, on a computer too. Adjust has its four sliders and Looks, which swaps the bar for the looks, Back first; Original is the way to undo them all. Blur (called Hide at first; people know the word blur) has Faces, the three ways to cover, Blur chosen at the start, Rectangle, Oval, Add, Remove and Remove all. The chosen box also has a red X at its top right: a tap removes that box, and Undo brings it back. The chosen box has its resize handle at its bottom right, and only the chosen one, so several boxes stay clean (a tap chooses a box; a drag on an unchosen one moves it; with a mouse an unchosen corner still resizes, unseen, with the resize cursor). After Find faces no oval is chosen. The handle is a round blue button with four arrows (the owner found the plain blue dot said nothing and sat too far away), touching a box's corner, and on an oval's own curve, as the X is. Both move inside the picture at its edges. Every tool with boxes on a picture or a page has it ([boxlayer.ts](../packages/tool-sdk/src/boxlayer.ts)). Resize has By size, By percent, the ready sizes and More, which opens the sizes for social media and screens in the same bar. Compress has only its slim line: it has one setting, so a bar with one button would add a tap. Convert has JPG, PNG and WebP. The Save bar, after that press, has Download again, Share, All (as a ZIP) and the kinds of file, with the file's size in the slim line. A desktop window narrower than 64rem, an installed app window for example, gets this editor too, and works the same with a mouse.
- **Zoom:** two fingers pinch to zoom and move the picture, while one finger still draws and moves boxes and the crop frame; a second finger undoes what the first had just started. With no panel open, one finger moves a zoomed picture. A small button over the picture shows how far it is zoomed and takes it back to the whole picture. On a computer, Ctrl and the wheel or a trackpad pinch zoom ([stagezoom.ts](../packages/tool-sdk/src/stagezoom.ts)).
- Everything but Back and Save is in the bottom third, for one hand. Every control takes taps of 44 px. Words keep at least 4.5 : 1 against the dark ground. Labels may take two lines in a long language; they are never cut. Nothing slides when the device asks for less motion.

A computer keeps the layout it had: the rail of tools on the left, the picture in the middle, the panel on the right. On a phone that panel is still made, out of sight, and the bars use its controls, so both layouts do the same thing. [image-studio-phone.spec.ts](../tests/e2e/image-studio-phone.spec.ts) checks the phone layout, and [docs/design/studio-phone](design/studio-phone/) has its screenshots.

The bars, the menu and the zoom are shared by the studios: [phonebars.ts](../packages/tool-sdk/src/phonebars.ts), [phonebars.css](../packages/tool-sdk/src/phonebars.css) and [stagezoom.ts](../packages/tool-sdk/src/stagezoom.ts) in the tool SDK.

## PDF Studio on a phone

Under 64rem wide, PDF Studio is the same kind of dark editor once a PDF is open (manifest `phoneEditor`), with the same bars as Image Studio:

- **The bar on top:** Back (closes the editor; it asks first in the second bar when something was changed), Undo and Redo for page changes, three dots for what is rarely used (Preview, File name, Add files, Blank page, Split PDF, Start again), and a bright Export.
- **The row of tools at the bottom:** Pages, Edit, Sign, Compress, Lock and Clean (Compress was called Shrink at first; the owner asked whether it was compress, and it is, so it has the one name the site uses for that job). A second tap on the open tool hides its bar and line; a third shows them.
- **Pages:** the pages fill the screen, three across, scrolling. With none picked the bar has Add (files), Blank, Select (all) and Sort. A tap on a page picks it; then the slim line says "2 pages picked" with a cross that clears them, and the bar has Turn, Copy, Delete, Move, Extract and Split. Move and Sort show arrows between the pages: Sort picks up the page tapped, the arrow puts it down, and Done ends it.
- **Edit:** one page as large as the room allows, with "Page 3 of 12" and the page before and after on its corner. Two fingers zoom and move the page, while one finger places and moves what is added. The bar has Text, Picture (a photo of a signature works too), White out, Black out and Add (in the middle of the page); Remove and Clear join it when there is something to remove. While a text is chosen, its size and colour are the slim line.
- **Compress** is one slim line: the slider, and the new file's size at its right. **Lock** is one password field, which can be shown; typing a password locks the file, an empty field does not. **Clean** is a few words on what is removed and a switch. None of them has a second bar.
- **Export** makes the PDF in one press and shows the result, with Download, Share and what was done to the file. Preview and File name in the menu open the Export bar: Export PDF and Preview, with the file name in the slim line.
- **Sign:** the page as in Edit. The bar has Draw, Type, Photo and Every page. Draw and Type show the pad or the typed name over the page, with the inks, the two kinds of letters, Clear and Use in the bar and the name as the slim line; Use puts the signature in the middle of the page, where a finger moves it and its corner sizes it. Photo takes a photo of a signature on paper. Every page puts this page's signature on every other page, in the same place. The signature is made by the code Sign PDF uses ([signature.ts](../packages/tool-sdk/src/signature.ts)) and saved as a picture on the page.

Every control takes taps of 44 px, words keep at least 4.5 : 1 against the dark ground, and no word under an icon is cut in any of the six languages. A computer keeps its layout. [pdf-studio-phone.spec.ts](../tests/e2e/pdf-studio-phone.spec.ts) checks the phone layout, and [docs/design/pdf-studio-phone](design/pdf-studio-phone/) has its screenshots.

## The picture tools on a phone

Under 64rem wide, the single-job picture tools (Crop Image, Resize Image, Compress Image, Convert Image, HEIC to JPG, Blur Image, Remove Photo Location and Passport Photo) open a dark editor that fills the screen once a picture is chosen (manifest `phoneEditor`), built once in [phoneeditor.ts](../packages/tool-sdk/src/phoneeditor.ts) from the studios' bars:

- **A bar on top:** Back (closes the editor), the tool's short name, Undo where there is something to undo (Blur Image), three dots where the tool has rarely used things (add pictures, remove this picture, start again), and a bright Save.
- **The picture as large as it can be.** Two fingers zoom and move it where a frame or boxes are on it, while one finger moves the frame or draws. With several pictures, "2 of 5" with the one before and after sits on the picture's corner.
- **One bar of the tool's options at the bottom**, icon over one or two short words, scrolling sideways. There is no row of other tools: each does one job. **At most one slim line** above it, only where a number, a slider or a few words are needed.
- **One press on Save saves** the file with the settings as they are. The file is made in the background a moment after each change, so the press usually saves it at once. Then the same bar shows the other ways to save: Download again, Share, All as a ZIP for several pictures, and the kinds of file where the tool offers them. The slim line says the file's name, size and dimensions. When the file is not made yet, nothing is saved after the wait, because a phone may not count that as the press. The line says "Preparing…", and then Download is drawn bright, so one more tap always saves. A desktop window narrower than 64rem gets the same editor, and it works with a mouse.
- **Per tool:**
  - **Crop Image:** Free and every shape. Save is off while the frame is around the whole picture. The same shape tapped again gives the largest frame again.
  - **Resize Image:** Side, Percent, the ready sizes and More (the sizes for social media and screens). The line holds the number, its unit and the size it makes. A size from the list shows its frame on the picture, with the frame's size slider in the line.
  - **Compress Image:** no bar. The line holds the slider, the new size and the saving. JPG and WebP are in the Save bar.
  - **Convert Image and HEIC to JPG:** the kinds and Quality, which opens the quality slider in the line.
  - **Blur Image:** Faces, Black out, Blur, Pixels, Rectangle, Oval, Add, Remove and Remove all, as Image Studio's Blur. The face finder's download and its short answer are in the line, and the warning about blurred writing shows there once.
  - **Remove Photo Location:** no bar. The line says what was removed in a few words, and a tap opens the whole list.
  - **Passport Photo:** Country (the list in the line), Size (the frame's size slider) and Rules (the country's rules in the line). Otherwise the line shows the country and the photo's size, and the head guide stays on the photo. Save has the photo and the print sheet.
- The words that would explain each control on a computer are not shown. A very large picture is saved at the size a phone can draw, and only the Save bar's line says that size.

A computer keeps each tool's own layout. Each tool's spec and [accessibility.spec.ts](../tests/e2e/accessibility.spec.ts) check the phone layout, and [docs/design/image-tools-phone](design/image-tools-phone/) has its screenshots.

## The single-job PDF tools on a phone

Under 64rem wide, a PDF tool that shows files or pages is the same kind of dark editor once a file is open (manifest `phoneEditor`), built once in the shared PDF screen ([workspace.ts](../packages/pdf-engine/src/workspace.ts)) with the studios' bars. A computer keeps the layout it had.

- **The bar on top:** Back (closes the editor; it asks first in the bar when something was changed), the tool's name in a word or two, three dots for what is rarely used (File name, Use another PDF, Start again), and a bright Save.
- **One press on Save saves the file.** A moment after each change the file is made, so the press itself saves it; the result then says "Your PDF is saved" with Download again and Share, and the page is back. Pressed before the file is made, Save says "Preparing…" and the result offers Download: nothing is saved after a wait, because a phone may not count that as the tap. A job too large to make after every tap (many pictures, or pages drawn for print) is always made on the press. With nothing to save, Save says in the slim line what is missing.
- **The files or the pages fill the screen**, the pages three across, scrolling inside the editor. There are no headings and no paragraphs.
- **One bar of options at the bottom**, icon over one or two short words, scrolling sideways with the next one peeking in. **At most one slim line above it**, only for a count ("3 pages picked", with a cross that clears them), a field (the page numbers, the pages in each file, the file name) or a few words that are needed now (where the picked pages go, what is missing).
- **A tap on a page** does the tool's own job: it picks the page in Organize, Add Pages, JPG to PDF and Scan to PDF; marks it in Delete Pages, Split and PDF to JPG; turns it in Rotate. Picked pages are turned, deleted and moved from the bar; Move shows arrows between the pages. Where a tap marks or turns, **Arrange** in the bar switches to picking, so pages can be moved and turned there too, and Done switches back.
- **Per tool:** Merge has Add, Sort, Up, Down and Remove, the last three for the picked file. Split has Pick, Each page and Every N (its number is the slim line), Ranges, All and Arrange. Organize has Turn, Delete, Move, Add, Blank and All. Add Pages has Add and Blank, which put pages before the picked page or at the end, then Turn, Delete, Move and All. Delete Pages has All, Ranges and Arrange. Rotate has Left and Right (which way a tap turns), All left, All right, Undo and Arrange. PDF to JPG has JPG, PNG, the three sizes, All, Ranges and Arrange. JPG to PDF and Scan to PDF have Add, the three looks (Scan only), Sort, Turn, Delete, Move, Paper (which swaps the bar for the paper sizes and edges, Back first) and All.

Every control takes taps of 44 px, words keep at least 4.5 : 1 against the dark ground, and no word under an icon is cut in any of the six languages. [pdf-tools-phone.spec.ts](../tests/e2e/pdf-tools-phone.spec.ts) checks the phone layout and every job through it.

**The tools that work on one page at a time** (Edit PDF, Redact PDF, Sign PDF, Watermark PDF) get the same editor from [phone-shell.ts](../packages/pdf-engine/src/phone-shell.ts): the tool's own editor becomes the dark screen, its page moves to the middle, and the bars work the tool's own controls, which stay out of sight. The menu has Choose another PDF.

- **The page is as large as the room allows**, with "Page 3 of 12" and the page before and after on its corner. Two fingers zoom and move the page, while one finger still places and moves what is on it; a small button shows how far it is zoomed and takes it back.
- **Edit PDF:** Text, Picture, White out (what a tap on the page adds), Add (in the middle), Remove and Clear. While a text is chosen, its size and colour are the slim line.
- **Redact PDF:** Rectangle, Oval, Add, Remove and Clear. The slim line counts what is covered. The result, after Save, says that the covered parts were removed from the file and checked.
- **Sign PDF** shows the page at once. The bar has Draw, Type, Photo, Every page, Add and Remove. Draw and Type show the pad or the typed name over the page, with the inks, the two kinds of letters, Clear and Use in the bar and the name as the slim line; Use puts the signature in the middle of the page, where a finger moves it. Photo takes a photo of a signature on paper.
- **Watermark PDF:** the words are the slim line, and the page in the middle is the engine's own picture of the result. The bar has Place, Slant, Size, Colour and Strength, each of which opens its choices in the bar, Back first, and Ideas for the three ready words.

[pdf-page-tools-phone.spec.ts](../tests/e2e/pdf-page-tools-phone.spec.ts) checks these four.

**The tools with one setting** (Compress PDF, Protect PDF, Unlock PDF, Remove PDF Metadata, PDF to Text) use the same shell. They show a page of the PDF in the middle, which their computer screen does not, and the one thing they need is the slim line. A tool with one setting has no bar.

- **Compress PDF:** the page of the compressed copy, with the tool's own zoom. The slim line is the slider, with the new size and the saving beside it. The bar has Compressed, Original, Zoom and Fit. Save saves the copy that the slider made; the editor stays, and the bar then also has Again and Share. Add more PDFs is in the menu, and several PDFs keep their list. A PDF that cannot be made smaller says why in place of the page.
- **Protect PDF:** the slim line is the password, shown as it is typed, with an eye to hide it. There is one field, which is why it shows. A comma is refused under the field. A PDF that was opened with its password gets a few words instead, and Save makes the copy without one.
- **Unlock PDF:** the password is asked as on a computer. Once it is right, the editor shows the unlocked page and a few words, and Save makes the copy that opens without it. A computer shows the result at once.
- **Remove PDF Metadata:** the slim line says how many kinds of detail were found. Details shows the list over the page, and Attached says whether attached files go too.
- **PDF to Text:** the words fill the middle. The bar has All pages, One page, Marks and Copy; one page at a time has the pager on the corner. Save saves the text file at once and the editor stays, saying what was saved. A PDF of scanned pages is told for what it is, in place of the words.

[pdf-form-tools-phone.spec.ts](../tests/e2e/pdf-form-tools-phone.spec.ts) checks these five.

## The tool shelf

One shelf of tools everywhere (`/apps/`, `/tools/`, the homepage, the family pages; [ToolShelf.astro](../apps/web/src/components/ToolShelf.astro)):

- Every tool as an icon, in a box per kind of file, each box headed by a band in its colour.
- Each icon's one-line description is real text, linked by `aria-describedby`. It shows in a bubble on pointing or keyboard focus. A phone shows the icon and its name only.
- Pinned tools sit in their own box on top; a pinned tool shows only there. Tools are pinned by dragging, or with "Arrange" (pin, cross, move with a finger or the arrow keys) for phones and keyboards.
- **PDF Studio and Image Studio are pinned until a person changes a pin** ([default-pins.ts](../apps/web/src/lib/default-pins.ts)). From then on their own list is kept as it is, even an empty one.
- A tool without a page in the visitor's language shows "In English" under its name.
- A quick search above the shelf shows at most six tools as you type. What is typed is never stored or sent ([tool-search.spec.ts](../tests/e2e/tool-search.spec.ts)).

## The logo

The mark and the name are drawn from one definition ([brand.ts](../packages/ui/src/brand.ts)); the files are in [brand](brand/README.md). The name and logo are not covered by the code's licence ([TRADEMARKS.md](../TRADEMARKS.md)).
