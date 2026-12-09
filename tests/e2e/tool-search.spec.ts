// SPDX-License-Identifier: AGPL-3.0-or-later
// The quick tool search (components/ToolSearch.astro): on the homepage, All tools and the icon page.
// It only shows links already in the page, and what is typed is never sent anywhere.
import { expect, test } from '@playwright/test';

const found = (page: import('@playwright/test').Page) => page.locator('[data-toolsearch-results] li:not([hidden]) .toolsearch__name');

test.describe('quick tool search', () => {
  for (const path of ['/', '/tools/', '/apps/']) {
    test(`${path}: a few letters show the matching tools, and Enter opens the first`, async ({ page }) => {
      const asked: string[] = [];
      page.on('request', (r) => asked.push(r.url()));
      await page.goto(path);
      const box = page.getByRole('searchbox', { name: 'Find a tool' });
      await expect(box).toBeVisible();
      await expect(page.locator('[data-toolsearch-results]')).toBeHidden();

      await box.fill('merge');
      await expect(found(page).first()).toHaveText('Merge PDF');
      // Everyday words lead to the tool's own: "join" means merge, "shrink photo" means compress image.
      await box.fill('join');
      await expect(found(page).first()).toHaveText('Merge PDF');
      await box.fill('shrink photo');
      await expect(found(page)).toHaveText(['Compress Image']);
      await expect(page.locator('[data-toolsearch-status]')).toHaveText('1 tool found');
      await box.fill('zzqx');
      await expect(page.locator('[data-toolsearch-none]')).toBeVisible();
      await box.press('Escape');
      await expect(box).toHaveValue('');
      await expect(page.locator('[data-toolsearch-results]')).toBeHidden();

      // Typing asked the server for nothing.
      const before = asked.length;
      await box.fill('passport');
      await expect(found(page).first()).toHaveText('Passport Photo');
      expect(asked.slice(before)).toEqual([]);
      await box.press('Enter');
      await expect(page).toHaveURL(/\/passport-photo\/$/);
    });
  }
});
