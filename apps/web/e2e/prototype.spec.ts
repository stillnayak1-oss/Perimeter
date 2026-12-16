import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Perimeter Full Prototype Flow & Accessibility', () => {
  test('walks through Splash -> Onboarding -> Login -> Home -> Start -> Active -> Result -> Map -> Capture -> Leaderboard -> Profile -> Territories -> History', async ({
    page,
  }) => {
    await page.goto('/');

    // Onboarding
    await page.waitForURL(/\/(onboarding|login)/);
    if (page.url().includes('/onboarding')) {
      await page.getByRole('button', { name: 'Skip' }).click();
    }

    await expect(page).toHaveURL(/\/login/);
    const axeLogin = await new AxeBuilder({ page }).analyze();
    expect(axeLogin.violations).toEqual([]);

    // Enter mock mode
    await page.getByRole('button', { name: /Enter Offline Demo/i }).click();
    await expect(page).toHaveURL(/\/home/);
    await expect(page.getByText(/12\.84 km²/i)).toBeVisible();

    // Start Activity -> Active -> Finish -> Result
    await page.getByRole('button', { name: /Start Activity/i }).first().click();
    await expect(page).toHaveURL(/\/activity\/start/);
    await page.getByRole('button', { name: /START RUN/i }).click();
    await expect(page).toHaveURL(/\/activity\/active/);
    await page.getByRole('button', { name: /^Finish$/i }).click();
    await expect(page).toHaveURL(/\/activity\/result\//);

    // Map -> Capture flow
    await page.getByRole('button', { name: /View Territory/i }).click();
    await expect(page).toHaveURL(/\/map/);
    await page.goto('/capture');
    await expect(page.getByText(/Territory Contest/i)).toBeVisible();

    // Leaderboard & Profile & My Territories & History
    await page.goto('/leaderboard');
    await expect(page.getByText(/@atul_runner/i)).toBeVisible();

    await page.goto('/profile');
    await expect(page.getByText('Atul Sharma')).toBeVisible();

    await page.goto('/territories');
    await expect(page.getByText('Neemrana Fort Core')).toBeVisible();
    await page.getByText('Neemrana Fort Core').click();
    await expect(page).toHaveURL(/\/territories\/.*\/history/);
  });
});
