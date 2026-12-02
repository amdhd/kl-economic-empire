import { expect, test } from '@playwright/test';
import { runHours, startCampaign } from './helpers';

test('first campaign runs the quick tour once, Esc skips it', async ({ page }) => {
  await page.addInitScript(() => { sessionStorage.setItem('klDevNoSave', '1'); sessionStorage.setItem('klCoachTest', '1'); });
  await page.goto('/');
  await page.getByTestId('start-campaign').click();
  await expect(page.getByTestId('coach')).toContainText('1 / 6');
  await page.getByTestId('coach-next').click();
  await expect(page.getByTestId('coach')).toContainText('2 / 6');
  await expect(page.getByTestId('coach-highlight')).toBeVisible();
  // Space still drives the game while the tour is up (it never traps input).
  await page.keyboard.press('Space');
  await expect(page.getByTestId('coach')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('coach')).toHaveCount(0);
  // A second campaign on the same device does not repeat the tour.
  await page.getByTestId('btn-new-game').click();
  await page.getByTestId('start-campaign').click();
  await expect(page.getByTestId('coach')).toHaveCount(0);
  // Help can replay it.
  await page.keyboard.press('?');
  await page.getByTestId('replay-tour').click();
  await expect(page.getByTestId('coach')).toContainText('1 / 6');
});

test('dialogs trap focus, close on Esc and leave the panel behind open', async ({ page }) => {
  await startCampaign(page);
  await page.getByTestId('nav-overview').click();
  await expect(page.getByText('President’s briefing')).toBeVisible();
  await page.keyboard.press('?');
  const help = page.getByRole('dialog', { name: 'Help and shortcuts' });
  await expect(help).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[aria-label="Help and shortcuts"]'))).toBe(true);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('[aria-label="Help and shortcuts"]'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await expect(page.getByText('President’s briefing')).toBeVisible();
  // The New game dialog closes on Esc once a campaign is under way (before that it is the only way in).
  await runHours(page, 1);
  await page.getByTestId('btn-new-game').click();
  await expect(page.getByTestId('new-game')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('new-game')).toHaveCount(0);
});
