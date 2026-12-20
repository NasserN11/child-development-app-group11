import { test as base, expect } from '@playwright/test';
import { login } from './helpers.js';

const specialistEmail = 'specialist2@example.com';
const existingSpecialistEmail = 'specialist1@example.com';

const test = base.extend({
  // Fixture teardown has its own timeout budget, even if the test times out.
  restoreSpecialistLinks: async ({ page }, use) => {
    let restore;
    try {
      await use(callback => { restore = callback; });
    } finally {
      if (restore) await restore(page);
    }
  },
});

// Keep the lifecycle in one test: no scenario depends on another test's state.
// SRS: FR-M2-01/02/03/05/06/08 and the viewing authorization in FR-M3-09.
test('M2: parent manages a specialist link and schedule access follows the current relationship', async ({
  page: parentPage, browser, baseURL, restoreSpecialistLinks,
}) => {
  const specialistContext = await browser.newContext({ baseURL });
  let childId;
  let parentHeaders;
  let originalLinks;
  let linkAttempted = false;

  async function readLinks() {
    const response = await parentPage.request.get(`/api/children/${childId}/specialists`, {
      headers: parentHeaders,
    });
    expect(response.status()).toBe(200);
    return (await response.json()).specialists;
  }

  restoreSpecialistLinks(async cleanupPage => {
    if (!linkAttempted) return;
    // Also clean up if POST succeeded but a later assertion failed. Never
    // remove pre-existing links, especially the specialist1 document fixture.
    const remaining = await readLinks();
    for (const link of remaining.filter(candidate =>
      candidate.specialistEmail === specialistEmail &&
      !originalLinks.some(original => original.linkId === candidate.linkId))) {
      const removed = await cleanupPage.request.delete(`/api/specialist-links/${link.linkId}`, {
        headers: parentHeaders,
      });
      expect(removed.status()).toBe(200);
    }
    expect(await readLinks()).toEqual(originalLinks);
  });

  try {
    const specialistPage = await specialistContext.newPage();
    await login(parentPage, 'parent@example.com');
    await expect(parentPage.getByRole('heading', { name: 'Welcome, Parent One' })).toBeVisible();
    await login(specialistPage, specialistEmail);
    await expect(specialistPage.getByRole('heading', { name: 'Welcome, Specialist Two' })).toBeVisible();

    const parentToken = await parentPage.evaluate(() => localStorage.getItem('token'));
    const specialistToken = await specialistPage.evaluate(() => localStorage.getItem('token'));
    expect(parentToken).toBeTruthy();
    expect(specialistToken).toBeTruthy();
    parentHeaders = { Authorization: `Bearer ${parentToken}` };
    // Reuse this exact token before linking and after unlinking; never log in again.
    const specialistHeaders = { Authorization: `Bearer ${specialistToken}` };

    const childrenResponse = await parentPage.request.get('/api/schedule/children', {
      headers: parentHeaders,
    });
    expect(childrenResponse.status()).toBe(200);
    const { children } = await childrenResponse.json();
    const child = children.find(candidate => candidate.name === 'Child One');
    expect(child).toEqual(expect.objectContaining({ id: expect.any(Number), name: 'Child One' }));
    childId = child.id;

    originalLinks = await readLinks();
    expect(originalLinks.filter(link => link.specialistEmail === specialistEmail)).toHaveLength(0);
    expect(originalLinks.filter(link => link.specialistEmail === existingSpecialistEmail)).toHaveLength(1);

    // Take the actual displayed week from the parent, avoiding fixed dates/IDs.
    const parentSchedulePromise = parentPage.waitForResponse(response =>
      new URL(response.url()).pathname === `/api/children/${childId}/events` &&
      response.request().method() === 'GET');
    await parentPage.getByRole('link', { name: 'Schedule', exact: true }).click();
    const parentScheduleResponse = await parentSchedulePromise;
    expect(parentScheduleResponse.status()).toBe(200);
    const parentSchedule = await parentScheduleResponse.json();
    expect(parentSchedule.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: 'Reading practice' }),
      expect.objectContaining({ title: 'Speech therapy' }),
    ]));
    const scheduleUrl = `/api/children/${childId}/events?weekStart=${parentSchedule.weekStart}`;

    const specialistRow = parentPage.getByRole('listitem').filter({ hasText: specialistEmail });
    const existingRow = parentPage.getByRole('listitem').filter({ hasText: existingSpecialistEmail });
    let linkId;
    let linkedState;

    await test.step('An unlinked specialist cannot view the child schedule (FR-M2-05)', async () => {
      await specialistPage.getByRole('link', { name: 'Schedule', exact: true }).click();
      await expect(specialistPage.getByText('No children are linked to this account.', { exact: true })).toBeVisible();
      await expect(specialistPage.getByRole('combobox', { name: 'Child', exact: true })).toHaveCount(0);
      const denied = await specialistPage.request.get(scheduleUrl, { headers: specialistHeaders });
      expect(denied.status()).toBe(403);
      expect(await denied.json()).toEqual({ error: 'Forbidden' });
    });

    await test.step('The parent links a registered specialist by email and type (FR-M2-01)', async () => {
      await parentPage.getByRole('link', { name: 'Specialists', exact: true }).click();
      await parentPage.getByLabel('Child ID', { exact: true }).fill(String(childId));
      await parentPage.getByRole('button', { name: 'Load Specialists' }).click();
      await expect(existingRow).toBeVisible();
      await expect(specialistRow).toHaveCount(0);
      await parentPage.getByLabel('Specialist Email').fill(specialistEmail);
      await parentPage.getByLabel('Specialist Type').selectOption({ label: 'Psychologist' });
      const linkedPromise = parentPage.waitForResponse(response =>
        new URL(response.url()).pathname === '/api/specialist-links' &&
        response.request().method() === 'POST');
      linkAttempted = true;
      await parentPage.getByRole('button', { name: 'Add Specialist', exact: true }).click();
      const linked = await linkedPromise;
      expect(linked.status()).toBe(201);
      ({ linkId } = await linked.json());
      expect(linkId).toEqual(expect.any(Number));
      await expect(parentPage.getByRole('status')).toHaveText('Specialist linked successfully.');
    });

    await test.step('The new specialist appears in the persisted list (FR-M2-02)', async () => {
      await expect(specialistRow).toHaveCount(1);
      await expect(specialistRow).toContainText('Specialist Two');
      await expect(specialistRow).toContainText('Psychologist');
      linkedState = await readLinks();
      expect(linkedState).toHaveLength(originalLinks.length + 1);
      expect(linkedState).toEqual(expect.arrayContaining([
        ...originalLinks,
        expect.objectContaining({ linkId, specialistEmail, specialistType: 'Psychologist' }),
      ]));
      await parentPage.reload();
      await parentPage.getByLabel('Child ID', { exact: true }).fill(String(childId));
      await parentPage.getByRole('button', { name: 'Load Specialists' }).click();
      await expect(specialistRow).toBeVisible();
      await expect(existingRow).toBeVisible();
    });

    await test.step('Duplicate links are rejected without changing the list (FR-M2-08)', async () => {
      await parentPage.getByLabel('Specialist Email').fill(specialistEmail);
      await parentPage.getByLabel('Specialist Type').selectOption({ label: 'Psychologist' });
      const duplicatePromise = parentPage.waitForResponse(response =>
        new URL(response.url()).pathname === '/api/specialist-links' &&
        response.request().method() === 'POST');
      await parentPage.getByRole('button', { name: 'Add Specialist', exact: true }).click();
      const duplicate = await duplicatePromise;
      expect(duplicate.status()).toBe(409);
      expect(await duplicate.json()).toEqual({ error: 'Specialist already linked to this child' });
      await expect(parentPage.locator('.error-text')).toHaveText('Specialist already linked to this child');
      await expect(specialistRow).toHaveCount(1);
      expect(await readLinks()).toEqual(linkedState);
    });

    await test.step('The newly linked specialist can view the schedule in the same session (FR-M2-05)', async () => {
      const allowed = await specialistPage.request.get(scheduleUrl, { headers: specialistHeaders });
      expect(allowed.status()).toBe(200);
      expect(await allowed.json()).toEqual(parentSchedule);
      await specialistPage.reload();
      await expect(specialistPage.getByRole('combobox', { name: 'Child', exact: true })).toHaveValue(String(childId));
      await expect(specialistPage.getByRole('heading', { name: 'Reading practice', exact: true })).toBeVisible();
      await expect(specialistPage.getByRole('heading', { name: 'Speech therapy', exact: true })).toBeVisible();
    });

    await test.step('The parent unlinks the specialist through the confirmation dialog (FR-M2-03)', async () => {
      // Dismissing the dialog must leave both the link and access intact.
      let dismissedMessage;
      parentPage.once('dialog', async dialog => {
        dismissedMessage = dialog.message();
        await dialog.dismiss();
      });
      await specialistRow.getByRole('button', { name: 'Remove', exact: true }).click();
      expect(dismissedMessage).toBe('Are you sure you want to unlink Specialist Two?');
      await expect(specialistRow).toBeVisible();
      expect(await readLinks()).toEqual(linkedState);
      expect((await specialistPage.request.get(scheduleUrl, { headers: specialistHeaders })).status()).toBe(200);

      let confirmedType;
      let confirmedMessage;
      parentPage.once('dialog', async dialog => {
        confirmedType = dialog.type();
        confirmedMessage = dialog.message();
        await dialog.accept();
      });
      const unlinkPromise = parentPage.waitForResponse(response =>
        new URL(response.url()).pathname === `/api/specialist-links/${linkId}` &&
        response.request().method() === 'DELETE');
      await specialistRow.getByRole('button', { name: 'Remove', exact: true }).click();
      const unlinked = await unlinkPromise;
      expect(confirmedType).toBe('confirm');
      expect(confirmedMessage).toBe('Are you sure you want to unlink Specialist Two?');
      expect(unlinked.status()).toBe(200);
      await expect(parentPage.getByRole('status')).toHaveText('Specialist unlinked successfully.');
      await expect(specialistRow).toHaveCount(0);
      await expect(existingRow).toBeVisible();
    });

    await test.step('Access is immediately revoked while the same JWT remains valid (FR-M2-06, FR-M3-09)', async () => {
      // No reload, new login or polling before checking backend authorization.
      const denied = await specialistPage.request.get(scheduleUrl, { headers: specialistHeaders });
      expect(denied.status()).toBe(403);
      expect(await denied.json()).toEqual({ error: 'Forbidden' });
      const authenticated = await specialistPage.request.get('/api/me', { headers: specialistHeaders });
      expect(authenticated.status()).toBe(200);
      expect(await authenticated.json()).toEqual(expect.objectContaining({
        email: specialistEmail, role: 'specialist',
      }));
      expect(await specialistPage.evaluate(() => localStorage.getItem('token'))).toBe(specialistToken);

      // The specialist still has the previously authorized schedule mounted.
      const staleSchedulePromise = specialistPage.waitForResponse(response =>
        new URL(response.url()).pathname === `/api/children/${childId}/events` &&
        response.request().method() === 'GET');
      await specialistPage.getByRole('button', { name: 'Next week', exact: true }).click();
      expect((await staleSchedulePromise).status()).toBe(403);
      await expect(specialistPage.getByRole('alert')).toHaveText('Forbidden');
      await specialistPage.reload();
      await expect(specialistPage.getByText('No children are linked to this account.', { exact: true })).toBeVisible();
      await expect(specialistPage.getByRole('combobox', { name: 'Child', exact: true })).toHaveCount(0);
      expect(await specialistPage.evaluate(() => localStorage.getItem('token'))).toBe(specialistToken);
      expect(await readLinks()).toEqual(originalLinks);
    });
  } finally {
    await specialistContext.close();
  }
});
