// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseFiles, openTool, saved, watchNetwork, watchProblems } from './helpers';

test.describe('CSV to JSON', () => {
  test('turns a table into JSON and keeps codes and long IDs as they were written', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'csv-to-json');
    const network = watchNetwork(page);
    await frame.getByLabel('Your CSV').fill('name,code,id,qty\n"Rao, Asha",007,12345678901234567890,3\n');
    await expect(frame.getByLabel('Result')).toHaveValue('[\n  {\n    "name": "Rao, Asha",\n    "code": "007",\n    "id": "12345678901234567890",\n    "qty": 3\n  }\n]');
    await expect(frame.locator('#csv-status')).toContainText('1 row, 4 columns. Separated by commas.');
    await expect(frame.locator('#csv-status')).toContainText('2 cells that look like numbers were kept as text');

    await frame.getByLabel('Turn plain numbers, true and false into values').uncheck();
    await expect(frame.getByLabel('Result')).toHaveValue(/"qty": "3"/);
    await frame.getByLabel('The first row holds the column names').uncheck();
    await expect(frame.getByLabel('Result')).toHaveValue('[\n  ["name", "code", "id", "qty"],\n  ["Rao, Asha", "007", "12345678901234567890", "3"]\n]');
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('opens a file with semicolons and saves the JSON under the same name', async ({ page }) => {
    const frame = await openTool(page, 'csv-to-json');
    await chooseFiles(frame, ['people.csv']);
    await expect(frame.locator('#csv-status')).toContainText('2 rows, 4 columns. Separated by semicolons.');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('people.json');
    expect(JSON.parse(readFileSync(file.path, 'utf8'))).toEqual([
      { name: 'Rao; Asha', postcode: '01234', 'order id': '12345678901234567890', price: '4,50' },
      { name: 'Ben Okoro', postcode: 90210, 'order id': 17, price: 12 },
    ]);
  });

  test('turns JSON into a table, with numbers copied as written', async ({ page }) => {
    const frame = await openTool(page, 'csv-to-json');
    await frame.getByRole('button', { name: 'JSON to CSV' }).click();
    await frame.getByLabel('Your JSON').fill('[{"name":"Rao, Asha","id":12345678901234567890},{"name":"Ben","tags":["a"]}]');
    await expect(frame.getByLabel('Result')).toHaveValue('name,id,tags\n"Rao, Asha",12345678901234567890,\nBen,,"[""a""]"\n');
    await expect(frame.locator('#csv-status')).toContainText('2 rows, 3 columns.');
    await expect(frame.locator('#csv-status')).toContainText('1 cell holds a list or a record');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('table.csv');
    expect(readFileSync(file.path, 'utf8')).toBe('name,id,tags\r\n"Rao, Asha",12345678901234567890,\r\nBen,,"[""a""]"\r\n');
  });

  test('mistakes are explained in plain words', async ({ page }) => {
    const frame = await openTool(page, 'csv-to-json');
    await frame.getByLabel('Your CSV').fill('a,b\n1,"two\n');
    await expect(frame.locator('#csv-status')).toContainText('A quote opened on line 2 is never closed.');
    await expect(frame.getByRole('button', { name: 'Download' })).toBeDisabled();
    await frame.getByRole('button', { name: 'JSON to CSV' }).click();
    await frame.getByLabel('Your JSON').fill('42');
    await expect(frame.locator('#csv-status')).toContainText('single value');
  });
});
