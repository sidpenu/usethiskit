// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseFiles, openTool, saved, watchNetwork, watchProblems } from './helpers';

test.describe('JSON Formatter', () => {
  test('formats and minifies without changing a long number', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'json-formatter');
    const network = watchNetwork(page);
    await frame.getByLabel('Your JSON').fill('{"id":12345678901234567890,"price":1.10,"tags":["a","b"]}');
    await expect(frame.getByLabel('Result')).toHaveValue('{\n  "id": 12345678901234567890,\n  "price": 1.10,\n  "tags": [\n    "a",\n    "b"\n  ]\n}');
    await expect(frame.locator('#json-status')).toContainText('Valid JSON');
    await expect(frame.locator('#json-status')).toContainText('kept it exactly as written');

    await frame.getByRole('button', { name: 'Minify' }).click();
    await expect(frame.getByLabel('Result')).toHaveValue('{"id":12345678901234567890,"price":1.10,"tags":["a","b"]}');
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('explains a mistake and can fix the common ones', async ({ page }) => {
    const frame = await openTool(page, 'json-formatter');
    await frame.getByLabel('Your JSON').fill("{'name': 'Asha', // a note\n \"paid\": True,}");
    await expect(frame.locator('#json-status')).toContainText('not valid JSON');
    await expect(frame.locator('.jsonproblem')).toContainText('Line 1, column 2');
    await frame.getByRole('button', { name: 'Fix it for me' }).click();
    await expect(frame.locator('#json-status')).toContainText('Valid JSON');
    await expect(frame.getByLabel('Result')).toHaveValue('{\n  "name": "Asha",\n  "paid": true\n}');
  });

  test('a mistake on an empty line is explained without stray text', async ({ page }) => {
    const frame = await openTool(page, 'json-formatter');
    await frame.getByLabel('Your JSON').fill('{"a": 1,\n\n');
    await expect(frame.locator('.jsonproblem')).toBeVisible();
    await expect(frame.locator('.jsonproblem')).not.toContainText('null');
  });

  test('opens a file and saves the result under the same name', async ({ page }) => {
    const frame = await openTool(page, 'json-formatter');
    await chooseFiles(frame, ['order.json']);
    await expect(frame.getByLabel('Result')).toHaveValue(/"id": 12345678901234567890/);
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('order.json');
    expect(readFileSync(file.path, 'utf8')).toBe('{\n  "id": 12345678901234567890,\n  "paid": true,\n  "items": [\n    {\n      "sku": "TEA-200",\n      "qty": 2\n    }\n  ]\n}');
  });
});
