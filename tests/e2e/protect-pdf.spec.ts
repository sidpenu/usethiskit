// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { chooseFiles, inspectPdf, openTool, saved, watchNetwork, watchProblems } from './helpers';

const PASSWORD = 'four words in a row';

test.describe('Protect PDF', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-form-tools-phone.spec.ts.');
  test('a locked copy needs the password, and opens with it', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'protect-pdf');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['alpha.pdf']);
    const go = frame.getByRole('button', { name: 'Lock this PDF' });
    await expect(go).toBeDisabled();
    await frame.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await frame.getByLabel('Type it again').fill('four words');
    await expect(frame.locator('.lockstate')).toHaveText('The two passwords are not the same.');
    await expect(go).toBeDisabled();
    await frame.getByLabel('Type it again').fill(PASSWORD);
    await expect(frame.locator('.lockstate')).toHaveText('They match.');
    await go.click();
    await expect(frame.getByText('Your locked PDF is ready')).toBeVisible();
    await expect(frame.locator('.lockdone')).toContainText('refuses a wrong password and opens with yours');

    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('alpha-locked.pdf');
    const shut = inspectPdf(file.path);
    expect(shut.needsPassword).toBe(true);
    expect(shut.pages).toEqual([]);
    const open = inspectPdf(file.path, PASSWORD);
    expect(open.pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3']);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('a short password is accepted with a hint, a comma is refused, and the password can be shown', async ({ page }) => {
    const frame = await openTool(page, 'protect-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    const first = frame.getByLabel('Password', { exact: true });
    await first.fill('a,b');
    await expect(frame.locator('.lockstate')).toHaveText('A password cannot contain a comma here.');
    await first.fill('short');
    await frame.getByLabel('Type it again').fill('short');
    await expect(frame.locator('.lockstate')).toContainText('A longer password');
    await expect(frame.getByRole('button', { name: 'Lock this PDF' })).toBeEnabled();
    await expect(first).toHaveAttribute('type', 'password');
    await frame.getByLabel('Show the password').check();
    await expect(first).toHaveAttribute('type', 'text');
  });

  test('the password of a locked PDF can be removed by someone who knows it', async ({ page }) => {
    const frame = await openTool(page, 'protect-pdf');
    await chooseFiles(frame, ['locked.pdf']);
    await frame.locator('.pwrow__input').fill('open-sesame');
    await frame.getByRole('button', { name: 'Open' }).click();
    await frame.getByRole('button', { name: 'Remove the password' }).click();
    await expect(frame.getByText('Your unlocked PDF is ready')).toBeVisible();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('locked-unlocked.pdf');
    const report = inspectPdf(file.path);
    expect(report.needsPassword).toBe(false);
    expect(report.pages.map((p) => p.text)).toEqual(['LOCKED page 1', 'LOCKED page 2']);
  });

  test('notes, links, a filled form box and bookmarks are still there in the locked copy', async ({ page }) => {
    const frame = await openTool(page, 'protect-pdf');
    await chooseFiles(frame, ['rich.pdf']);
    await frame.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await frame.getByLabel('Type it again').fill(PASSWORD);
    await frame.getByLabel('Type it again').press('Enter');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const report = inspectPdf(file.path, PASSWORD);
    expect(report.pages[0].notes.length).toBe(2);
    expect(report.pages[0].links.length).toBe(2);
    expect(report.pages[1].fields).toBe(1);
    expect(report.bookmarks).toEqual(['Chapter One', 'Chapter Two']);
  });
});
