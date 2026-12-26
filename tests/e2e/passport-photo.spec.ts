// SPDX-License-Identifier: AGPL-3.0-or-later
// Passport Photo: the photo comes out at the size in dots the chosen country asks for, and the print
// sheet is the size of the photo paper with the expected number of copies. The test photo is made up
// (1200 by 1600 dots of coloured noise), so no dot of it is white.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseFiles, inspectImage, openTool, phoneSave, readPixels, saved, watchNetwork, watchProblems } from './helpers';

const dots = (mm: number) => Math.round((mm / 25.4) * 600);

/** The sum of the three colours of a dot: 765 is white. */
function brightness(px: ReturnType<typeof readPixels>, xMm: number, yMm: number): number {
  const at = (dots(yMm) * px.width + dots(xMm)) * px.n;
  return px.data[at] + px.data[at + 1] + px.data[at + 2];
}

// The country chosen at the start comes from the browser's time zone, then its language, so each test sets both.
/** Downloads the photo or the print sheet: the page's buttons, or, on a phone, the phone editor's Save bar. */
async function download(page: Page, frame: FrameLocator, name: 'Download photo' | 'Download print sheet') {
  // On a phone one press on Save saves the photo; the print sheet is then in the Save bar.
  if ((await frame.locator('.pe').isVisible()) && !(await frame.locator('.studio__opt[data-opt="save-back"]').isVisible())) {
    const photo = await phoneSave(page, frame);
    if (name === 'Download photo') return photo;
  }
  return saved(page, () => frame.getByRole('button', { name }).click());
}
/** Chooses a country: the list in the page, or, on a phone with a photo open, the list in the phone editor's slim line. */
async function chooseCountry(frame: FrameLocator, id: string) {
  if (await frame.locator('.pe').isVisible()) {
    const back = frame.locator('.studio__opt[data-opt="save-back"]');
    if (await back.isVisible()) await back.click();
    if (!(await frame.locator('.pe__slim #pass-country').isVisible())) await frame.locator('.studio__opt[data-opt="country"]').click();
  }
  await frame.getByLabel('Country').selectOption(id);
}

test.describe('Passport Photo, in a browser set to London', () => {
  test.use({ timezoneId: 'Europe/London', locale: 'en-GB' });
  test('a UK photo is 35 by 45 mm at 600 dots per inch, and its print sheet holds eight copies on 4 by 6 inch paper', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'passport-photo');
    const network = watchNetwork(page);
    // London's time zone chooses the United Kingdom at the start.
    await expect(frame.getByLabel('Country')).toHaveValue('uk');
    await expect(frame.locator('#pass-guess')).toHaveText("Chosen from this device's time zone. Choose another if your passport is from somewhere else.");
    const facts = frame.locator('.passfacts');
    await expect(facts).toContainText('Sets the size that the United Kingdom asks for: 35 × 45 mm. Head 29 to 34 mm, from the chin to the crown of the head.');
    await expect(facts).toContainText('Background: plain cream or light grey. This tool does not change the background.');
    await expect(facts).toContainText('The passport office decides whether a photo is accepted.');
    await chooseFiles(frame, ['photo-upright.jpg']);
    await expect(frame.locator('.cropframe__guide svg')).toHaveCount(1);
    await expect(frame.locator('.passeditor .sizeline__extra')).toHaveText('827 × 1063');

    const photo = await download(page, frame, 'Download photo');
    expect(photo.name).toBe('passport-photo-uk-35x45mm.jpg');
    expect(inspectImage(photo.path)).toMatchObject({ width: 827, height: 1063, jpeg: true });
    // The file says it is 600 dots per inch, so it prints 35 by 45 mm.
    expect([...readFileSync(photo.path).subarray(13, 18)]).toEqual([1, 2, 88, 2, 88]);

    // A drawing of the sheet shows its eight copies.
    const preview = frame.locator('.passpaper');
    await expect(preview).toContainText('4 × 6 inch photo paper');
    await expect(preview).toContainText('8 copies');
    await expect(preview.locator('svg .passpaper__copy')).toHaveCount(8);
    await expect(frame.locator('#pass-sheet-note')).toContainText('8 copies on 4 × 6 inch photo paper');
    const inch = await download(page, frame, 'Download print sheet');
    expect(inch.name).toBe('passport-photos-uk-4x6in.jpg');
    expect(inspectImage(inch.path)).toMatchObject({ width: 3600, height: 2400, jpeg: true });
    // 152.4 by 101.6 mm, four across and two down, centred: the first copy starts 3.2 mm from the left and 4.8 mm from the top.
    const inchPx = readPixels(inch.path);
    for (let row = 0; row < 2; row++) for (let col = 0; col < 4; col++) expect(brightness(inchPx, 3.2 + col * 37 + 17.5, 4.8 + row * 47 + 22.5), `4x6 copy ${row},${col}`).toBeLessThan(700);
    expect(brightness(inchPx, 1, 1), 'the margin is white').toBeGreaterThan(750);
    expect(brightness(inchPx, 39.2, 27.3), 'the gap between copies is white').toBeGreaterThan(750);
    // A thin light grey cut line runs along the first copy's left edge, out to the top of the paper.
    const line = (x: number, y: number) => { const at = (y * inchPx.width + x) * inchPx.n; return inchPx.data[at] + inchPx.data[at + 1] + inchPx.data[at + 2]; };
    const left = dots(3.2) - 1;
    for (const y of [5, dots(30)]) {
      const darkest = Math.min(line(left - 1, y), line(left, y));
      expect(darkest, `the cut line at ${y}`).toBeLessThan(700);
      expect(darkest, 'light grey, not black').toBeGreaterThan(450);
    }
    // Only one paper: 10 by 15 cm is the same print.
    await expect(frame.getByRole('button', { name: /10 × 15/ })).toHaveCount(0);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

});

