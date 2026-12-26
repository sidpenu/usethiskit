// SPDX-License-Identifier: AGPL-3.0-or-later
// Accessibility: the automatic checks of axe-core (WCAG 2.1 A and AA rules)
// on every page and on the main states of every tool, plus the size of touch
// targets. Automatic checks find perhaps a third of real problems. They are a
// floor, not proof that the site is accessible.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { copyFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chooseFiles, edit, offlineReady, openTool, startSite, writeOfflineWorker } from './helpers';

const TOOLS = ['pdf-studio', 'edit-pdf', 'sign-pdf', 'merge-pdf', 'split-pdf', 'organize-pdf', 'delete-pdf-pages', 'add-pages-to-pdf', 'rotate-pdf', 'jpg-to-pdf', 'scan-to-pdf', 'pdf-to-jpg', 'pdf-to-text', 'compress-pdf', 'redact-pdf', 'remove-pdf-metadata', 'protect-pdf', 'unlock-pdf', 'watermark-pdf', 'image-studio', 'remove-photo-location', 'blur-image', 'crop-image', 'resize-image', 'passport-photo', 'compress-image', 'heic-to-jpg', 'convert-image', 'json-formatter', 'csv-to-json', 'password-generator'];
// The Spanish homepage, a Spanish trust page and a Spanish tool page are scanned too (docs/ARCHITECTURE.md#languages).
const PAGES = ['/', '/tools/', '/apps/', '/pdf-tools/', '/image-tools/', '/data-tools/', '/privacy/', '/open-source/', '/es/', '/es/privacy/', '/fr/tools/', '/hi/', '/ru/privacy/', '/ja/'];
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/**
 * The same scan, started by the page itself.
 *
 * In Firefox, as the test tool drives it, the browser crashes ("a content process crashed") when
 * the tool runs the scanner on the homepage after the offline copy has been made. It happens with
 * a window and without one, and whether or not the offline worker takes over the open page. It
 * does not happen when the page runs the very same scanner on its own: five runs out of five
 * finished. So that is how Firefox is checked here. The scanner and a few lines that start it are
 * added to a copy of the built site as two of its own files, and the test keeps its hands off the
 * page until the page reports that it has finished.
 */
async function scanFromInsideThePage(page: Page): Promise<string[]> {
  const fromAxe = createRequire(createRequire(import.meta.url).resolve('@axe-core/playwright'));
  const starter = `
(function () {
  var timer = setInterval(function () {
    var note = document.querySelector('[data-offline-ready]');
    if (!note || note.hidden) return;
    clearInterval(timer);
    var finish = function (found) {
      document.documentElement.setAttribute('data-scan', JSON.stringify(found));
      fetch('/__scan-finished').catch(function () {});
    };
    axe.run(document, { runOnly: { type: 'tag', values: ${JSON.stringify(RULES)} } }).then(
      function (results) {
        finish(results.violations.map(function (v) { return v.id + ' (' + v.impact + '): ' + v.help + ' [' + v.nodes.length + '] e.g. ' + v.nodes[0].target.join(' '); }));
      },
      function (error) { finish(['the scanner itself failed: ' + error.message]); }
    );
  }, 50);
})();
`;
  const site = await startSite((dist) => {
    copyFileSync(fromAxe.resolve('axe-core/axe.min.js'), join(dist, 'axe.min.js'));
    writeFileSync(join(dist, 'scan-self.js'), starter);
    edit(join(dist, 'index.html'), (html) => html.replace('</body>', '<script src="/axe.min.js"></script><script src="/scan-self.js"></script></body>'));
    // The homepage has changed, so its fingerprint in the offline worker has to be made again.
    writeOfflineWorker(dist);
  });
  try {
    await page.goto(`${site.origin}/`);
    // The page asks the server for this address when the scan is over. Until then the test does not touch the page.
    await expect.poll(() => site.asked.includes('/__scan-finished'), { timeout: 60_000, message: 'the page reported that its scan finished' }).toBe(true);
    await expect(page.locator('[data-offline-ready]')).toBeVisible();
    return JSON.parse((await page.evaluate(() => document.documentElement.getAttribute('data-scan'))) ?? '["the scan left no result"]');
  } finally {
    await site.remove();
  }
}

/** An option in the bar of a PDF tool's phone editor (packages/pdf-engine/src/workspace.ts and phone-shell.ts). */
const ppOpt = (frame: FrameLocator, id: string) => frame.locator(`.pp__bars .studio__opt[data-opt="${id}"]`);
/** One press on Save in a PDF tool's phone editor: the file was made ahead of the press, and the result says it is saved. */
async function ppSave(frame: FrameLocator, said: string) {
  await expect(frame.locator('.pp__save')).toHaveAttribute('data-ready', 'true');
  await frame.locator('.pp__save').click();
  await expect(frame.getByText(said)).toBeVisible();
}

async function check(page: Page, what: string) {
  const scan = () => new AxeBuilder({ page }).withTags(RULES).analyze();
  // In Firefox the checker sometimes loses its connection to the tool frame while it starts
  // ("Execution context was destroyed"). That is the test tool failing, not the page, so the scan is
  // tried once more. A real accessibility problem is never retried away: it is reported below.
  const results = await scan().catch((error) => {
    if (!/context was destroyed|Target page, context or browser has been closed/i.test(String(error))) throw error;
    test.info().annotations.push({ type: 'retried', description: `${what}: the accessibility scan was started twice` });
    return page.waitForTimeout(500).then(scan);
  });
  const found = results.violations.map((v) => `${v.id} (${v.impact}): ${v.help} [${v.nodes.length}] e.g. ${v.nodes[0].target.join(' ')}`);
  expect(found, `${what}: accessibility problems found by axe`).toEqual([]);
}

/** Opens a tool of Image Studio. On a phone a second tap on the open tool would hide its bar, so it is tapped only when needed. */
async function studioTool(frame: FrameLocator, id: string) {
  const button = frame.locator(`.studio__tool[data-tool="${id}"]`);
  if ((await button.getAttribute('aria-pressed')) === 'true' && (await frame.locator('.studio__opts, .studio__slim').filter({ visible: true }).count()) > 0) return;
  await button.click();
}

/** Opens a tool of PDF Studio's phone editor. A second tap on the open tool would hide its bar, so it is tapped only when needed. */
async function pdfTool(frame: FrameLocator, id: string) {
  const button = frame.locator(`.st-ptool[data-tool="${id}"]`);
  if ((await button.getAttribute('aria-pressed')) === 'true') return;
  await button.click();
}

