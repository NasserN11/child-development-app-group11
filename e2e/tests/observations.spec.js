import { randomUUID } from 'node:crypto';
import { test as base, expect } from '@playwright/test';
import { login } from './helpers.js';

const date = '2026-12-21';
const secondSpecialist = 'specialist2@example.com';

// Each test owns its sessions and restores only links it created. Observation
// records stay in Playwright's temporary database, with unique content per run.
const test = base.extend({
  accounts: async ({ page, browser, baseURL }, use) => {
    const contexts = [];
    let parent;
    let childId;
    let originalLinks;

    async function signIn(email, existingPage) {
      let accountPage = existingPage;
      if (!accountPage) {
        const context = await browser.newContext({ baseURL });
        contexts.push(context);
        accountPage = await context.newPage();
      }
      await login(accountPage, email);
      await expect(accountPage.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
      const { token, user } = await accountPage.evaluate(() => ({
        token: localStorage.getItem('token'),
        user: JSON.parse(localStorage.getItem('user')),
      }));
      expect(token).toBeTruthy();
      return { page: accountPage, token, user, headers: { Authorization: `Bearer ${token}` } };
    }

    async function readLinks() {
      const response = await parent.page.request.get(`/api/children/${childId}/specialists`, {
        headers: parent.headers,
      });
      expect(response.status()).toBe(200);
      return (await response.json()).specialists;
    }

    try {
      parent = await signIn('parent@example.com', page);
      const children = await page.request.get('/api/children', { headers: parent.headers });
      expect(children.status()).toBe(200);
      const child = (await children.json()).find(candidate => candidate.name === 'Child One');
      expect(child).toEqual(expect.objectContaining({ id: expect.any(Number) }));
      childId = child.id;
      originalLinks = await readLinks();
      expect(originalLinks.filter(link => link.specialistEmail === secondSpecialist)).toHaveLength(0);
      expect(originalLinks.filter(link => link.specialistEmail === 'specialist1@example.com')).toHaveLength(1);
      await use({ parent, childId, endpoint: `/api/children/${childId}/observations`, signIn, readLinks });
    } finally {
      try {
        if (originalLinks) {
          const remaining = await readLinks();
          for (const link of remaining.filter(candidate =>
            candidate.specialistEmail === secondSpecialist &&
            !originalLinks.some(original => original.linkId === candidate.linkId))) {
            const removed = await page.request.delete(`/api/specialist-links/${link.linkId}`, {
              headers: parent.headers,
            });
            expect(removed.status()).toBe(200);
          }
          expect(await readLinks()).toEqual(originalLinks);
        }
      } finally {
        await Promise.all(contexts.map(context => context.close()));
      }
    }
  },
});

function responseFor(page, method, pathname) {
  return page.waitForResponse(response =>
    new URL(response.url()).pathname === pathname && response.request().method() === method);
}

async function openObservations(account, childId) {
  await account.page.getByRole('link', { name: 'Observations', exact: true }).click();
  await expect(account.page.getByRole('heading', { name: 'Observations', exact: true })).toBeVisible();
  await expect(account.page.getByRole('combobox', { name: 'Child', exact: true })).toHaveValue(String(childId));
}

async function createInBrowser(account, childId, endpoint, content) {
  await openObservations(account, childId);
  await account.page.getByLabel('Observation date', { exact: true }).fill(date);
  await account.page.getByLabel('Observation content', { exact: true }).fill(content);
  const createdPromise = responseFor(account.page, 'POST', endpoint);
  await account.page.getByRole('button', { name: 'Add observation', exact: true }).click();
  const created = await createdPromise;
  expect(created.status()).toBe(201);
  const observation = await created.json();
  expect(observation).toMatchObject({
    childId, authorId: account.user.id, observationDate: date, content, edited: false,
  });
  await expect(account.page.getByRole('article').filter({ hasText: content })).toBeVisible();
  await expect(account.page.getByRole('status')).toHaveText('Observation added.');
  return observation;
}

test('M5: a linked specialist creates and edits an observation that the parent can read', async ({ accounts }) => {
  const { parent, childId, endpoint, signIn } = accounts;
  const specialist = await signIn('specialist1@example.com');
  const runId = randomUUID();
  const content = `Synthetic reading observation ${runId}`;
  const updatedContent = `Synthetic updated reading observation ${runId}`;
  const observation = await createInBrowser(specialist, childId, endpoint, content);
  const row = specialist.page.getByRole('article').filter({ hasText: runId });
  await expect(row).toContainText('Specialist One');
  await expect(row).toContainText(date);
  await expect(row.getByText('Edited', { exact: true })).toHaveCount(0);

  await row.getByRole('button', { name: 'Edit', exact: true }).click();
  await specialist.page.getByLabel('Edit observation content', { exact: true }).fill(updatedContent);
  const editedPromise = responseFor(specialist.page, 'PATCH', `${endpoint}/${observation.id}`);
  await specialist.page.getByRole('button', { name: 'Save changes', exact: true }).click();
  const edited = await editedPromise;
  expect(edited.status()).toBe(200);
  expect(await edited.json()).toMatchObject({
    id: observation.id, content: updatedContent, observationDate: date,
    authorId: specialist.user.id, createdAt: observation.createdAt, edited: true,
    updatedAt: expect.any(String),
  });
  await expect(row.getByText(updatedContent, { exact: true })).toBeVisible();
  await expect(row.getByText('Edited', { exact: true })).toBeVisible();
  await expect(specialist.page.getByRole('status')).toHaveText('Observation updated.');

  await openObservations(parent, childId);
  const parentRow = parent.page.getByRole('article').filter({ hasText: runId });
  await expect(parentRow.getByText(updatedContent, { exact: true })).toBeVisible();
  await expect(parentRow).toContainText('Specialist One');
  await expect(parentRow.getByText('Edited', { exact: true })).toBeVisible();
  await expect(parentRow.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  await expect(parent.page.getByRole('button', { name: 'Add observation', exact: true })).toHaveCount(0);
  await parent.page.reload();
  await expect(parentRow.getByText(updatedContent, { exact: true })).toBeVisible();
  const persisted = await parent.page.request.get(endpoint, { headers: parent.headers });
  expect(persisted.status()).toBe(200);
  expect(await persisted.json()).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: observation.id, content: updatedContent, edited: true }),
  ]));
});