test.describe('Passport Photo, in a browser set to New Zealand', () => {
  test.use({ timezoneId: 'Pacific/Auckland', locale: 'en-NZ' });
  test('with no country of its own to match it starts on the United States, and an Indian photo is the 630 by 810 dot file with an eight-copy print sheet of 35 by 45 mm', async ({ page }) => {
    const frame = await openTool(page, 'passport-photo');
    await expect(frame.getByLabel('Country')).toHaveValue('usa');
    await expect(frame.locator('#pass-guess')).toHaveText('Chosen to start with. Choose the country that issues your passport.');
    // With no country chosen, a photo waits for one.
    await frame.getByLabel('Country').selectOption('');
    await expect(frame.locator('#pass-guess')).toBeHidden();
    await chooseFiles(frame, ['photo-upright.jpg']);
    await expect(frame.getByText('"photo-upright.jpg" is open. Choose a country above to place it.')).toBeVisible();
    await chooseCountry(frame, 'india');
    await expect(frame.locator('.passfacts')).toContainText('Sets the size that India asks for: 630 × 810 dots for the online form, and 35 × 45 mm printed. In it, the face takes up 80 to 85% of the photo.');
    await expect(frame.locator('.passfacts')).toContainText('A printed photo is not needed at a Passport Seva Kendra. Where one is, print it on photo paper: a computer print is not accepted.');
    await expect(frame.locator('.passfacts')).toContainText('Sources: hcigaborone.gov.in (High Commission of India) and passportindia.gov.in (Passport Seva instruction booklet)');
    await expect(frame.locator('.passfacts')).toContainText('Background: white.');
    await expect(frame.locator('.passeditor .sizeline__extra')).toHaveText('630 × 810');
    const photo = await download(page, frame, 'Download photo');
    expect(photo.name).toBe('passport-photo-india-630x810.jpg');
    expect(inspectImage(photo.path)).toMatchObject({ width: 630, height: 810, jpeg: true });
    // The print sheet: eight copies of 35 by 45 mm, four across and two down on 4 by 6 inch paper.
    await expect(frame.locator('#pass-sheet-note')).toContainText('8 copies on 4 × 6 inch photo paper, each 35 mm by 45 mm');
    const sheet = await download(page, frame, 'Download print sheet');
    expect(sheet.name).toBe('passport-photos-india-4x6in.jpg');
    expect(inspectImage(sheet.path)).toMatchObject({ width: 3600, height: 2400, jpeg: true });
    const px = readPixels(sheet.path);
    for (let row = 0; row < 2; row++) for (let col = 0; col < 4; col++) expect(brightness(px, 3.2 + col * 37 + 17.5, 4.8 + row * 47 + 22.5), `India copy ${row},${col}`).toBeLessThan(700);
  });

});

