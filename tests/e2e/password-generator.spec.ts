// SPDX-License-Identifier: AGPL-3.0-or-later
// The Password Generator, used the way a visitor uses it: making passwords and passphrases with each
// option, copying one, checking passwords, and the proof that a typed password goes nowhere.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type FrameLocator } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { engineArrived, openTool, watchNetwork, watchProblems } from './helpers';

const WORDS = new Set(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../third-party/eff-wordlist/eff_large_wordlist.txt'), 'utf8')
    .split('\n')
    .map((line) => line.split('\t')[1]?.trim())
    .filter(Boolean),
);
const out = (frame: FrameLocator) => frame.getByLabel('Your new password');
/** The password on screen, once one has been made. */
async function made(frame: FrameLocator): Promise<string> {
  await expect(out(frame)).not.toHaveValue('');
  return out(frame).inputValue();
}
/**
 * Presses "Make another" and returns the new password, which is never the one before.
 *
 * In Firefox the test tool cannot bring a button inside the sealed frame into view once a long password
 * has pushed it below the window ("element is not visible", for ever). There the button is pressed from
 * inside the frame. The other browsers press it with a real click.
 */
async function another(frame: FrameLocator): Promise<string> {
  const before = await out(frame).inputValue();
  const button = frame.getByRole('button', { name: 'Make another' });
  if (frame.owner().page().context().browser()?.browserType().name() === 'firefox') await button.evaluate((el) => (el as HTMLButtonElement).click());
  else await button.click();
  await expect(out(frame)).not.toHaveValue(before);
  return out(frame).inputValue();
}
/** Moves a slider the way a finger or an arrow key does: the value changes and the page is told. */
const slide = (frame: FrameLocator, label: RegExp, value: number) =>
  frame.getByLabel(label).evaluate((el, v) => {
    (el as HTMLInputElement).value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
const kinds = (text: string) => ({ upper: /[A-Z]/.test(text), lower: /[a-z]/.test(text), digits: /[0-9]/.test(text), symbols: /[^A-Za-z0-9]/.test(text) });
const checker = async (frame: FrameLocator) => {
  await frame.getByRole('button', { name: 'Check a password' }).click();
  return frame.getByLabel('Password to check');
};

test.describe('Password Generator', () => {
  test('a strong password is there on arrival, another on request, and nothing is asked of any server', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'password-generator');
    await engineArrived(page);
    const network = watchNetwork(page);
    const first = await made(frame);
    expect(first).toHaveLength(20);
    expect(kinds(first)).toEqual({ upper: true, lower: true, digits: true, symbols: true });
    await expect(frame.locator('.pwpanel:visible .pwmeter__word')).toHaveText('Very strong');
    await expect(frame.locator('.pwpanel:visible .pwmeter__time')).toHaveText('At ten billion guesses a second, finding it would take millions of years or more.');
    const seen = new Set([first]);
    for (let i = 0; i < 5; i++) seen.add(await another(frame));
    expect(seen.size).toBe(6);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('each option does what it says: length, the four kinds of character, and look-alikes left out', async ({ page }) => {
    const frame = await openTool(page, 'password-generator');
    await made(frame);
    await slide(frame, /^Length/, 12);
    await expect(frame.getByText('Length: 12 characters')).toBeVisible();
    await expect.poll(async () => (await out(frame).inputValue()).length).toBe(12);
    await slide(frame, /^Length/, 64);
    await expect.poll(async () => (await out(frame).inputValue()).length).toBe(64);
    await slide(frame, /^Length/, 8);
    await expect.poll(async () => (await out(frame).inputValue()).length).toBe(8);
    // Eight characters still hold one of each of the four kinds, every time.
    for (let i = 0; i < 8; i++) expect(kinds(await another(frame))).toEqual({ upper: true, lower: true, digits: true, symbols: true });

    await frame.getByLabel('Symbols (such as ! ? # &)').uncheck();
    await frame.getByLabel('Capital letters (A to Z)').uncheck();
    for (let i = 0; i < 6; i++) expect(await another(frame)).toMatch(/^[a-z0-9]{8}$/);
    await frame.getByLabel('Small letters (a to z)').uncheck();
    await expect(out(frame)).toHaveValue(/^[0-9]{8}$/);
    await expect(frame.locator('.pwpanel:visible .pwmeter__word')).toHaveText('Weak');

    // With no kind left there is nothing to make, and the tool says so.
    await frame.getByLabel('Numbers (0 to 9)').uncheck();
    await expect(frame.getByRole('alert')).toHaveText('Choose at least one kind of character.');
    await expect(out(frame)).toHaveValue('');
    await expect(frame.getByRole('button', { name: 'Copy' })).toBeDisabled();

    for (const label of ['Capital letters (A to Z)', 'Small letters (a to z)', 'Numbers (0 to 9)']) await frame.getByLabel(label).check();
    await frame.getByLabel('Leave out look-alikes (0 and O, 1, l and I)').check();
    await slide(frame, /^Length/, 64);
    await expect.poll(async () => (await out(frame).inputValue()).length).toBe(64);
    for (let i = 0; i < 8; i++) expect(await another(frame)).toMatch(/^[A-HJ-NP-Za-km-np-z2-9]{64}$/);
  });

  test('Copy hands the password to the clipboard, and says so', async ({ page, browserName, context }) => {
    const frame = await openTool(page, 'password-generator');
    const password = await made(frame);
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await frame.getByRole('button', { name: 'Copy' }).click();
    await expect(frame.getByRole('button', { name: /^(Copied|Select and copy)$/ })).toBeVisible();
    await expect(frame.getByRole('button', { name: 'Copy', exact: true })).toBeVisible({ timeout: 5000 });
    // Only Chromium lets a test read the clipboard back.
    if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(password);
  });

  test('a passphrase is made of words from the list, as many as asked for, joined as asked', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'password-generator');
    await engineArrived(page);
    const network = watchNetwork(page);
    await made(frame);
    await frame.getByRole('button', { name: 'Random words' }).click();
    await expect(out(frame)).toHaveValue(/^[a-z-]+$/);
    await expect(frame.getByText('The words are English, drawn from a list of 7,776.')).toBeVisible();
    await expect(frame.locator('.pwpanel:visible .pwmeter__word')).toHaveText('Strong');

    // A space between the words, so that the four words of the list that hold a hyphen cannot confuse the count.
    await frame.getByRole('button', { name: 'Space' }).click();
    await expect(out(frame)).toHaveValue(/^\S+( \S+){4}$/);
    for (let i = 0; i < 4; i++) for (const word of (await another(frame)).split(' ')) expect(WORDS.has(word), word).toBe(true);
    await slide(frame, /^Words/, 7);
    await expect(out(frame)).toHaveValue(/^\S+( \S+){6}$/);
    await expect(frame.locator('.pwpanel:visible .pwmeter__word')).toHaveText('Very strong');
    await slide(frame, /^Words/, 3);
    await expect(out(frame)).toHaveValue(/^\S+( \S+){2}$/);

    await frame.getByLabel('Start each word with a capital').check();
    await frame.getByLabel('Add a number').check();
    await frame.getByRole('button', { name: 'Dot' }).click();
    await expect(out(frame)).toHaveValue(/^[A-Z][a-z-]+\d?(\.[A-Z][a-z-]+\d?){2}$/);
    expect((await out(frame).inputValue()).replace(/\D/g, '')).toHaveLength(1);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('the checker says how strong a password is, why, and what to do', async ({ page }) => {
    const frame = await openTool(page, 'password-generator');
    await engineArrived(page);
    const field = await checker(frame);
    const word = frame.locator('.pwpanel:visible .pwmeter__word');
    const why = frame.locator('.pwreasons');
    const advice = frame.locator('.pwadvice');
    // Nothing is said about an empty box.
    await expect(frame.locator('.pwmeter:visible')).toHaveCount(0);

    await field.fill('password');
    await expect(word).toHaveText('Very weak');
    await expect(why).toContainText('It is one of the passwords attackers try first.');
    await expect(advice).toHaveText('Do not use this password. Use one made by this tool, or five random words.');
    await expect(frame.locator('.pwpanel:visible .pwmeter__time')).toHaveText('At ten billion guesses a second, it would be found in under a second.');

    await field.fill('P@ssw0rd2024');
    await expect(word).toHaveText('Very weak');
    await expect(why).toContainText('It is built on a password attackers try first.');
    await expect(why).toContainText('It holds a date or a year.');

    await field.fill('qwertyuiop');
    await expect(word).toHaveText('Very weak');
    await field.fill('poiuytre');
    await expect(why).toContainText('It follows the keys of the keyboard');
    await field.fill('x56789y');
    await expect(why).toContainText('It holds a run such as "abc" or "123".');
    await field.fill('aaaaaaaaaaaa');
    await expect(why).toContainText('It repeats the same characters.');
    await field.fill('umbrella');
    await expect(why).toContainText('Most of it is one everyday word.');
    await field.fill('14/02/1987');
    await expect(why).toContainText('It holds a date or a year.');
    await field.fill('83610472');
    await expect(word).toHaveText('Weak');
    await expect(why).toContainText('It uses only one kind of character.');
    await expect(why).toContainText('It is short. Length adds the most strength.');

    await field.fill('g7$Kp2xQ');
    await expect(word).toHaveText('Fair');
    await expect(advice).toContainText('To make it stronger, make it longer');
    await field.fill('g7$Kp2xQ!mZ4');
    await expect(word).toHaveText('Strong');
    await expect(advice).toHaveText('A good password. Use it for one account only.');
    await field.fill('g7$Kp2xQ!mZ4vB9&');
    await expect(word).toHaveText('Very strong');
    await expect(why).toBeHidden();
    await expect(advice).toHaveText('An excellent password. Use it for one account only.');

    // Five words of the list are strong, whatever the length says: they are counted as words.
    await field.fill('umbrella-battery-correct-staple-abacus');
    await expect(word).toHaveText('Strong');

    await frame.getByRole('button', { name: 'Clear' }).click();
    await expect(field).toHaveValue('');
    await expect(frame.locator('.pwmeter:visible')).toHaveCount(0);
  });

  test('Show and Hide switch between dots and letters, and the box asks not to be saved, filled or corrected', async ({ page }) => {
    const frame = await openTool(page, 'password-generator');
    const field = await checker(frame);
    await expect(field).toHaveAttribute('type', 'password');
    for (const [name, value] of [['autocomplete', 'off'], ['spellcheck', 'false'], ['autocapitalize', 'off'], ['autocorrect', 'off'], ['data-lpignore', 'true'], ['data-1p-ignore', 'true']]) await expect(field, name).toHaveAttribute(name, value);
    // It has no name and sits in no form, so nothing offers to remember it.
    expect(await field.evaluate((el) => [(el as HTMLInputElement).name, !!(el as HTMLInputElement).form])).toEqual(['', false]);
    await field.fill('correct horse');
    const show = frame.getByRole('button', { name: 'Show' });
    await expect(show).toHaveAttribute('aria-pressed', 'false');
    await show.click();
    await expect(field).toHaveAttribute('type', 'text');
    await expect(field).toHaveValue('correct horse');
    const hide = frame.getByRole('button', { name: 'Hide' });
    await expect(hide).toHaveAttribute('aria-pressed', 'true');
    await hide.click();
    await expect(field).toHaveAttribute('type', 'password');
  });

  test('a typed password never leaves the frame: no request, no message to the page, nothing stored', async ({ page, context }) => {
    const SECRET = 'Zebra!Lantern#4719-quiet';
    const problems = watchProblems(page);
    const frame = await openTool(page, 'password-generator');
    await engineArrived(page);
    await made(frame);
    // Everything the frame says to the page from here on is written down, as the page receives it.
    await page.evaluate(() => {
      const heard: string[] = [];
      (window as unknown as { heard: string[] }).heard = heard;
      addEventListener('message', (event) => {
        const data = event.data as { type?: string } | null;
        heard.push(JSON.stringify(data, (_, value) => (value instanceof Blob || value instanceof ArrayBuffer ? '[file]' : value)) ?? String(data));
      });
    });
    const stored = () =>
      page.evaluate(async () => ({
        local: JSON.stringify(Object.entries(localStorage)),
        session: JSON.stringify(Object.entries(sessionStorage)),
        cookie: document.cookie,
        // The offline copy is a cache the site fills by itself while a page is open, so caches are not compared.
        databases: 'databases' in indexedDB ? (await indexedDB.databases()).map((d) => d.name).sort() : [],
      }));
    const before = await stored();
    const network = watchNetwork(page);

    const field = await checker(frame);
    // Typed key by key, shown, hidden and cleared: everything a visitor does with the box.
    await field.pressSequentially(SECRET, { delay: 5 });
    await expect(frame.locator('.pwpanel:visible .pwmeter__word')).toHaveText('Very strong');
    await frame.getByRole('button', { name: 'Show' }).click();
    await frame.getByRole('button', { name: 'Hide' }).click();
    await frame.getByRole('button', { name: 'Make a password' }).click();
    await frame.getByRole('button', { name: 'Check a password' }).click();
    await expect(field).toHaveValue(SECRET);
    await page.waitForTimeout(400);

    // 1. No request of any kind.
    expect(network.requests).toEqual([]);
    // 2. Nothing in what the frame told the page: only its height and its main button, never the password or a part of it.
    const heard = await page.evaluate(() => (window as unknown as { heard: string[] }).heard);
    expect(heard.length, 'the frame did talk to the page, so the listener works').toBeGreaterThan(0);
    for (const message of heard) {
      expect(message).not.toContain(SECRET);
      for (const part of ['Zebra', 'Lantern', '4719', 'quiet']) expect(message, part).not.toContain(part);
      expect(['size', 'primary', 'busy', 'reveal'], message).toContain((JSON.parse(message) as { type: string }).type);
    }
    // 3. Nothing stored by the page, and nothing at all by the frame, which has no storage to write to.
    expect(await stored()).toEqual(before);
    expect(JSON.stringify(await context.storageState())).not.toContain('Zebra');
    const frameStorage = await frame.locator('body').evaluate(() => {
      const tried: string[] = [];
      for (const [name, use] of [['localStorage', () => localStorage.length], ['sessionStorage', () => sessionStorage.length], ['cookie', () => { document.cookie = 'p=1'; if (!document.cookie) throw new Error('refused'); }]] as [string, () => unknown][]) {
        try {
          use();
          tried.push(`${name} open`);
        } catch {
          tried.push(`${name} closed`);
        }
      }
      return tried;
    });
    expect(frameStorage).toEqual(['localStorage closed', 'sessionStorage closed', 'cookie closed']);
    // 4. Nothing of it in the page around the frame either: not in its text, not in any attribute.
    expect(await page.evaluate(() => document.documentElement.outerHTML)).not.toContain('Zebra');
    await frame.getByRole('button', { name: 'Clear' }).click();
    await expect(field).toHaveValue('');
    expect(problems.list).toEqual([]);
  });

  test('it keeps working with the connection off', async ({ page, context }) => {
    const frame = await openTool(page, 'password-generator');
    await engineArrived(page);
    await made(frame);
    await context.setOffline(true);
    expect(await another(frame)).toHaveLength(20);
    await frame.getByRole('button', { name: 'Random words' }).click();
    await expect(out(frame)).toHaveValue(/^[a-z]+(-[a-z]+)+$/);
    const field = await checker(frame);
    await field.fill('letmein');
    await expect(frame.locator('.pwpanel:visible .pwmeter__word')).toHaveText('Very weak');
    await context.setOffline(false);
  });

  test('everything works with the keyboard alone', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Phones have no keyboard.');
    const frame = await openTool(page, 'password-generator');
    const first = await made(frame);
    // Tab from the first control reaches, in order: the two halves, the password, Copy, Make another.
    await frame.getByRole('button', { name: 'Make a password' }).focus();
    await page.keyboard.press('Tab');
    await expect(frame.getByRole('button', { name: 'Check a password' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(out(frame)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(frame.getByRole('button', { name: 'Copy' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(frame.getByRole('button', { name: 'Make another' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(out(frame)).not.toHaveValue(first);
    // The length follows the arrow keys.
    await frame.getByLabel(/^Length/).focus();
    await page.keyboard.press('ArrowRight');
    await expect(frame.getByText('Length: 21 characters')).toBeVisible();
    await expect.poll(async () => (await out(frame).inputValue()).length).toBe(21);
    // Space switches a kind off.
    await frame.getByLabel('Symbols (such as ! ? # &)').focus();
    await page.keyboard.press('Space');
    await expect(out(frame)).toHaveValue(/^[A-Za-z0-9]{21}$/);
    // Over to the checker, type, and read the verdict.
    await frame.getByRole('button', { name: 'Check a password' }).focus();
    await page.keyboard.press('Enter');
    await frame.getByLabel('Password to check').focus();
    await page.keyboard.type('qwerty');
    await expect(frame.locator('.pwpanel:visible .pwmeter__word')).toHaveText('Very weak');
    await page.keyboard.press('Tab');
    await expect(frame.getByRole('button', { name: 'Show' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(frame.getByLabel('Password to check')).toHaveAttribute('type', 'text');
  });

  test('the automatic accessibility checks find nothing, making a password and checking one', async ({ page }) => {
    // In Firefox the scanner now and then loses the sealed frame while it starts; such a scan is run once more.
    const scan = async (what: string) => {
      const run = () => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const results = await run().catch(() => page.waitForTimeout(500).then(run));
      expect(results.violations.map((v) => `${v.id} (${v.impact}): ${v.help} e.g. ${v.nodes[0].target.join(' ')}`), what).toEqual([]);
    };
    const frame = await openTool(page, 'password-generator');
    await made(frame);
    await scan('making a password');
    await frame.getByRole('button', { name: 'Random words' }).click();
    await expect(out(frame)).toHaveValue(/-/);
    await scan('making a passphrase');
    const field = await checker(frame);
    await field.fill('password');
    await expect(frame.locator('.pwreasons')).toBeVisible();
    await scan('checking a weak password');
    await field.fill('g7$Kp2xQ!mZ4vB9&');
    await expect(frame.locator('.pwpanel:visible .pwmeter__word')).toHaveText('Very strong');
    await scan('checking a strong password');
  });

  test('on a phone, everything that can be tapped is at least 44 px tall, and nothing scrolls sideways', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const frame = await openTool(page, 'password-generator');
    await made(frame);
    const small = async (what: string) => {
      const found = await frame.locator('button, a[href], input, textarea, select').evaluateAll((elements) =>
        elements
          .filter((el) => (el as HTMLElement).offsetParent !== null)
          .map((el) => ({ label: (el.getAttribute('aria-label') || el.id || el.textContent || el.tagName).trim().slice(0, 40), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }))
          .filter((b) => b.h < 44 || b.w < 36),
      );
      expect(found, what).toEqual([]);
      expect(await frame.locator('body').evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${what}: nothing scrolls sideways`).toBe(true);
    };
    await small('making a password');
    await frame.getByRole('button', { name: 'Random words' }).click();
    await slide(frame, /^Words/, 10);
    await expect(out(frame)).toHaveValue(/^\S+(-\S+){9,}$/);
    await small('making a passphrase of ten words');
    const field = await checker(frame);
    await field.fill('P@ssw0rd2024');
    await expect(frame.locator('.pwreasons')).toBeVisible();
    await small('checking a password');
  });
});