test('M5: children and unlinked specialists are denied and parents cannot write observations', async ({ accounts, request }) => {
  const { parent, childId, endpoint, signIn } = accounts;
  const specialist = await signIn('specialist1@example.com');
  const content = `Synthetic access-control observation ${randomUUID()}`;
  const created = await specialist.page.request.post(endpoint, {
    headers: specialist.headers, data: { observationDate: date, content },
  });
  expect(created.status()).toBe(201);
  const observation = await created.json();

  const unlinked = await signIn(secondSpecialist);
  await unlinked.page.getByRole('link', { name: 'Observations', exact: true }).click();
  await expect(unlinked.page.getByText('No children are linked to your account yet.', { exact: true })).toBeVisible();
  await expect(unlinked.page.getByRole('combobox', { name: 'Child', exact: true })).toHaveCount(0);
  await expect(unlinked.page.getByRole('article')).toHaveCount(0);
  await expect(unlinked.page.getByRole('button', { name: 'Add observation', exact: true })).toHaveCount(0);

  const child = await signIn('child@example.com');
  await expect(child.page.getByRole('link', { name: 'Observations', exact: true })).toHaveCount(0);
  await child.page.goto('/observations');
  await expect(child.page).toHaveURL(/\/tasks$/);
  await expect(child.page.getByRole('heading', { name: 'Observations', exact: true })).toHaveCount(0);

  expect((await request.get(endpoint)).status()).toBe(401);
  expect((await request.post(endpoint, {
    data: { observationDate: date, content: 'Unauthenticated creation' },
  })).status()).toBe(401);
  expect((await request.patch(`${endpoint}/${observation.id}`, {
    data: { content: 'Unauthenticated change' },
  })).status()).toBe(401);

  for (const denied of [unlinked, child]) {
    expect((await denied.page.request.get(endpoint, { headers: denied.headers })).status()).toBe(403);
    expect((await denied.page.request.post(endpoint, {
      headers: denied.headers, data: { observationDate: date, content: 'Denied creation' },
    })).status()).toBe(403);
    expect((await denied.page.request.patch(`${endpoint}/${observation.id}`, {
      headers: denied.headers, data: { content: 'Denied change' },
    })).status()).toBe(403);
  }
  expect((await parent.page.request.post(endpoint, {
    headers: parent.headers, data: { observationDate: date, content: 'Parent cannot create' },
  })).status()).toBe(403);
  expect((await parent.page.request.patch(`${endpoint}/${observation.id}`, {
    headers: parent.headers, data: { content: 'Parent cannot edit' },
  })).status()).toBe(403);
  const unchanged = await parent.page.request.get(endpoint, { headers: parent.headers });
  expect(unchanged.status()).toBe(200);
  expect(await unchanged.json()).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: observation.id, content, edited: false }),
  ]));
});