test.describe('Passport Photo, in a browser set to New York', () => {
  test.use({ timezoneId: 'America/New_York', locale: 'en-US' });
  test('a US photo is 2 by 2 inches, six fit on a sheet edge to edge, and Russia gets no head guide because its page gives no head size', async ({ page }) => {
    const frame = await openTool(page, 'passport-photo');
    await expect(frame.getByLabel('Country')).toHaveValue('usa');
    await chooseFiles(frame, ['photo-upright.jpg']);
    await expect(frame.locator('.passfacts')).toContainText('Sets the size that the United States asks for: 2 × 2 inches. Head 1 to 1 3/8 inches, from the bottom of the chin to the top of the head.');
    await expect(frame.locator('.passeditor .sizeline__extra')).toHaveText('1200 × 1200');
    // Six fit only with no gap and no margin, so they touch each other and the paper's edges.
    await expect(frame.locator('#pass-sheet-note')).toContainText('6 copies on 4 × 6 inch photo paper, each 2 × 2 inches, touching each other and the edges of the paper');
    await expect(frame.locator('#pass-sheet-note')).toContainText('without borderless enlarging');
    await expect(frame.locator('.passpaper svg .passpaper__copy')).toHaveCount(6);
    const sheet = await download(page, frame, 'Download print sheet');
    // Upright 4 by 6 inch paper: two across, three down, each copy 1200 dots square.
    expect(inspectImage(sheet.path)).toMatchObject({ width: 2400, height: 3600 });
    const px = readPixels(sheet.path);
    for (let row = 0; row < 3; row++) for (let col = 0; col < 2; col++) expect(brightness(px, col * 50.8 + 25.4, row * 50.8 + 25.4), `US copy ${row},${col}`).toBeLessThan(700);
    expect(brightness(px, 0.5, 0.5), 'the first copy reaches the corner of the paper').toBeLessThan(750);

    await chooseCountry(frame, 'russia');
    await expect(frame.locator('.passfacts')).toContainText("Russia's page gives no head size, so no head guide is drawn.");
    await expect(frame.locator('.cropframe__guide svg')).toHaveCount(0);
    await expect(frame.locator('.passeditor .sizeline__extra')).toHaveText('827 × 1063');
    // The words never promise acceptance.
    for (const text of [await frame.locator('.work').innerText(), await page.locator('main').innerText()]) expect(text).not.toMatch(/compliant|approved|guarantee/i);
  });
});

test.describe('Passport Photo on a phone', () => {
  test.use({ timezoneId: 'Europe/London', locale: 'en-GB' });
  test('the photo with its frame and head guide over the whole screen; Country, Size and Rules; the country and size in the line', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'The phone layout.');
    const frame = await openTool(page, 'passport-photo');
    await chooseFiles(frame, ['photo-upright.jpg']);
    await expect(frame.locator('.pe')).toBeVisible();
    await expect(frame.locator('.pe__name')).toHaveText('Passport');
    await expect(frame.locator('.pe__view .cropframe__guide svg')).toHaveCount(1);
    await expect(frame.locator('.pe__opts .studio__optlabel')).toHaveText(['Country', 'Size', 'Rules']);
    await expect(frame.locator('.pe__slim')).toContainText('United Kingdom · 35 × 45 mm');
    // Size: the frame's size slider in the line.
    await frame.locator('.studio__opt[data-opt="size"]').click();
    await expect(frame.getByRole('slider', { name: 'Frame size' })).toBeVisible();
    // Rules: what the country asks for, in the line.
    await frame.locator('.studio__opt[data-opt="rules"]').click();
    await expect(frame.locator('.pe__slim')).toContainText('The passport office decides whether a photo is accepted.');
    // Country: the list in the line; another country changes the frame and the line.
    await chooseCountry(frame, 'usa');
    await frame.locator('.studio__opt[data-opt="country"]').click();
    await expect(frame.locator('.pe__slim')).toContainText('United States · 2 × 2 inches');
    // Save: the photo and the print sheet.
    const file = await download(page, frame, 'Download photo');
    expect(file.name).toBe('passport-photo-usa-2x2in.jpg');
    await expect(frame.getByRole('button', { name: 'Download print sheet' })).toBeVisible();
  });
});
