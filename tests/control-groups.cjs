/* SPDX-License-Identifier: Apache-2.0
 * Run with Playwright installed and the offline preview rebuilt.
 * QINGLAN_CHROMIUM may point to an existing Chromium executable.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const directory = process.env.QINGLAN_PREVIEW_DIR
  ? path.resolve(process.env.QINGLAN_PREVIEW_DIR)
  : path.resolve(__dirname, '../../../outputs/luci-theme-qinglan');
for (const name of ['index.html', 'packages.html']) {
  if (!fs.existsSync(path.join(directory, name)))
    throw new Error(`Missing ${name} in ${directory}. Set QINGLAN_PREVIEW_DIR to the offline preview directory.`);
}
const packagesUrl = pathToFileURL(path.join(directory, 'packages.html')).href;
const indexUrl = pathToFileURL(path.join(directory, 'index.html'));
const tolerance = 1;

function inspectLayout() {
  const issues = [];
  const containers = document.querySelectorAll(
    '#maincontent :is(.control-group,.pager,.cbi-page-actions,.cbi-section-actions > div,.add-item,.settings-actions,.button-row,.modal-footer,.form-actions)'
  );
  for (const container of containers) {
    const controls = [...container.children].filter(node =>
      node.matches('button,.btn,.cbi-dropdown,select,input:not([type=hidden],[type=radio],[type=checkbox])') &&
      node.getBoundingClientRect().width && node.getBoundingClientRect().height);
    for (let i = 1; i < controls.length; i++) {
      const before = controls[i - 1].getBoundingClientRect();
      const after = controls[i].getBoundingClientRect();
      const overlap = Math.min(before.bottom, after.bottom) - Math.max(before.top, after.top);
      if (overlap <= Math.min(before.height, after.height) / 2) continue; // Separate flex lines.
      if (Math.abs(before.top - after.top) > 1 || Math.abs(before.bottom - after.bottom) > 1)
        issues.push([container.className, controls[i - 1].outerHTML.slice(0, 120), controls[i].outerHTML.slice(0, 120)]);
    }
  }
  const content = document.querySelector('.main-right');
  if (document.documentElement.scrollWidth > innerWidth + 1 || (content && content.scrollWidth > content.clientWidth + 1))
    issues.push('Page overflows horizontally');
  return issues;
}

async function checkPackages(page) {
  await page.goto(packagesUrl);
  await page.locator('#view.qt-packages').waitFor();
  const fieldButtons = page.locator(':is([data-qt-pkg=filter],[data-qt-pkg=source]) .control-group > button');
  const widths = await fieldButtons.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width));
  assert.equal(widths.length, 2);
  assert(Math.min(...widths) >= 52 && Math.abs(widths[0] - widths[1]) <= tolerance);
  const tabs = page.locator('ul.mode > li > a');
  const sizes = await tabs.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width));
  assert.equal(sizes.length, 3);
  assert(Math.max(...sizes) - Math.min(...sizes) <= tolerance);
  const arrows = await page.locator('.pager button').evaluateAll(nodes =>
    nodes.map(node => [node.getBoundingClientRect().width, node.getBoundingClientRect().height]));
  assert.equal(arrows.length, 4);
  assert(arrows.every(([w, h]) => w >= 30 && w <= 44 && Math.abs(w - h) <= tolerance));
  assert(await page.locator('li.installed.cbi-tab[data-mode=installed]').count());
  await tabs.nth(2).focus();
  await page.keyboard.press('Enter');
  assert(await page.locator('li.cbi-tab[data-mode=updates]').count());
  await tabs.nth(1).click();
  const filter = page.locator('[data-qt-pkg=filter] input');
  await filter.fill('dropbear');
  assert.equal(await page.locator('#packages tr.cbi-section-table-row').count(), 1);
  await fieldButtons.first().click();
  assert.equal(await filter.inputValue(), '');
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.QINGLAN_CHROMIUM });
  try {
    for (const [width, colorScheme] of [[1440, 'light'], [390, 'dark'], [320, 'light']]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme });
      await checkPackages(page);
      const pages = await page.evaluate(() => Object.entries(window.QL_NATIVE.pages).filter(([, entry]) => entry.html).map(([route]) => route));
      const failures = [];
      for (const route of pages) {
        const url = new URL(indexUrl);
        url.searchParams.set('page', route);
        await page.goto(url.href);
        const issues = await page.evaluate(inspectLayout);
        if (issues.length) failures.push({ route, issues });
      }
      assert.deepEqual(failures, [], 'Control group geometry at ' + width + 'px');
      await page.close();
      console.log(width + 'px: package controls and ' + pages.length + ' page snapshots passed');
    }
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