test('M5: unlink immediately revokes the author session without deleting the observation', async ({ accounts }) => {
  const { parent, childId, endpoint, signIn, readLinks } = accounts;
  const specialist = await signIn(secondSpecialist);
  const originalLinks = await readLinks();
  await parent.page.getByRole('link', { name: 'Specialists', exact: true }).click();
  await parent.page.getByLabel('Child ID', { exact: true }).fill(String(childId));
  await parent.page.getByRole('button', { name: 'Load Specialists' }).click();
  await expect(parent.page.getByRole('listitem').filter({ hasText: 'specialist1@example.com' })).toBeVisible();
  await parent.page.getByLabel('Specialist Email').fill(secondSpecialist);
  await parent.page.getByLabel('Specialist Type').selectOption({ label: 'Psychologist' });
  const linkPromise = responseFor(parent.page, 'POST', '/api/specialist-links');
  await parent.page.getByRole('button', { name: 'Add Specialist', exact: true }).click();
  const linked = await linkPromise;
  expect(linked.status()).toBe(201);
  const { linkId } = await linked.json();

  const runId = randomUUID();
  const content = `Synthetic retained observation ${runId}`;
  const observation = await createInBrowser(specialist, childId, endpoint, content);
  const otherSpecialist = await signIn('specialist1@example.com');
  await openObservations(otherSpecialist, childId);
  const otherRow = otherSpecialist.page.getByRole('article').filter({ hasText: runId });
  await expect(otherRow.getByText(content, { exact: true })).toBeVisible();
  await expect(otherRow.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  expect((await otherSpecialist.page.request.patch(`${endpoint}/${observation.id}`, {
    headers: otherSpecialist.headers, data: { content: 'Another specialist cannot edit' },
  })).status()).toBe(403);

  // Keep a valid author's editor mounted while the parent removes the link.
  await specialist.page.getByRole('article').filter({ hasText: runId })
    .getByRole('button', { name: 'Edit', exact: true }).click();
  await specialist.page.getByLabel('Edit observation content', { exact: true }).fill('Unsaved revoked change');
  const secondRow = parent.page.getByRole('listitem').filter({ hasText: secondSpecialist });
  let dialogType;
  let dialogMessage;
  parent.page.once('dialog', async dialog => {
    dialogType = dialog.type();
    dialogMessage = dialog.message();
    await dialog.accept();
  });
  const unlinkPromise = responseFor(parent.page, 'DELETE', `/api/specialist-links/${linkId}`);
  await secondRow.getByRole('button', { name: 'Remove', exact: true }).click();
  const unlinked = await unlinkPromise;
  expect(unlinked.status()).toBe(200);
  expect(dialogType).toBe('confirm');
  expect(dialogMessage).toBe('Are you sure you want to unlink Specialist Two?');

  // First requests after unlink: no new login, reload, polling or token change.
  expect((await specialist.page.request.get(endpoint, { headers: specialist.headers })).status()).toBe(403);
  expect((await specialist.page.request.patch(`${endpoint}/${observation.id}`, {
    headers: specialist.headers, data: { content: 'Revoked API change' },
  })).status()).toBe(403);
  const authenticated = await specialist.page.request.get('/api/me', { headers: specialist.headers });
  expect(authenticated.status()).toBe(200);
  expect(await authenticated.json()).toMatchObject({ email: secondSpecialist, role: 'specialist' });
  expect(await specialist.page.evaluate(() => localStorage.getItem('token'))).toBe(specialist.token);

  const rejectedSave = responseFor(specialist.page, 'PATCH', `${endpoint}/${observation.id}`);
  await specialist.page.getByRole('button', { name: 'Save changes', exact: true }).click();
  expect((await rejectedSave).status()).toBe(403);
  await expect(specialist.page.getByRole('alert')).toBeVisible();
  await expect(specialist.page.getByRole('article')).toHaveCount(0);
  await expect(specialist.page.getByLabel('Edit observation content', { exact: true })).toHaveCount(0);
  expect(await specialist.page.evaluate(() => localStorage.getItem('token'))).toBe(specialist.token);
  await specialist.page.reload();
  await expect(specialist.page.getByText('No children are linked to your account yet.', { exact: true })).toBeVisible();
  await expect(specialist.page.getByRole('combobox', { name: 'Child', exact: true })).toHaveCount(0);

  await openObservations(parent, childId);
  const retained = parent.page.getByRole('article').filter({ hasText: runId });
  await expect(retained.getByText(content, { exact: true })).toBeVisible();
  await expect(retained).toContainText('Specialist Two');
  const preserved = await parent.page.request.get(endpoint, { headers: parent.headers });
  expect(preserved.status()).toBe(200);
  expect(await preserved.json()).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: observation.id, authorId: specialist.user.id, content, edited: false }),
  ]));
  expect(await readLinks()).toEqual(originalLinks);
});
