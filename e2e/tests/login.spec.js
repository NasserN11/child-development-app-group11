import { test, expect } from '@playwright/test';
import { login } from './helpers.js';

test('parent can log in and sees the parent menu', async ({ page }) => {
  await login(page, 'parent@example.com', 'password123');
  await expect(page.getByText('Welcome, Parent One')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Documents' })).toBeVisible();
});

test('wrong password shows an error and stays on login', async ({ page }) => {
  await login(page, 'parent@example.com', 'wrong-password');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('child sees no Documents link and cannot open /documents', async ({ page }) => {
  await login(page, 'child@example.com', 'password123');
  await expect(page.getByRole('link', { name: 'Tasks' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Documents' })).toHaveCount(0);

  await page.goto('/documents');
  await expect(page.getByRole('heading', { name: 'Documents' })).toHaveCount(0);
});