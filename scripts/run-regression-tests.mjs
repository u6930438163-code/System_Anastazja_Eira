// @ts-nocheck
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');

const port = Number(process.env.PORT ?? 3000);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const APP_URL = 'http://127.0.0.1:' + port;
const testToken = process.env.SHADOW_TEST_TOKEN;
delete process.env.SHADOW_TEST_TOKEN;
assert.ok(testToken, 'Use a disposable local instance with a matching SHADOW_TEST_TOKEN');
async function openDashboard(page) {
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 15000 });
  assert.equal(new URL(page.url()).origin, APP_URL);
  const input = page.getByLabel('Token administratora', { exact: true });
  await input.fill(testToken);
  await input.press('Enter');
  await page.locator('header nav').waitFor({ timeout: 10000 });
}
const SCREENSHOT_DIR = path.resolve('.playwright-cli');
if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function runRegressionSuite() {
  console.log('=== STARTING ANASTAZJA_OS REGRESSION SUITE ===');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--disable-dev-shm-usage'],
  });

  try {
    // ---------------------------------------------------------
    // TEST SUITE 1: Desktop, Mobile, Zoom (80%, 100%, 125%, 150%, 200%),
    // Viewport Resizes, Scrolling, and Navigation across all 7 tabs
    // ---------------------------------------------------------
    console.log('\n--- [TEST SUITE 1] Desktop, Mobile, Zoom, Viewport, Navigation ---');
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
        console.error('BROWSER_CONSOLE_ERROR:', msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
      console.error('BROWSER_PAGE_ERROR:', err.message);
    });

    console.log('Navigating to', APP_URL);
    await openDashboard(page);
    await page.waitForTimeout(1000);

    // Verify main authenticated view mounted
    const title = await page.title();
    console.log('Page Title:', title);
    assert.match(title, /Anastazja_Os/);

    const initialBodyTextLen = await page.evaluate(() => document.body.innerText.length);
    assert.ok(initialBodyTextLen > 200, 'Page body should have rendered meaningful content');
    console.log('Initial rendered body text length:', initialBodyTextLen);

    // Test Zoom Levels via CDP setPageScaleFactor & CSS zoom
    const zoomLevels = [0.8, 1.0, 1.25, 1.5, 2.0];
    const cdp = await context.newCDPSession(page);

    for (const zoom of zoomLevels) {
      console.log(`Testing Zoom: ${(zoom * 100).toFixed(0)}%...`);
      await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: zoom });
      await page.evaluate((z) => {
        document.body.style.zoom = String(z);
        window.dispatchEvent(new Event('resize'));
        if (window.visualViewport) {
          window.visualViewport.dispatchEvent(new Event('resize'));
        }
      }, zoom);
      await page.waitForTimeout(600);

      const zoomState = await page.evaluate(() => {
        const docEl = document.documentElement;
        const body = document.body;
        const canvases = Array.from(document.querySelectorAll('canvas')).map((c) => ({
          width: c.width,
          height: c.height,
          pixels: c.width * c.height,
          clientW: c.clientWidth,
          clientH: c.clientHeight,
        }));
        const errorBoundary = document.querySelector('[role="alert"]');
        return {
          canvases,
          hasErrorBoundary: Boolean(errorBoundary),
          scrollWidth: docEl.scrollWidth,
          clientWidth: docEl.clientWidth,
          innerWidth: window.innerWidth,
          bodyTextLen: body.innerText.length,
          bgColor: window.getComputedStyle(body).backgroundColor,
        };
      });

      console.log(`  Zoom ${(zoom * 100).toFixed(0)}%: canvases=${zoomState.canvases.length}, textLen=${zoomState.bodyTextLen}, errorBoundary=${zoomState.hasErrorBoundary}`);
      assert.equal(zoomState.hasErrorBoundary, false, `ErrorBoundary should not trigger at ${(zoom * 100).toFixed(0)}% zoom`);
      assert.ok(zoomState.bodyTextLen > 200, `Body text should remain non-empty at ${(zoom * 100).toFixed(0)}% zoom (no white screen)`);
      for (const canvas of zoomState.canvases) {
        assert.ok(canvas.pixels <= 1_250_000, `Canvas backing store (${canvas.pixels}px) exceeds safe 1.2M limit at ${(zoom * 100).toFixed(0)}% zoom`);
      }

      if (zoom === 1.5) {
        const zoom150Path = path.join(SCREENSHOT_DIR, 'desktop-zoom150.png');
        await page.screenshot({ path: zoom150Path });
        console.log('  Saved screenshot:', zoom150Path);
      }
    }

    // Reset zoom back to 1.0
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
    await page.evaluate(() => {
      document.body.style.zoom = '1';
      window.dispatchEvent(new Event('resize'));
    });
    await page.waitForTimeout(400);

    // Test Viewport Resizing
    const viewportsToTest = [
      { width: 1920, height: 1080, name: 'FHD Desktop' },
      { width: 1280, height: 800, name: 'Laptop' },
      { width: 768, height: 1024, name: 'Tablet Portrait' },
      { width: 390, height: 844, name: 'Mobile' },
    ];
    for (const vp of viewportsToTest) {
      console.log(`Testing viewport: ${vp.name} (${vp.width}x${vp.height})...`);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(400);
      const vpCheck = await page.evaluate(() => ({
        hasErrorBoundary: Boolean(document.querySelector('[role="alert"]')),
        textLen: document.body.innerText.length,
      }));
      assert.equal(vpCheck.hasErrorBoundary, false);
      assert.ok(vpCheck.textLen > 200);
    }

    // Reset to desktop 1440x900
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);

    // Test Vertical Scrolling
    console.log('Testing page scroll...');
    await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }));
    await page.waitForTimeout(200);
    const scrollY = await page.evaluate(() => window.scrollY);
    console.log('Scrolled Y position:', scrollY);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(200);

    // Test Navigation across all 7 main tabs
    console.log('Testing navigation across all 7 tabs...');
    const tabs = [
      { id: 'os', label: 'Anastazja_Os' },
      { id: 'chat', label: 'Czat' },
      { id: 'earth', label: 'Ziemia' },
      { id: 'solar', label: 'Obrona Solar' },
      { id: 'vpn', label: 'Sieć i Bezpieczeństwo' },
      { id: 'logs', label: 'Dziennik Systemowy' },
      { id: 'hyperstream', label: 'Transmisje Ebon_Hawk' },
    ];

    for (const tab of tabs) {
      console.log(`Clicking tab: "${tab.label}"...`);
      const tabButton = page.locator('nav[aria-label="Główna nawigacja"] button').filter({ hasText: tab.label }).first();
      await tabButton.click();
      await page.waitForTimeout(500);

      const tabStatus = await page.evaluate((expectedLabel) => {
        const activeTab = document.querySelector('nav[aria-label="Główna nawigacja"] button[aria-current="page"]');
        const errorAlert = document.querySelector('[role="alert"]');
        return {
          activeTabText: activeTab ? activeTab.textContent?.trim() : null,
          hasErrorBoundary: Boolean(errorAlert),
          bodyTextLen: document.body.innerText.length,
        };
      }, tab.label);

      console.log(`  Tab "${tab.label}": activeTabText="${tabStatus.activeTabText}", errorAlert=${tabStatus.hasErrorBoundary}, textLen=${tabStatus.bodyTextLen}`);
      assert.equal(tabStatus.hasErrorBoundary, false, `Tab "${tab.label}" triggered ErrorBoundary!`);
      assert.ok(tabStatus.bodyTextLen > 200, `Tab "${tab.label}" produced blank view!`);

      if (tab.id === 'chat') {
        const chatScreenshotPath = path.join(SCREENSHOT_DIR, 'chat-tab.png');
        await page.screenshot({ path: chatScreenshotPath });
        console.log('  Saved chat screenshot:', chatScreenshotPath);
      }
    }

    // Switch back to Anastazja_Os tab
    await page.locator('nav[aria-label="Główna nawigacja"] button').filter({ hasText: 'Anastazja_Os' }).first().click();
    await page.waitForTimeout(400);

    // Mobile 200% Zoom Check
    console.log('Testing Mobile (390x844) with 200% zoom (Opera mobile reproduction)...');
    await page.setViewportSize({ width: 390, height: 844 });
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2.0 });
    await page.evaluate(() => {
      document.body.style.zoom = '2';
      window.dispatchEvent(new Event('resize'));
    });
    await page.waitForTimeout(800);

    const mobileZoomState = await page.evaluate(() => ({
      hasErrorBoundary: Boolean(document.querySelector('[role="alert"]')),
      bodyTextLen: document.body.innerText.length,
      canvases: Array.from(document.querySelectorAll('canvas')).map((c) => ({
        pixels: c.width * c.height,
        clientW: c.clientWidth,
        clientH: c.clientHeight,
      })),
    }));
    console.log('Mobile 200% state:', mobileZoomState);
    assert.equal(mobileZoomState.hasErrorBoundary, false);
    assert.ok(mobileZoomState.bodyTextLen > 200);

    const mobile200Path = path.join(SCREENSHOT_DIR, 'mobile-zoom200.png');
    await page.screenshot({ path: mobile200Path });
    console.log('Saved mobile 200% screenshot:', mobile200Path);

    // Reset mobile zoom and close context
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.0 });
    await page.evaluate(() => {
      document.body.style.zoom = '1';
    });
    await context.close();

    assert.equal(consoleErrors.length, 0, `Encountered console errors in Suite 1: ${JSON.stringify(consoleErrors)}`);
    assert.equal(pageErrors.length, 0, `Encountered unhandled page errors in Suite 1: ${JSON.stringify(pageErrors)}`);
    console.log('✓ TEST SUITE 1 PASSED WITH 0 CONSOLE ERRORS & 0 PAGE ERRORS');

    // ---------------------------------------------------------
    // TEST SUITE 2: Offline and API Error Handling
    // ---------------------------------------------------------
    console.log('\n--- [TEST SUITE 2] Offline and Network Resilience ---');
    const offlineContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const offlinePage = await offlineContext.newPage();
    const offlineConsoleErrors = [];
    offlinePage.on('console', (msg) => {
      if (msg.type() === 'error') offlineConsoleErrors.push(msg.text());
    });

    await openDashboard(offlinePage);
    await offlinePage.waitForTimeout(500);

    console.log('Simulating offline state for 4 seconds...');
    await offlineContext.setOffline(true);
    await offlinePage.waitForTimeout(4000);

    const duringOffline = await offlinePage.evaluate(() => ({
      hasErrorBoundary: Boolean(document.querySelector('[data-render-error]')),
      isMounted: Boolean(document.querySelector('header')),
      offlineNoticeVisible: document.body.innerText.includes('Offline') || document.body.innerText.includes('offline'),
    }));
    console.log('During offline state:', duringOffline);
    assert.equal(duringOffline.hasErrorBoundary, false);
    assert.equal(duringOffline.offlineNoticeVisible, true);
    assert.equal(duringOffline.isMounted, true, 'App header should remain mounted during offline network blip');

    console.log('Restoring online state...');
    await offlineContext.setOffline(false);
    await offlinePage.waitForTimeout(3000);

    const afterOnline = await offlinePage.evaluate(() => ({
      hasErrorBoundary: Boolean(document.querySelector('[role="alert"]')),
      isMounted: Boolean(document.querySelector('header')),
    }));
    console.log('After online restoration:', afterOnline);
    assert.equal(afterOnline.hasErrorBoundary, false);
    assert.equal(afterOnline.isMounted, true);
    await offlineContext.close();
    console.log('✓ TEST SUITE 2 PASSED (Zero unmounts during network blips)');

    // ---------------------------------------------------------
    // TEST SUITE 3: Continuous >= 125s Stability Observation
    // Verifying zero page reloads, zero DOM remounts, zero canvas resets,
    // active WebSocket and background autonomy ticks.
    // ---------------------------------------------------------
    console.log('\n--- [TEST SUITE 3] Continuous 125-Second Live Stability Observation ---');
    const longContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const longPage = await longContext.newPage();

    let receivedFrames = 0;
    longPage.on('websocket', ws => ws.on('framereceived', () => { receivedFrames++; }));
    const longConsoleErrors = [];
    const longPageErrors = [];
    longPage.on('console', (msg) => {
      if (msg.type() === 'error') {
        longConsoleErrors.push(msg.text());
        console.error('[LONG_OBSERVATION_CONSOLE_ERROR]', msg.text());
      }
    });
    longPage.on('pageerror', (err) => {
      longPageErrors.push(err.message);
      console.error('[LONG_OBSERVATION_PAGE_ERROR]', err.message);
    });

    await openDashboard(longPage);
    await longPage.waitForTimeout(1000);

    // Instrument DOM permanence & reload tracking on window
    await longPage.evaluate(() => {
      window.__bootMark = Date.now();
      window.__headerNode = document.querySelector('header');
      window.__canvasNode = document.querySelector('canvas');
      window.__wsMessageCount = 0;
      window.__navEntriesInitial = performance.getEntriesByType('navigation').length;
    });

    console.log('Starting 125-second continuous observation clock at', new Date().toISOString());
    const startTime = Date.now();
    const TARGET_OBSERVATION_MS = 125_000;

    let sampleInterval = 0;
    while (Date.now() - startTime < TARGET_OBSERVATION_MS) {
      await longPage.waitForTimeout(15_000);
      sampleInterval += 15;

      const metrics = await longPage.evaluate(() => {
        const navEntries = performance.getEntriesByType('navigation').length;
        const currentHeader = document.querySelector('header');
        const currentCanvas = document.querySelector('canvas');
        const errorAlert = document.querySelector('[role="alert"]');
        return {
          bootMarkAlive: typeof window.__bootMark === 'number',
          headerPermanence: window.__headerNode === currentHeader,
          canvasPermanence: window.__canvasNode === currentCanvas,
          navEntries,
          hasErrorBoundary: Boolean(errorAlert),
          bodyTextLen: document.body.innerText.length,
        };
      });

      console.log(`[T+${sampleInterval}s] Stability check: navEntries=${metrics.navEntries}, headerPermanence=${metrics.headerPermanence}, canvasPermanence=${metrics.canvasPermanence}, errorBoundary=${metrics.hasErrorBoundary}`);
      assert.equal(metrics.bootMarkAlive, true, 'Window boot mark lost! Page reloaded unexpectedly!');
      assert.equal(metrics.navEntries, 1, 'Navigation count increased! Full page reload occurred!');
      assert.equal(metrics.headerPermanence, true, 'App root header remounted!');
      assert.equal(metrics.canvasPermanence, true, 'Sphere canvas was torn down / remounted!');
      assert.equal(metrics.hasErrorBoundary, false, 'ErrorBoundary triggered during idle observation!');
    }

    const totalObservationSeconds = Math.round((Date.now() - startTime) / 1000);
    console.log(`✓ CONTINUOUS OBSERVATION COMPLETED: ${totalObservationSeconds}s elapsed.`);
    console.log(`  Console Errors during observation: ${longConsoleErrors.length}`);
    console.log(`  Page Errors during observation: ${longPageErrors.length}`);
    assert.ok(receivedFrames > 1, 'Expected live WebSocket traffic');
    assert.equal(longConsoleErrors.length, 0);
    assert.equal(longPageErrors.length, 0);

    await longContext.close();
    console.log('\n=== ALL REGRESSION TESTS PASSED CLEANLY (100% SUCCESS) ===');
  } finally {
    await browser.close();
  }
}

runRegressionSuite().catch((err) => {
  console.error('REGRESSION SUITE FAILED:', err);
  process.exit(1);
});