test.describe('accessibility checks', () => {
  // In Firefox the scanner now and then closes the test tab while it reads the sealed frame (seen in about
  // 1 scan in 14, never in Chromium or WebKit). That is the test tool failing, not the page, so a scan that
  // dies is run again. The test report marks such a run as "flaky", and docs/VALIDATION-REPORT.md says so.
  test.describe.configure({ retries: 2 });

  // One page per test. Scanning several pages in a row in one Firefox tab made the test tool lose the tab.
  for (const path of PAGES) {
    test(`page ${path}`, async ({ page }) => {
      await page.goto(path);
      await check(page, path);
    });
  }

  test('page /, once the "ready offline" note is showing', async ({ page, browserName }) => {
    if (browserName === 'firefox') {
      // See scanFromInsideThePage: here the test tool's own scan crashes Firefox, so the page scans itself.
      test.info().annotations.push({ type: 'scanned by the page itself', description: 'Firefox' });
      expect(await scanFromInsideThePage(page), '/ with the offline note: accessibility problems found by axe').toEqual([]);
      return;
    }
    await page.goto('/');
    await offlineReady(page);
    await check(page, '/ with the offline note');
  });

  test('page /, while its pinned tools are arranged', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'The test tool crashes Firefox when it scans the homepage with its offline copy made (see scanFromInsideThePage).');
    await page.goto('/');
    await page.getByRole('button', { name: 'Arrange' }).click();
    await expect(page.getByRole('button', { name: 'Save' })).toBeFocused();
    await check(page, '/ while arranging the pinned tools');
  });

  test('tool page /es/merge-pdf/, in Spanish, with the tool empty', async ({ page }) => {
    await page.goto('/es/merge-pdf/');
    await expect(page.locator('.toolframe.is-ready')).toBeVisible();
    await expect(page.frameLocator('iframe.toolframe__frame').locator('.work')).toBeVisible();
    await check(page, '/es/merge-pdf/');
  });

  test('page /merge-pdf/ with the hint offering Spanish, and the language list open', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'es-ES' });
    const page = await context.newPage();
    try {
      await page.goto('/merge-pdf/');
      await expect(page.locator('[data-langhint]')).toBeVisible();
      await page.locator('.a-top summary.langpick__btn').click();
      await expect(page.locator('.a-top .langpick__menu')).toBeVisible();
      await check(page, '/merge-pdf/ with the hint and the language list');
    } finally {
      await context.close();
    }
  });

  for (const id of TOOLS) {
    test(`tool page /${id}/, with the tool empty`, async ({ page }) => {
      await openTool(page, id);
      await check(page, `/${id}/`);
    });
  }

  // One test per screen, each on a fresh page.
  // A screen gets told whether it runs on a phone, where some tools have a layout of their own. A fourth entry, 'phone',
  // marks a screen that only phones have, and 'computer' one that only computers have.
  const screens: [string, string, (frame: FrameLocator, phone: boolean) => Promise<void>, ('phone' | 'computer')?][] = [
    ['Merge PDF with files and a password prompt', 'merge-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf', 'locked.pdf']);
      await expect(frame.locator('.pwrow')).toBeVisible();
    }],
    ['Merge PDF result', 'merge-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf']);
      if (phone) {
        // One press on Save saves the file that was made ahead of the press.
        await expect(frame.locator('.pp__save')).toHaveAttribute('data-ready', 'true');
        await frame.locator('.pp__save').click();
        await expect(frame.getByText('Your PDF is saved')).toBeVisible();
        return;
      }
      await frame.getByRole('button', { name: 'Merge 2 files' }).click();
      await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    }],
    ['Organize PDF while moving a page', 'organize-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf']);
      if (phone) {
        await frame.locator('.pp-card .pagecard__main').nth(1).click();
        await ppOpt(frame, 'move').click();
        await expect(frame.locator('.pagecard__slot').first()).toBeVisible();
        return;
      }
      await frame.getByRole('button', { name: 'Move page 2 of file A', exact: true }).press('Enter');
      await expect(frame.getByText('Moving this page')).toBeVisible();
    }],
    // The single-job PDF tools on a phone are a dark editor (docs/DESIGN.md): the bar of options, and at most one slim line.
    ['Merge PDF on a phone, with a file picked', 'merge-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf', 'charlie.pdf']);
      await frame.locator('.pp-file').nth(1).click();
      await expect(ppOpt(frame, 'up')).toBeEnabled();
    }, 'phone'],
    ['Organize PDF on a phone, two pages picked', 'organize-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('.pp-card .pagecard__main').nth(0).click();
      await frame.locator('.pp-card .pagecard__main').nth(2).click();
      await expect(frame.locator('.studio__slim')).toContainText('2 pages picked');
    }, 'phone'],
    ['Add Pages to PDF on a phone, a page picked and a blank page added', 'add-pages-to-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('.pp-card .pagecard__main').nth(1).click();
      await ppOpt(frame, 'blank').click();
      await expect(frame.locator('.pp-card')).toHaveCount(4);
    }, 'phone'],
    ['Delete PDF Pages on a phone, two pages to remove', 'delete-pdf-pages', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('.pp-card .pagecard__main').nth(0).click();
      await frame.locator('.pp-card .pagecard__main').nth(1).click();
      await expect(frame.locator('.studio__slim')).toContainText('2 pages to remove');
    }, 'phone'],
    ['Delete PDF Pages on a phone, the ranges field with page numbers that do not exist', 'delete-pdf-pages', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await ppOpt(frame, 'ranges').click();
      await frame.getByLabel('Pages to remove').fill('2, 9');
      await frame.getByRole('button', { name: 'Select', exact: true }).click();
      await expect(frame.locator('.pp__problem')).toContainText('from 1 to 3');
    }, 'phone'],
    ['Split PDF on a phone, every two pages', 'split-pdf', async (frame) => {
      await chooseFiles(frame, ['long.pdf']);
      await ppOpt(frame, 'make-every').click();
      await expect(frame.getByLabel('Pages in each file')).toBeVisible();
    }, 'phone'],
    ['Split PDF on a phone, arranging the pages', 'split-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await ppOpt(frame, 'arrange').click();
      await frame.locator('.pp-card .pagecard__main').nth(2).click();
      await expect(ppOpt(frame, 'done')).toBeVisible();
    }, 'phone'],
    ['Rotate PDF on a phone, a page turned', 'rotate-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('.pp-card .pagecard__main').first().click();
      await expect(frame.locator('.studio__slim')).toContainText('1 page turned');
    }, 'phone'],
    ['PDF to JPG on a phone, PNG and small', 'pdf-to-jpg', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await ppOpt(frame, 'png').click();
      await ppOpt(frame, 'size-96').click();
      await expect(frame.locator('.studio__slim')).toContainText('3 pages picked');
    }, 'phone'],
    ['Scan to PDF on a phone, black and white', 'scan-to-pdf', async (frame) => {
      await chooseFiles(frame, ['page-1.png', 'page-2.png']);
      await ppOpt(frame, 'look-ink').click();
      await expect(ppOpt(frame, 'look-ink')).toHaveAttribute('aria-pressed', 'true');
    }, 'phone'],
    ['Scan to PDF on a phone, the paper sizes', 'scan-to-pdf', async (frame) => {
      await chooseFiles(frame, ['page-1.png', 'page-2.png']);
      await ppOpt(frame, 'paper').click();
      await ppOpt(frame, 'paper-a4').click();
      await expect(ppOpt(frame, 'edge-24')).toBeVisible();
    }, 'phone'],
    ['JPG to PDF on a phone, the paper sizes', 'jpg-to-pdf', async (frame) => {
      await chooseFiles(frame, ['photo-wide.jpg', 'photo-tall.png']);
      await ppOpt(frame, 'paper').click();
      await ppOpt(frame, 'paper-a4').click();
      await expect(ppOpt(frame, 'edge-24')).toBeVisible();
    }, 'phone'],
    ['Rotate PDF on a phone, the menu, the file name and the question on Back', 'rotate-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('.pp-card .pagecard__main').first().click();
      await frame.locator('.studio__menubtn').click();
      await frame.getByRole('menuitem', { name: 'File name' }).click();
      await expect(frame.getByLabel('File name')).toBeVisible();
      await frame.getByRole('button', { name: 'Close the editor' }).click();
      await expect(ppOpt(frame, 'keep')).toBeVisible();
      await frame.locator('.studio__menubtn').click();
      await expect(frame.getByRole('menuitem')).toHaveCount(3);
    }, 'phone'],
    ['Remove Photo Location with two cleaned photos and a refused file', 'remove-photo-location', async (frame, phone) => {
      await chooseFiles(frame, ['photo-phone.jpg', 'photo-phone-2.jpg', 'photo-tall.png']);
      await expect(frame.locator('.photorow.is-done')).toHaveCount(2);
      // On a phone, the phone editor with the whole list of what was removed opened.
      if (phone) {
        await frame.locator('.pe__found').click();
        await expect(frame.locator('.pe__found')).toHaveAttribute('aria-expanded', 'true');
      } else await expect(frame.locator('.notice')).toBeVisible();
    }],
    ['Blur Image with two boxes and the blur warning', 'blur-image', async (frame, phone) => {
      await chooseFiles(frame, ['secret-shot.png']);
      await frame.getByRole('button', { name: 'Add a box' }).click();
      await frame.getByRole('button', { name: 'Add a box' }).click();
      // On a phone Blur is chosen at the start; Black out then Blur shows the warning in the slim line.
      if (phone) await frame.getByRole('button', { name: 'Black out' }).click();
      await frame.getByRole('button', { name: 'Blur', exact: true }).click();
      await expect(frame.locator('.boxlayer__box')).toHaveCount(2);
      await expect(frame.locator(phone ? '.pe__slim' : '.notice')).toContainText('Blurred or pixelated writing');
    }],
    ['Blur Image result', 'blur-image', async (frame, phone) => {
      await chooseFiles(frame, ['secret-shot.png']);
      await frame.getByRole('button', { name: 'Add a box' }).click();
      if (phone) {
        // The Save bar, with the file's name and size in the line.
        await frame.locator('.pe__save').click();
        await expect(frame.locator('.studio__opt[data-opt="download"]')).toBeVisible();
      } else {
        await frame.getByRole('button', { name: 'Hide this part' }).click();
        await expect(frame.getByText('Your picture is ready')).toBeVisible();
      }
    }],
    ['Redact PDF with a box on the page', 'redact-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.getByRole('button', { name: 'Add a box' }).click();
      await expect(frame.locator('.boxlayer__box')).toHaveCount(1);
    }],
    ['Redact PDF result', 'redact-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.getByRole('button', { name: 'Add a box' }).click();
      if (phone) return ppSave(frame, 'Your PDF is saved');
      await frame.getByRole('button', { name: 'Redact this part' }).click();
      await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    }],
    ['Redact PDF asking for a password', 'redact-pdf', async (frame) => {
      await chooseFiles(frame, ['locked.pdf']);
      await expect(frame.locator('.pwrow')).toBeVisible();
    }],
    ['Remove PDF Metadata with the details listed', 'remove-pdf-metadata', async (frame, phone) => {
      await chooseFiles(frame, ['details.pdf']);
      // On a phone the list is shown over the page, from Details in the bar.
      if (phone) await ppOpt(frame, 'details').click();
      await expect(frame.locator('.metalist:visible')).toHaveCount(1);
    }],
    ['Remove PDF Metadata result', 'remove-pdf-metadata', async (frame, phone) => {
      await chooseFiles(frame, ['details.pdf']);
      if (phone) return ppSave(frame, 'Your PDF is saved');
      await frame.getByRole('button', { name: 'Remove these details' }).click();
      await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    }],
    ['Protect PDF with two passwords that differ', 'protect-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      if (phone) {
        // A phone has one field, shown as it is typed: what it refuses is said under it.
        await frame.locator('#pp-password').fill('four, words');
        await expect(frame.locator('.pp__problem')).toContainText('comma');
        return;
      }
      await frame.getByLabel('Password', { exact: true }).fill('four words in a row');
      await frame.getByLabel('Type it again').fill('four words');
      await expect(frame.locator('.lockstate')).toContainText('not the same');
    }],
    // On a phone Sign PDF shows the page at once: Draw and Type in its bar show the pad or the typed name over the page,
    // and Use puts the signature in the middle of the page.
    ['Sign PDF, drawing the signature', 'sign-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      if (phone) {
        await ppOpt(frame, 'draw').click();
        await expect(frame.locator('.pp__over .signpad__canvas')).toBeVisible();
        return;
      }
      await expect(frame.getByRole('heading', { name: 'Make your signature' })).toBeVisible();
    }],
    ['Sign PDF, typing the signature', 'sign-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await (phone ? ppOpt(frame, 'type') : frame.getByRole('button', { name: 'Type', exact: true })).click();
      await frame.getByLabel('Your name').fill('Alex Morgan');
    }],
    ['Sign PDF with the signature on the page', 'sign-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await (phone ? ppOpt(frame, 'type') : frame.getByRole('button', { name: 'Type', exact: true })).click();
      await frame.getByLabel('Your name').fill('Alex Morgan');
      await frame.getByRole('button', { name: 'Use this signature' }).click();
      if (!phone) await frame.getByRole('button', { name: 'Add in the middle' }).click();
      await expect(frame.locator('.boxlayer__box.is-signature')).toHaveCount(1);
    }],
    ['Sign PDF result', 'sign-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await (phone ? ppOpt(frame, 'type') : frame.getByRole('button', { name: 'Type', exact: true })).click();
      await frame.getByLabel('Your name').fill('Alex Morgan');
      await frame.getByRole('button', { name: 'Use this signature' }).click();
      if (phone) {
        await expect(frame.locator('.boxlayer__box.is-signature')).toHaveCount(1);
        return ppSave(frame, 'Your signed PDF is saved');
      }
      await frame.getByRole('button', { name: 'Add in the middle' }).click();
      await frame.getByRole('button', { name: 'Save the signed PDF' }).click();
      await expect(frame.getByText('Your signed PDF is ready')).toBeVisible();
    }],
    ['PDF to Text with the words of three pages', 'pdf-to-text', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await expect(frame.getByLabel('The words of the PDF')).toHaveValue(/ALPHA page 3/);
    }],
    ['PDF to Text, one page at a time', 'pdf-to-text', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.getByRole('button', { name: 'One page at a time' }).click();
      await expect(frame.getByLabel('The words of the PDF')).toHaveValue('ALPHA page 1');
    }],
    ['PDF to Text with a scanned PDF', 'pdf-to-text', async (frame) => {
      await chooseFiles(frame, ['scan-two.pdf']);
      await expect(frame.getByText('This PDF is made of pictures of pages')).toBeVisible();
    }],
    ['Watermark PDF with words on the page', 'watermark-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('#mark-words').fill('Copy for Alex Morgan');
      await expect(frame.locator('.editpage')).toHaveAttribute('alt', /with the watermark/);
    }],
    ['Watermark PDF on a phone, the places in the bar', 'watermark-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('#mark-words').fill('Draft');
      await ppOpt(frame, 'position').click();
      await ppOpt(frame, 'position-top').click();
      await expect(ppOpt(frame, 'position-top')).toHaveAttribute('aria-pressed', 'true');
    }, 'phone'],
    ['Redact PDF on a phone, the question on Back and the menu', 'redact-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await ppOpt(frame, 'add').click();
      await frame.getByRole('button', { name: 'Close the editor' }).click();
      await expect(ppOpt(frame, 'keep')).toBeVisible();
      await frame.locator('.studio__menubtn').click();
      await expect(frame.getByRole('menuitem')).toHaveCount(1);
    }, 'phone'],
    ['Watermark PDF result', 'watermark-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('#mark-words').fill('Draft');
      if (phone) return ppSave(frame, 'Your watermarked PDF is saved');
      await frame.getByRole('button', { name: 'Add the watermark' }).click();
      await expect(frame.getByText('Your watermarked PDF is ready')).toBeVisible();
    }],
    ['Unlock PDF asking for the password', 'unlock-pdf', async (frame) => {
      await chooseFiles(frame, ['locked.pdf']);
      await expect(frame.locator('.pwrow__input')).toBeVisible();
    }],
    ['Unlock PDF on a phone, the unlocked page before the copy is saved', 'unlock-pdf', async (frame) => {
      await chooseFiles(frame, ['locked.pdf']);
      await frame.locator('.pwrow__input').fill('open-sesame');
      await frame.getByRole('button', { name: 'Open' }).click();
      await expect(frame.locator('.pp__view img[src]')).toBeVisible();
    }, 'phone'],
    ['Unlock PDF result', 'unlock-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['locked.pdf']);
      await frame.locator('.pwrow__input').fill('open-sesame');
      await frame.getByRole('button', { name: 'Open' }).click();
      if (phone) return ppSave(frame, 'Your unlocked PDF is saved');
      await expect(frame.getByText('Your PDF now opens without a password')).toBeVisible();
    }],
    ['Unlock PDF with a PDF that has no password', 'unlock-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await expect(frame.getByText('nothing to remove')).toBeVisible();
    }],
    ['Protect PDF result', 'protect-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      if (phone) {
        await frame.locator('#pp-password').fill('four words in a row');
        return ppSave(frame, 'Your locked PDF is saved');
      }
      await frame.getByLabel('Password', { exact: true }).fill('four words in a row');
      await frame.getByLabel('Type it again').fill('four words in a row');
      await frame.getByRole('button', { name: 'Lock this PDF' }).click();
      await expect(frame.getByText('Your locked PDF is ready')).toBeVisible();
    }],
    ['Compress PDF with the size worked out', 'compress-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['scan.pdf']);
      await expect(frame.locator('.smallresult .sizeline__saved')).toContainText('% smaller');
      // On a phone the page of the compressed copy is in the middle, and the size is beside the slider.
      if (phone) await expect(frame.locator('.pp__bars .studio__slimvalue')).toContainText('%');
    }],
    ['Compress PDF on a phone, saved, with the original shown zoomed in', 'compress-pdf', async (frame) => {
      await chooseFiles(frame, ['scan.pdf']);
      await expect(frame.locator('.pp__save')).toHaveAttribute('data-ready', 'true');
      await frame.locator('.pp__save').click();
      await expect(ppOpt(frame, 'again')).toBeVisible();
      await ppOpt(frame, 'original').click();
      await ppOpt(frame, 'zoom').click();
      await expect(ppOpt(frame, 'fit')).toBeEnabled();
    }, 'phone'],
    ['PDF to Text on a phone, a page at a time, saved as a text file', 'pdf-to-text', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await ppOpt(frame, 'one').click();
      await frame.locator('.pp__save').click();
      await expect(frame.locator('.pp__bars .studio__slim')).toContainText('Saved as alpha-page-1.txt.');
    }, 'phone'],
    ['Compress PDF with several PDFs, one of them locked', 'compress-pdf', async (frame) => {
      await chooseFiles(frame, ['scan.pdf', 'long.pdf', 'locked.pdf']);
      await expect(frame.locator('.manyrow')).toHaveCount(3);
      await expect(frame.locator('.manytotal .sizeline__saved')).toContainText('% smaller', { timeout: 60_000 });
      await expect(frame.getByLabel('Password for locked.pdf')).toBeVisible();
    }],
    ['Password Generator checking a weak password', 'password-generator', async (frame) => {
      await frame.getByRole('button', { name: 'Check a password' }).click();
      await frame.getByLabel('Password to check').fill('P@ssw0rd2024');
      await expect(frame.locator('.pwreasons')).toBeVisible();
    }],
    ['CSV to JSON with a table converted', 'csv-to-json', async (frame) => {
      await frame.getByRole('button', { name: 'Example' }).click();
      await expect(frame.locator('#csv-status')).toContainText('2 rows');
    }],
    // The single-job picture tools on a phone have the phone editor (docs/DESIGN.md): one bar of options, a slim line
    // where a number or a slider is needed, and Save, which shows the ways to save. Each of those states is scanned.
    ['Resize Image with two pictures', 'resize-image', async (frame, phone) => {
      await chooseFiles(frame, ['photo-wide.jpg', 'photo-tall.png']);
      if (phone) await frame.locator('.studio__opt[data-opt="percent"]').click();
      else await frame.getByRole('button', { name: 'By percent' }).click();
      await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('2 pictures');
      if (phone) await expect(frame.locator('#pe-number')).toBeVisible();
    }],
    ['Resize Image, the sizes for social media and screens', 'resize-image', async (frame) => {
      await chooseFiles(frame, ['photo-wide.jpg']);
      await frame.locator('.studio__opt[data-opt="more"]').click();
      await expect(frame.locator('.studio__opt[data-opt="more-back"]')).toBeVisible();
    }, 'phone'],
    ['Compress Image with two pictures', 'compress-image', async (frame, phone) => {
      await chooseFiles(frame, ['photo-wide.jpg', 'photo-tall.png']);
      await expect(frame.locator('.picrow img')).toHaveCount(2);
      if (phone) await expect(frame.locator('#pe-step')).toBeVisible();
    }],
    ['Compress Image, the Save bar with the kinds', 'compress-image', async (frame) => {
      await chooseFiles(frame, ['photo-wide.jpg', 'photo-tall.png']);
      await expect(frame.locator('.picrow img')).toHaveCount(2);
      await frame.locator('.pe__save').click();
      await expect(frame.locator('.studio__opt[data-opt="all"]')).toBeVisible();
      await expect(frame.locator('.pe__slim')).toContainText(/[KM]B/);
    }, 'phone'],
    ['HEIC to JPG with two photos', 'heic-to-jpg', async (frame, phone) => {
      await chooseFiles(frame, ['IMG_4021.heic', 'IMG_4023.heic']);
      await expect(frame.locator('.picrow img')).toHaveCount(2);
      // On a phone, with the quality slider open.
      if (phone) await frame.locator('.studio__opt[data-opt="quality"]').click();
      if (phone) await expect(frame.locator('#pe-step')).toBeVisible();
    }],
    ['Convert Image with three pictures, saving as PNG', 'convert-image', async (frame, phone) => {
      await chooseFiles(frame, ['photo-wide.jpg', 'see-through.png', 'IMG_4021.heic']);
      await expect(frame.locator('.picrow img')).toHaveCount(3);
      if (phone) await frame.locator('.pe__opts').getByRole('button', { name: 'PNG', exact: true }).click();
      else await frame.getByRole('group', { name: 'Kind of picture to save' }).getByRole('button', { name: 'PNG', exact: true }).click();
      await expect(frame.locator('.picrow button[aria-label^="Download "][aria-label$=".png"]')).toHaveCount(3);
    }],
    ['Crop Image with a square frame on a picture', 'crop-image', async (frame, phone) => {
      await chooseFiles(frame, ['scene.png']);
      await expect(frame.locator('.cropbox__frame')).toBeVisible();
      await frame.locator('.cropshapes:visible, .pe__opts:visible').getByRole('button', { name: '1:1', exact: true }).click();
      await frame.locator('.cropbox__frame').focus();
      await frame.owner().page().keyboard.press('-');
      if (phone) await expect(frame.locator('.pe__save')).toBeEnabled();
      else await expect(frame.getByRole('button', { name: 'Largest frame' })).toBeVisible();
    }],
    ['Crop Image with the cropped picture ready', 'crop-image', async (frame, phone) => {
      await chooseFiles(frame, ['see-through.png']);
      await expect(frame.locator('.cropbox__frame')).toBeVisible();
      await frame.locator('.cropshapes:visible, .pe__opts:visible').getByRole('button', { name: '1:1', exact: true }).click();
      if (phone) {
        // The Save bar, with the file's name and size in the line.
        await frame.locator('.pe__save').click();
        await expect(frame.locator('.studio__opt[data-opt="download"]')).toBeVisible();
      } else {
        await frame.getByRole('button', { name: 'Crop picture' }).click();
        await expect(frame.locator('.cropdone__picture')).toBeVisible();
      }
    }],
    // Image Studio on a phone has its own editor (docs/DESIGN.md): the picked tool's options are a second bar, a slim line
    // holds the one slider or number, and Save is on the top bar. Each of those states is scanned on its own.
    ['Image Studio cropping', 'image-studio', async (frame, phone) => {
      await chooseFiles(frame, ['scene.png']);
      if (phone) await studioTool(frame, 'crop');
      await frame.getByRole('button', { name: '4:3' }).click();
      await expect(frame.locator('.cropbox__frame')).toBeVisible();
      if (phone) await expect(frame.locator('.studio__opt[data-opt="ratio-4:3"]')).toHaveAttribute('aria-pressed', 'true');
    }],
    ['Image Studio rotating, with Straighten open', 'image-studio', async (frame, phone) => {
      await chooseFiles(frame, ['scene.png']);
      if (phone) {
        await studioTool(frame, 'rotate');
        await frame.locator('.studio__opt[data-opt="straighten"]').click();
        await expect(frame.locator('.studio__slim').getByRole('slider', { name: 'Straighten' })).toBeVisible();
      } else {
        await frame.locator('.studio__tool[data-tool="rotate"]').click();
        await expect(frame.getByRole('slider', { name: 'Straighten' })).toBeVisible();
      }
    }],
    ['Image Studio adjusting', 'image-studio', async (frame, phone) => {
      await chooseFiles(frame, ['scene.png']);
      await studioTool(frame, 'adjust');
      // On a phone the looks are behind Looks, in the same bar.
      if (phone) await frame.locator('.studio__opt[data-opt="looks"]').click();
      await frame.getByRole('button', { name: 'Warmer' }).click();
      // By id, not by label: in Firefox, after getByLabel finds a control inside the sealed frame, the test tool's
      // link to Firefox fails ("WeakMap key null") and the browser shuts down during the scan. Found 8 December
      // 2026: the same screen found by id scans clean in all five targets. The labels themselves are checked by
      // the scan and by image-studio.spec.ts in the other browsers.
      await expect(frame.locator('#studio-warmth')).toHaveValue('40');
    }],
    ['Image Studio adjusting with one slider open', 'image-studio', async (frame) => {
      await chooseFiles(frame, ['scene.png']);
      await studioTool(frame, 'adjust');
      await frame.locator('.studio__opt[data-opt="warmth"]').click();
      await frame.locator('#studio-m-warmth').fill('25');
      await expect(frame.locator('.studio__slim .studio__slimvalue')).toHaveText('+25');
    }, 'phone'],
    ['Image Studio hiding a part', 'image-studio', async (frame) => {
      await chooseFiles(frame, ['scene.png']);
      await studioTool(frame, 'hide');
      await frame.getByRole('button', { name: 'Add a box' }).click();
      await expect(frame.locator('.boxlayer__box')).toHaveCount(1);
    }],
    ['Image Studio resizing', 'image-studio', async (frame, phone) => {
      await chooseFiles(frame, ['scene.png']);
      await studioTool(frame, 'resize');
      // By id, not by label: see "Image Studio adjusting". On a phone the number is in the slim line.
      await expect(frame.locator(phone ? '#studio-m-number' : '#studio-number')).toBeVisible();
      if (phone) await expect(frame.locator('.studio__slim .studio__slimvalue')).toHaveText(/\d+ × \d+/);
    }],
    ['Image Studio compressing', 'image-studio', async (frame) => {
      await chooseFiles(frame, ['scene.png']);
      await studioTool(frame, 'compress');
      await expect(frame.locator('#studio-m-quality')).toBeVisible();
      await expect(frame.locator('.studio__slim .studio__slimvalue')).toContainText(/[KM]B/);
    }, 'phone'],
    ['Image Studio saving two pictures', 'image-studio', async (frame, phone) => {
      await chooseFiles(frame, ['scene.png', 'photo-tall.png']);
      if (phone) {
        // Save is on the top bar; its options are the second bar, the size in the slim line.
        await frame.locator('.studio__savetop').click();
        await expect(frame.locator('.studio__opt[data-opt="download"]')).toBeVisible();
        await expect(frame.locator('.studio__slim')).toContainText(/[KM]B/);
      } else {
        await studioTool(frame, 'save');
        await expect(frame.locator('.studio__saveinfo')).toContainText(/[KM]B/);
      }
    }],
    ['Image Studio with the menu behind the three dots open', 'image-studio', async (frame) => {
      await chooseFiles(frame, ['scene.png', 'photo-tall.png']);
      // One change, so Start over is in the menu too.
      await studioTool(frame, 'rotate');
      await frame.locator('.studio__opt[data-opt="left"]').click();
      await frame.locator('.studio__menubtn').click();
      await expect(frame.getByRole('menuitem')).toHaveCount(3);
    }, 'phone'],
    ['Resize Image with a size from the list and its frame', 'resize-image', async (frame, phone) => {
      await frame.getByLabel('Choose a size').selectOption('instagram-square');
      await chooseFiles(frame, ['quadrants.png']);
      await expect(frame.locator('.pictemplate .sizeline__extra')).toHaveText('1080 × 1080');
      // On a phone the frame's size slider is the slim line.
      if (phone) await expect(frame.locator('.pe__slim .cropframe__size')).toBeVisible();
    }],
    ['Passport Photo with a country, a photo and the head guide', 'passport-photo', async (frame) => {
      await frame.getByLabel('Country').selectOption('uk');
      await chooseFiles(frame, ['photo-upright.jpg']);
      await expect(frame.locator('.passeditor .sizeline__extra')).toHaveText(/^[0-9]+ × [0-9]+$/);
    }],
    ['Passport Photo with the country list and then the rules in the slim line', 'passport-photo', async (frame) => {
      await frame.getByLabel('Country').selectOption('uk');
      await chooseFiles(frame, ['photo-upright.jpg']);
      await frame.locator('.studio__opt[data-opt="country"]').click();
      await expect(frame.locator('.pe__slim #pass-country')).toBeVisible();
      await frame.locator('.studio__opt[data-opt="rules"]').click();
      await expect(frame.locator('.pe__slim')).toContainText('The passport office decides');
    }, 'phone'],
    ['Passport Photo, the Save bar', 'passport-photo', async (frame) => {
      await frame.getByLabel('Country').selectOption('uk');
      await chooseFiles(frame, ['photo-upright.jpg']);
      await expect(frame.locator('.pe__save')).toBeEnabled();
      await frame.locator('.pe__save').click();
      await expect(frame.locator('.studio__opt[data-opt="sheet"]')).toBeVisible();
    }, 'phone'],
    // PDF Studio on a phone has its own editor (docs/DESIGN.md): the open tool's options are a second bar, a slim line holds
    // the one slider or field, and Export is on the top bar. Each of those states is scanned on its own.
    ['PDF Studio, pages with a selection', 'pdf-studio', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('.st-card .pagecard__main').nth(1).click();
      await expect(frame.locator('.st-count')).toHaveText('1 page selected');
      if (phone) await expect(frame.locator('.studio__slim')).toContainText('1 page picked');
    }],
    ['PDF Studio, every setting on and two passwords that differ', 'pdf-studio', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      if (phone) {
        // On a phone one password field, which can be shown: a comma is the problem that can still happen.
        await pdfTool(frame, 'shrink');
        await frame.locator('#studio-m-level').fill('60');
        await pdfTool(frame, 'clean');
        await frame.locator('#studio-m-clean').check();
        await pdfTool(frame, 'lock');
        await frame.locator('#studio-m-pw').fill('four,words');
        await expect(frame.locator('.st-pwproblem')).toContainText('comma');
        return;
      }
      await frame.getByLabel('Compress how much').fill('60');
      await frame.locator('label[for="studio-clean"]').click();
      await frame.locator('.st-card__head', { hasText: 'Password Protect' }).click();
      await frame.locator('#studio-lock').check();
      await frame.getByLabel('Password', { exact: true }).fill('four words in a row');
      await frame.getByLabel('Type the password again').fill('four');
      await expect(frame.locator('.st-finishhint')).toContainText('not the same');
    }],
    ['PDF Studio, Compress with its size', 'pdf-studio', async (frame) => {
      await chooseFiles(frame, ['scan.pdf']);
      await pdfTool(frame, 'shrink');
      await frame.locator('#studio-m-level').fill('60');
      await expect(frame.locator('.st-pvalue')).toHaveText(/^[\d.]+ (KB|MB)$/);
    }, 'phone'],
    ['PDF Studio, Edit with a text on the page', 'pdf-studio', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      if (phone) await pdfTool(frame, 'edit');
      else await frame.locator('.st-railitem', { hasText: 'Edit PDF' }).click();
      await expect(frame.locator('.st-edit__page[src]')).toBeVisible();
      await frame.getByRole('button', { name: 'Add in the middle' }).click();
      // By id, not by label: see "Image Studio adjusting".
      await frame.locator('.boxlayer textarea').fill('Asha Rao');
      // On a phone the size and the colour of the chosen text are in the slim line.
      if (phone) await expect(frame.locator('.studio__slim .edittext')).toBeVisible();
    }],
    ['PDF Studio, Sign with a drawn signature placed', 'pdf-studio', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await pdfTool(frame, 'sign');
      await expect(frame.locator('.st-edit__page[src]')).toBeVisible();
      await frame.locator('.studio__opt[data-opt="sign-draw"]').click();
      await frame.locator('.signpad__canvas').evaluate((pad) => {
        const r = pad.getBoundingClientRect();
        const fire = (type: string, x: number, y: number) => pad.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: r.left + r.width * x, clientY: r.top + r.height * y }));
        fire('pointerdown', 0.2, 0.6);
        fire('pointermove', 0.5, 0.3);
        fire('pointerup', 0.8, 0.6);
      });
      await frame.locator('.studio__opt[data-opt="sign-use"]').click();
      await expect(frame.locator('.boxlayer__box.is-picture')).toHaveCount(1);
    }, 'phone'],
    ['PDF Studio, Sign while typing a name', 'pdf-studio', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await pdfTool(frame, 'sign');
      await frame.locator('.studio__opt[data-opt="sign-type"]').click();
      await frame.locator('#studio-m-signname').fill('Asha Rao');
      await expect(frame.locator('.signpreview')).toBeVisible();
    }, 'phone'],
    ['PDF Studio, Sort with a page picked up', 'pdf-studio', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('.studio__opt[data-opt="sort"]').click();
      await frame.locator('.st-card .pagecard__main').first().click();
      await expect(frame.getByRole('button', { name: 'Move to the end' })).toBeVisible();
    }, 'phone'],
    ['PDF Studio, the Document part', 'pdf-studio', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      if (phone) {
        // The Export bar, with the file name in the slim line, from the menu.
        await frame.locator('.studio__menubtn').click();
        await frame.getByRole('menuitem', { name: 'File name' }).click();
        await expect(frame.locator('#studio-m-name')).toBeVisible();
        return;
      }
      await frame.locator('.st-paneltab', { hasText: 'Document' }).click();
      await expect(frame.getByLabel('File name')).toBeVisible();
    }],
    ['PDF Studio, the preview', 'pdf-studio', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('.studio__menubtn').click();
      await frame.getByRole('menuitem', { name: 'Preview' }).click();
      await expect(frame.locator('.studiopreview__where')).toHaveText('Page 1 of 3');
    }, 'phone'],
    ['PDF Studio, the menu behind the three dots and the question on Back', 'pdf-studio', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('.st-card .pagecard__main').first().click();
      await frame.locator('.studio__opt[data-opt="turn"]').click();
      await frame.getByRole('button', { name: 'Close the editor' }).click();
      await expect(frame.locator('.studio__opt[data-opt="keep"]')).toBeVisible();
      await frame.locator('.studio__menubtn').click();
      await expect(frame.getByRole('menuitem')).toHaveCount(6);
    }, 'phone'],
    ['PDF Studio result', 'pdf-studio', async (frame, phone) => {
      await chooseFiles(frame, ['details.pdf']);
      if (phone) {
        await frame.locator('.st-pexport').click();
      } else await frame.locator('button:visible', { hasText: 'Export PDF' }).first().click();
      await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    }],
    ['Edit PDF with a text, a white box and the text panel open', 'edit-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await expect(frame.locator('.editpager__where')).toHaveText('Page 1 of 3');
      await frame.getByRole('button', { name: 'White box' }).click();
      await frame.getByRole('button', { name: 'Add in the middle' }).click();
      await frame.getByRole('button', { name: 'Text', exact: true }).click();
      await frame.getByRole('button', { name: 'Add in the middle' }).click();
      await frame.getByLabel('Your text').fill('Asha Rao');
      await expect(frame.locator('.boxlayer__box')).toHaveCount(2);
    }],
    ['Edit PDF result', 'edit-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await expect(frame.locator('.editpager__where')).toHaveText('Page 1 of 3');
      await frame.getByRole('button', { name: 'Add in the middle' }).click();
      await frame.getByLabel('Your text').fill('Asha Rao');
      if (phone) return ppSave(frame, 'Your PDF is saved');
      await frame.getByRole('button', { name: 'Save changes' }).click();
      await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    }],
    ['Add Pages with the choices open', 'add-pages-to-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.getByRole('button', { name: 'Add pages here, before page 2' }).click();
      await expect(frame.locator('.pagecard-insert')).toBeVisible();
    }, 'computer'],
    ['Delete PDF Pages with a marked page and a wrong page number', 'delete-pdf-pages', async (frame) => {
      await chooseFiles(frame, ['long.pdf']);
      await frame.locator('.pagecard__main').nth(1).click();
      await frame.getByLabel('Pages to remove').fill('99');
      await frame.getByLabel('Pages to remove').press('Enter');
      await expect(frame.locator('#range-help.is-bad')).toBeVisible();
    }, 'computer'],
    ['Split PDF options', 'split-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.getByRole('button', { name: 'Split every…' }).click();
      await expect(frame.getByLabel('Pages in each file')).toBeVisible();
    }, 'computer'],
    ['Split PDF result list', 'split-pdf', async (frame, phone) => {
      await chooseFiles(frame, ['alpha.pdf']);
      if (phone) {
        await ppOpt(frame, 'make-each').click();
        await expect(frame.locator('.pp__save')).toHaveAttribute('data-ready', 'true');
        await frame.locator('.pp__save').click();
        await expect(frame.getByText('Your 3 PDFs are ready')).toBeVisible();
        return;
      }
      await frame.getByRole('button', { name: 'One PDF per page' }).click();
      await frame.getByRole('button', { name: 'Split into 3 files' }).click();
      await expect(frame.getByText('Your 3 PDFs are ready')).toBeVisible();
    }],
    ['Rotate PDF with a turned page', 'rotate-pdf', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await frame.locator('.pagecard__main').first().click();
    }],
    ['Scan to PDF with pages, in black and white on A4', 'scan-to-pdf', async (frame) => {
      await chooseFiles(frame, ['page-1.png', 'page-2.png']);
      await frame.getByRole('button', { name: 'A4' }).click();
      await frame.getByRole('group', { name: 'Look of the pages' }).getByRole('button', { name: 'Black and white', exact: true }).click();
      await expect(frame.locator('.pagecard__img:not([hidden])')).toHaveCount(2);
    }, 'computer'],
    ['JPG to PDF with pictures', 'jpg-to-pdf', async (frame) => {
      await chooseFiles(frame, ['photo-wide.jpg', 'photo-tall.png']);
      await frame.getByRole('button', { name: 'A4' }).click();
      await expect(frame.getByRole('group', { name: 'White edge' })).toBeVisible();
    }, 'computer'],
    ['PDF to JPG with pages', 'pdf-to-jpg', async (frame) => {
      await chooseFiles(frame, ['alpha.pdf']);
      await expect(frame.locator('.pagecard.is-marked')).toHaveCount(3);
    }],
    ['JSON Formatter with a mistake', 'json-formatter', async (frame) => {
      await frame.getByLabel('Your JSON').fill('{"a": 1,}');
      await expect(frame.locator('.jsonproblem')).toBeVisible();
    }],
  ];
  for (const [name, id, prepare, only] of screens) {
    test(`in use: ${name}`, async ({ page, isMobile }) => {
      test.skip(only === 'phone' && !isMobile, 'A screen only phones have.');
      test.skip(only === 'computer' && isMobile, 'A screen only computers have. A phone has the editor, which is scanned on its own.');
      const frame = await openTool(page, id);
      await prepare(frame, isMobile);
      await check(page, name);
    });
  }

  test('a tool can be used with the keyboard alone', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Phones have no keyboard.');
    const frame = await openTool(page, 'delete-pdf-pages');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.pagecard')).toHaveCount(3);
    // Reach the second page with Tab, mark it with Space, and remove it with Enter.
    await frame.locator('.pagecard__main').nth(1).focus();
    await page.keyboard.press('Space');
    await expect(frame.locator('.pagecard__main').nth(1)).toHaveAttribute('aria-pressed', 'true');
    await frame.locator('.pdffoot .btn-primary').focus();
    await page.keyboard.press('Enter');
    await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    // The result takes the focus, so Enter downloads it.
    await expect(frame.getByRole('button', { name: 'Download' })).toBeFocused();
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
    expect(download.suggestedFilename()).toBe('alpha-pages-removed.pdf');
  });

  // On a phone, everything that can be tapped is at least 44 px tall. One test for each family of tools: together they
  // open every tool in every state of its phone screen, which is too much for one test's time.
  const tapSizes = (page: Page) => {
    const small: string[] = [];
    const measure = async (what: string) => {
      const frame = page.frameLocator('iframe.toolframe__frame');
      const found = await frame.locator('button, a[href], input:not([type=file]), textarea, select').evaluateAll((elements) =>
        elements
          // Anything drawn, also inside a layer fixed to the screen, where offsetParent is null.
          .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
          // Words typed on a PDF page (Edit PDF, PDF Studio) are as large as they will be on the page: their box is
          // the size of the words, like the other boxes on the page, and is chosen by a tap on the page itself.
          .filter((el) => !el.classList.contains('boxlayer__typing'))
          .map((el) => {
            // The area that takes the tap can be larger than what is drawn.
            const box = el.getBoundingClientRect();
            const pad = getComputedStyle(el, '::after');
            const grow = pad.content !== 'none' && pad.position === 'absolute' ? -parseFloat(pad.top || '0') * 2 : 0;
            return { label: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40), w: Math.round(box.width + grow), h: Math.round(box.height + grow) };
          })
          .filter((b) => b.h < 44 || b.w < 36),
      );
      for (const b of found) small.push(`${what}: "${b.label}" is ${b.w} x ${b.h}`);
      return frame;
    };
    return { small, measure };
  };

  test('on a phone, everything that can be tapped is at least 44 px tall: the PDF tools that show files or pages', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const { small, measure } = tapSizes(page);
    let frame: FrameLocator;
    frame = await openTool(page, 'merge-pdf');
    await measure('Merge PDF, empty');
    // The page-grid PDF tools are a dark editor on a phone: each state of its bars is measured.
    await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf', 'charlie.pdf', 'locked.pdf']);
    await expect(frame.locator('.filerow')).toHaveCount(3);
    await expect(frame.locator('.pwrow')).toBeVisible();
    await measure('Merge PDF, files and a password to type');
    await frame.getByRole('button', { name: 'Skip' }).click();
    await frame.locator('.pp-file').nth(1).click();
    await measure('Merge PDF, a file picked');
    await frame.locator('.studio__menubtn').click();
    await measure('Merge PDF, the menu');
    await page.keyboard.press('Escape');
    await ppOpt(frame, 'down').click();
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(ppOpt(frame, 'keep')).toBeVisible();
    await measure('Merge PDF, the question on Back');
    frame = await openTool(page, 'organize-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await measure('Organize PDF, pages');
    await frame.locator('.pp-card .pagecard__main').nth(1).click();
    await measure('Organize PDF, a page picked');
    await ppOpt(frame, 'move').click();
    await expect(frame.locator('.pagecard__slot').first()).toBeVisible();
    await measure('Organize PDF, moving');
    frame = await openTool(page, 'add-pages-to-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.locator('.pp-card .pagecard__main').nth(1).click();
    await ppOpt(frame, 'blank').click();
    await measure('Add Pages to PDF, a blank page added');
    frame = await openTool(page, 'delete-pdf-pages');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.locator('.pp-card .pagecard__main').nth(1).click();
    await measure('Delete PDF Pages, a page to remove');
    await ppOpt(frame, 'ranges').click();
    await frame.getByLabel('Pages to remove').fill('2, 9');
    await frame.getByRole('button', { name: 'Select', exact: true }).click();
    await measure('Delete PDF Pages, the ranges field and its problem');
    await ppOpt(frame, 'arrange').click();
    await frame.locator('.pp-card .pagecard__main').nth(0).click();
    await measure('Delete PDF Pages, arranging');
    frame = await openTool(page, 'split-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await measure('Split PDF, pages');
    await ppOpt(frame, 'make-every').click();
    await expect(frame.getByLabel('Pages in each file')).toBeVisible();
    await measure('Split PDF, every few pages');
    frame = await openTool(page, 'rotate-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.locator('.pp-card .pagecard__main').first().click();
    await measure('Rotate PDF, a page turned');
    await frame.locator('.studio__menubtn').click();
    await frame.getByRole('menuitem', { name: 'File name' }).click();
    await expect(frame.getByLabel('File name')).toBeVisible();
    await measure('Rotate PDF, the file name');
    frame = await openTool(page, 'pdf-to-jpg');
    await chooseFiles(frame, ['alpha.pdf']);
    await ppOpt(frame, 'png').click();
    await measure('PDF to JPG, pages and kinds');
    frame = await openTool(page, 'scan-to-pdf');
    await chooseFiles(frame, ['page-1.png', 'page-2.png']);
    await expect(ppOpt(frame, 'look-grey')).toHaveAttribute('aria-pressed', 'true');
    await measure('Scan to PDF, pages');
    await ppOpt(frame, 'paper').click();
    await ppOpt(frame, 'paper-a4').click();
    await expect(ppOpt(frame, 'edge-24')).toBeVisible();
    await measure('Scan to PDF, the paper sizes');
    frame = await openTool(page, 'jpg-to-pdf');
    await chooseFiles(frame, ['photo-wide.jpg']);
    await ppOpt(frame, 'paper').click();
    await ppOpt(frame, 'paper-a4').click();
    await expect(ppOpt(frame, 'edge-24')).toBeVisible();
    await measure('JPG to PDF, the paper sizes');
    await ppOpt(frame, 'back').click();
    await expect(frame.locator('.pp__save')).toHaveAttribute('data-ready', 'true');
    await frame.locator('.pp__save').click();
    await expect(frame.getByText('Your PDF is saved')).toBeVisible();
    await measure('JPG to PDF, saved');
    expect(small).toEqual([]);
  });

  test('on a phone, everything that can be tapped is at least 44 px tall: the PDF tools that work on one page', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const { small, measure } = tapSizes(page);
    let frame: FrameLocator;
    frame = await openTool(page, 'redact-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByRole('button', { name: 'Add a box' }).click();
    await measure('Redact PDF, one box');
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(ppOpt(frame, 'keep')).toBeVisible();
    await measure('Redact PDF, the question on Back');
    await ppOpt(frame, 'keep').click();
    await ppSave(frame, 'Your PDF is saved');
    await measure('Redact PDF, result');
    // Sign PDF on a phone: the page with its bar, the pad over the page, the typed name as the slim line, the signature placed.
    frame = await openTool(page, 'sign-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(ppOpt(frame, 'draw')).toBeVisible();
    await measure('Sign PDF, the page');
    await ppOpt(frame, 'draw').click();
    await expect(frame.locator('.pp__over .signpad__canvas')).toBeVisible();
    await measure('Sign PDF, drawing');
    await ppOpt(frame, 'back').click();
    await ppOpt(frame, 'type').click();
    await frame.getByLabel('Your name').fill('Alex Morgan');
    await measure('Sign PDF, typing');
    await ppOpt(frame, 'use').click();
    await expect(frame.locator('.boxlayer__box.is-signature')).toHaveCount(1);
    await measure('Sign PDF, the signature on the page');
    frame = await openTool(page, 'watermark-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.locator('#mark-words').fill('Copy for Alex Morgan');
    await expect(frame.locator('.editpage')).toHaveAttribute('alt', /with the watermark/);
    await measure('Watermark PDF, words and the bar');
    await ppOpt(frame, 'colour').click();
    await measure('Watermark PDF, the colours');
    await ppOpt(frame, 'back').click();
    await ppOpt(frame, 'words').click();
    await measure('Watermark PDF, ideas for the words');
    frame = await openTool(page, 'edit-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.editpager__where')).toHaveText('Page 1 of 3');
    await frame.getByRole('button', { name: 'Add in the middle' }).click();
    await frame.getByLabel('Your text').fill('Asha Rao');
    await measure('Edit PDF, a text with its size and colour as the slim line');
    await ppOpt(frame, 'kind-white').click();
    await measure('Edit PDF, white out');
    expect(small).toEqual([]);
  });

  test('on a phone, everything that can be tapped is at least 44 px tall: the PDF tools with one setting', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const { small, measure } = tapSizes(page);
    let frame: FrameLocator;
    frame = await openTool(page, 'remove-pdf-metadata');
    await chooseFiles(frame, ['details.pdf']);
    await expect(ppOpt(frame, 'details')).toBeVisible();
    await measure('Remove PDF Metadata, the page and the bar');
    await ppOpt(frame, 'details').click();
    await expect(frame.locator('.metalist:visible')).toHaveCount(1);
    await measure('Remove PDF Metadata, the details over the page');
    await ppOpt(frame, 'details').click();
    await ppSave(frame, 'Your PDF is saved');
    await measure('Remove PDF Metadata, saved');
    frame = await openTool(page, 'protect-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.locator('#pp-password').fill('four, words');
    await expect(frame.locator('.pp__problem')).toContainText('comma');
    await measure('Protect PDF, the password and what it refuses');
    await frame.locator('#pp-password').fill('four words in a row');
    await ppSave(frame, 'Your locked PDF is saved');
    await measure('Protect PDF, saved');
    frame = await openTool(page, 'pdf-to-text');
    await chooseFiles(frame, ['mixed.pdf']);
    await expect(frame.getByLabel('The words of the PDF')).toHaveValue(/TYPED page 1/);
    await measure('PDF to Text, words and a note about a picture page');
    await frame.getByRole('button', { name: 'One page at a time' }).click();
    await measure('PDF to Text, one page at a time');
    await frame.locator('.pp__save').click();
    await expect(frame.locator('.pp__bars .studio__slim')).toContainText('Saved as');
    await measure('PDF to Text, saved');
    frame = await openTool(page, 'pdf-to-text');
    await chooseFiles(frame, ['scan-two.pdf']);
    await expect(frame.getByText('This PDF is made of pictures of pages')).toBeVisible();
    await measure('PDF to Text, a scanned PDF');
    frame = await openTool(page, 'unlock-pdf');
    await chooseFiles(frame, ['locked.pdf']);
    await expect(frame.locator('.pwrow__input')).toBeVisible();
    await measure('Unlock PDF, password');
    await frame.locator('.pwrow__input').fill('open-sesame');
    await frame.getByRole('button', { name: 'Open' }).click();
    await expect(frame.locator('.pp__view img[src]')).toBeVisible();
    await measure('Unlock PDF, the unlocked page');
    await ppSave(frame, 'Your unlocked PDF is saved');
    await measure('Unlock PDF, result');
    frame = await openTool(page, 'compress-pdf');
    await chooseFiles(frame, ['scan.pdf']);
    await expect(frame.locator('.smallresult .sizeline__saved')).toContainText('% smaller');
    await measure('Compress PDF, the page and the slider');
    await expect(frame.locator('.pp__save')).toHaveAttribute('data-ready', 'true');
    await frame.locator('.pp__save').click();
    await expect(ppOpt(frame, 'again')).toBeVisible();
    await ppOpt(frame, 'zoom').click();
    await measure('Compress PDF, saved and zoomed in');
    await frame.locator('.studio__menubtn').click();
    await measure('Compress PDF, the menu');
    expect(small).toEqual([]);
  });

  test('on a phone, everything that can be tapped is at least 44 px tall: PDF Studio', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const { small, measure } = tapSizes(page);
    let frame: FrameLocator;
    // PDF Studio on a phone: the top bar and the row of tools, then each tool's bar and slim line, the pager, Export and the menu.
    frame = await openTool(page, 'pdf-studio');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.st-ptools')).toBeVisible();
    const pdfState = async (what: string, ready: () => Promise<unknown>) => {
      await ready();
      // The bar or the line being measured is really on the screen.
      await expect(frame.locator('.studio__opts:visible, .studio__slim:visible').first()).toBeVisible();
      await measure(`PDF Studio, ${what}`);
    };
    await pdfState('pages', async () => {});
    await pdfState('two pages picked', async () => {
      await frame.locator('.st-card .pagecard__main').nth(0).click();
      await frame.locator('.st-card .pagecard__main').nth(2).click();
    });
    await pdfState('moving pages', () => frame.locator('.studio__opt[data-opt="move"]').click());
    await frame.getByRole('button', { name: 'Move to the end' }).click();
    await pdfState('edit with a text', async () => {
      await pdfTool(frame, 'edit');
      await expect(frame.locator('.st-edit__page[src]')).toBeVisible();
      await frame.locator('.studio__opt[data-opt="middle"]').click();
      await frame.locator('.boxlayer textarea').fill('Asha Rao');
    });
    await pdfState('sign', () => pdfTool(frame, 'sign'));
    await pdfState('sign, drawing', () => frame.locator('.studio__opt[data-opt="sign-draw"]').click());
    await frame.locator('.studio__opt[data-opt="sign-back"]').click();
    await pdfState('sign, typing', () => frame.locator('.studio__opt[data-opt="sign-type"]').click());
    await pdfState('shrink', () => pdfTool(frame, 'shrink'));
    await pdfState('lock', () => pdfTool(frame, 'lock'));
    await pdfState('clean', () => pdfTool(frame, 'clean'));
    await pdfState('export', async () => {
      await frame.locator('.studio__menubtn').click();
      await frame.getByRole('menuitem', { name: 'File name' }).click();
    });
    await frame.locator('.studio__menubtn').click();
    await expect(frame.getByRole('menuitem').first()).toBeVisible();
    await measure('PDF Studio, the menu');
    await page.keyboard.press('Escape');
    expect(small).toEqual([]);
  });

  test('on a phone, everything that can be tapped is at least 44 px tall: the data tools', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const { small, measure } = tapSizes(page);
    let frame: FrameLocator;
    frame = await openTool(page, 'json-formatter');
    await measure('JSON Formatter');
    frame = await openTool(page, 'csv-to-json');
    await frame.getByRole('button', { name: 'Example' }).click();
    await measure('CSV to JSON');
    frame = await openTool(page, 'password-generator');
    await expect(frame.getByLabel('Your new password')).not.toHaveValue('');
    await measure('Password Generator, making');
    await frame.getByRole('button', { name: 'Check a password' }).click();
    await frame.getByLabel('Password to check').fill('P@ssw0rd2024');
    await expect(frame.locator('.pwreasons')).toBeVisible();
    await measure('Password Generator, checking');
    expect(small).toEqual([]);
  });

  test('on a phone, everything that can be tapped is at least 44 px tall: the picture tools', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const { small, measure } = tapSizes(page);
    let frame: FrameLocator;
    // The single-job picture tools on a phone: the phone editor's top bar, the picture's counter, the one bar and the
    // slim line, in each state, and the Save bar.
    const editorState = async (what: string, ready: () => Promise<unknown>) => {
      await ready();
      await expect(frame.locator('.pe')).toBeVisible();
      await measure(what);
    };
    // Remove Photo Location and Blur Image on a phone: their phone editor, in each state.
    frame = await openTool(page, 'remove-photo-location');
    await chooseFiles(frame, ['photo-phone.jpg', 'photo-phone-2.jpg']);
    await expect(frame.locator('.photorow.is-done')).toHaveCount(2);
    await measure('Remove Photo Location, cleaned');
    await frame.locator('.pe__found').click();
    await measure('Remove Photo Location, the whole list');
    await frame.locator('.pe__save').click();
    await measure('Remove Photo Location, the Save bar');
    frame = await openTool(page, 'blur-image');
    await chooseFiles(frame, ['secret-shot.png']);
    await frame.getByRole('button', { name: 'Add a box' }).click();
    await measure('Blur Image, one box');
    await frame.getByRole('button', { name: 'Black out' }).click();
    await frame.getByRole('button', { name: 'Blur', exact: true }).click();
    await measure('Blur Image, the warning in the line');
    await frame.locator('.pe__save').click();
    await expect(frame.locator('.studio__opt[data-opt="download"]')).toBeVisible();
    await measure('Blur Image, the Save bar');
    frame = await openTool(page, 'resize-image');
    await chooseFiles(frame, ['photo-wide.jpg', 'photo-tall.png']);
    await expect(frame.locator('.picrow')).toHaveCount(2);
    await editorState('Resize Image, by size', async () => {});
    await editorState('Resize Image, by percent', () => frame.locator('.studio__opt[data-opt="percent"]').click());
    await editorState('Resize Image, more sizes', () => frame.locator('.studio__opt[data-opt="more"]').click());
    await editorState('Resize Image, a size from the list', async () => {
      await frame.locator('.studio__opt[data-opt="tpl-instagram-square"]').click();
      await expect(frame.locator('.pe__slim .cropframe__size')).toBeVisible();
    });
    await editorState('Resize Image, a size from the list, the Save bar', () => frame.locator('.pe__save').click());
    frame = await openTool(page, 'compress-image');
    await chooseFiles(frame, ['photo-wide.jpg', 'photo-tall.png']);
    await expect(frame.locator('.picrow img')).toHaveCount(2);
    await editorState('Compress Image', async () => {});
    await editorState('Compress Image, the Save bar', () => frame.locator('.pe__save').click());
    await editorState('Compress Image, the menu', () => frame.locator('.studio__menubtn').click());
    await page.keyboard.press('Escape');
    frame = await openTool(page, 'heic-to-jpg');
    await chooseFiles(frame, ['IMG_4021.heic', 'IMG_4023.heic']);
    await expect(frame.locator('.picrow img')).toHaveCount(2);
    await editorState('HEIC to JPG', async () => {});
    await editorState('HEIC to JPG, the quality slider', () => frame.locator('.studio__opt[data-opt="quality"]').click());
    frame = await openTool(page, 'convert-image');
    await chooseFiles(frame, ['photo-wide.jpg', 'see-through.png']);
    await expect(frame.locator('.picrow img')).toHaveCount(2);
    await editorState('Convert Image', async () => {});
    await editorState('Convert Image, the Save bar', () => frame.locator('.pe__save').click());
    frame = await openTool(page, 'crop-image');
    await chooseFiles(frame, ['scene.png']);
    await editorState('Crop Image, a frame on the picture', () => frame.locator('.pe__opts').getByRole('button', { name: '4:5', exact: true }).click());
    await editorState('Crop Image, the Save bar', () => frame.locator('.pe__save').click());
    frame = await openTool(page, 'passport-photo');
    await frame.getByLabel('Country').selectOption('uk');
    await chooseFiles(frame, ['photo-upright.jpg']);
    await expect(frame.locator('.passeditor .sizeline__extra')).toHaveText(/^[0-9]+ × [0-9]+$/);
    await measure('Passport Photo');
    await frame.locator('.studio__opt[data-opt="country"]').click();
    await measure('Passport Photo, the country list');
    await frame.locator('.studio__opt[data-opt="size"]').click();
    await measure('Passport Photo, the frame size');
    await frame.locator('.pe__save').click();
    await measure('Passport Photo, the Save bar');
    expect(small).toEqual([]);
  });

  test('on a phone, everything that can be tapped is at least 44 px tall: Image Studio', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const { small, measure } = tapSizes(page);
    let frame: FrameLocator;
    // Image Studio on a phone: the top bar and the row of tools, then each tool's bar and slim line, Save and the menu.
    frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['scene.png', 'photo-tall.png']);
    await expect(frame.locator('.studio__savetop')).toBeVisible();
    await measure('Image Studio, two pictures, no tool open');
    const studioState = async (what: string, ready: () => Promise<unknown>) => {
      await ready();
      // The bar or the line being measured is really on the screen.
      await expect(frame.locator('.studio__opts:visible, .studio__slim:visible').first()).toBeVisible();
      await measure(`Image Studio, ${what}`);
    };
    await studioState('crop', () => studioTool(frame, 'crop'));
    await studioState('rotate', () => studioTool(frame, 'rotate'));
    await studioState('rotate, straighten', () => frame.locator('.studio__opt[data-opt="straighten"]').click());
    await studioState('adjust', () => studioTool(frame, 'adjust'));
    await studioState('adjust, a slider', () => frame.locator('.studio__opt[data-opt="warmth"]').click());
    await studioState('adjust, looks', () => frame.locator('.studio__opt[data-opt="looks"]').click());
    await studioState('hide, one box', async () => {
      await studioTool(frame, 'hide');
      await frame.getByRole('button', { name: 'Add a box' }).click();
    });
    await studioState('resize', () => studioTool(frame, 'resize'));
    await studioState('resize, more sizes', () => frame.locator('.studio__opt[data-opt="more"]').click());
    await studioState('compress', () => studioTool(frame, 'compress'));
    await studioState('convert', () => studioTool(frame, 'convert'));
    await studioState('save', async () => {
      await frame.locator('.studio__savetop').click();
      await expect(frame.locator('.studio__slim')).toContainText(/[KM]B/);
    });
    await frame.locator('.studio__menubtn').click();
    await expect(frame.getByRole('menuitem').first()).toBeVisible();
    await measure('Image Studio, the menu');
    await page.keyboard.press('Escape');
    expect(small).toEqual([]);
  });
});
