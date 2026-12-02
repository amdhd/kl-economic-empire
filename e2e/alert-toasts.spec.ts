import { expect, test } from '@playwright/test';
import type { GameState } from '../src/types/game';
import { runHours, startCampaign } from './helpers';
type Dev = { __klDev: { state: () => GameState } };

test('economic alert toasts stay until dismissed, open their explanation, and carry an icon', async ({ page }) => {
  await startCampaign(page);
  await page.getByTestId('btn-settings').click();
  for (const rule of ['treasury', 'housing', 'projects']) await page.getByRole('checkbox', { name: `Enable ${rule} alerts` }).uncheck();
  await page.getByTestId('threshold-unemployment').fill('8');
  await page.evaluate(() => {
    const s = (window as unknown as Dev).__klDev.state();
    s.households.employed = s.households.laborForce * 0.8;
  });
  await runHours(page, 24);
  const toast = page.getByTestId('economic-alert-toast');
  await expect(toast).toContainText('Unemployment');
  await expect(toast.getByLabel('Warning')).toBeVisible();
  // Ordinary toasts disappear after a few seconds; an alert waits for the player.
  await page.waitForTimeout(5500);
  await expect(toast).toBeVisible();
  await toast.getByTestId('toast-investigate').click();
  await expect(page.getByTestId('panel')).toContainText('Why did unemployment change?');
  await expect(toast).toHaveCount(0);
});

test('an alert toast can be dismissed without opening anything', async ({ page }) => {
  await startCampaign(page);
  await page.getByTestId('btn-settings').click();
  for (const rule of ['treasury', 'housing', 'projects']) await page.getByRole('checkbox', { name: `Enable ${rule} alerts` }).uncheck();
  await page.getByTestId('threshold-unemployment').fill('8');
  await page.evaluate(() => {
    const s = (window as unknown as Dev).__klDev.state();
    s.households.employed = s.households.laborForce * 0.8;
  });
  await runHours(page, 24);
  await page.getByTestId('toast-dismiss').click();
  await expect(page.getByTestId('economic-alert-toast')).toHaveCount(0);
});
