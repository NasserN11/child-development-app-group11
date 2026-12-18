import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { login } from './helpers.js';

const fileName = `e2e-report-${Date.now()}.pdf`;
const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');

test.describe.configure({ mode: 'serial' });

test('parent uploads a PDF and downloads the same bytes', async ({ page }) => {
  await login(page, 'parent@example.com');
  await page.getByRole('link', { name: 'Documents' }).click();

  await page.locator('input[type="file"]').setInputFiles({
    name: fileName,
    mimeType: 'application/pdf',
    buffer: pdfBytes,
  });
  await page.getByRole('button', { name: 'Upload' }).click();

  await expect(page.getByText('Document uploaded.')).toBeVisible();
  const row = page.getByRole('row', { name: new RegExp(fileName) });
  await expect(row).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await row.getByRole('button', { name: 'Download' }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toBe(fileName);
  const received = fs.readFileSync(await download.path());
  expect(received.equals(pdfBytes)).toBe(true);
});

test('a fake PDF is rejected and not listed', async ({ page }) => {
  await login(page, 'parent@example.com');
  await page.getByRole('link', { name: 'Documents' }).click();

  const fakeName = `e2e-fake-${Date.now()}.pdf`;
  await page.locator('input[type="file"]').setInputFiles({
    name: fakeName,
    mimeType: 'application/pdf',
    buffer: Buffer.from('this is plain text, not a PDF'),
  });
  await page.getByRole('button', { name: 'Upload' }).click();

  await expect(page.locator('.error-text')).toBeVisible();
  await expect(page.getByRole('row', { name: new RegExp(fakeName) })).toHaveCount(0);
});

test('the linked specialist can see the uploaded document', async ({ page }) => {
  await login(page, 'specialist1@example.com');
  await page.getByRole('link', { name: 'Documents' }).click();
  await expect(page.getByRole('row', { name: new RegExp(fileName) })).toBeVisible();
});