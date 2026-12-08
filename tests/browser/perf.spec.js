import { test, expect } from "@playwright/test";
import { closeContexts, inspect, pair, group, playing, dash } from "./helpers.js";

// CPU per frame: half of a 60Hz frame, leaving headroom for slower hardware.
const CPU_BUDGET_MS = 8;
const INPUT_BUDGET_MS = 50;
const HEAP_GROWTH_BYTES = 2 * 1024 * 1024;
const PLAY_MS = 60000;

test.setTimeout(PLAY_MS + 90000);
test.afterEach(closeContexts);

async function heap(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("HeapProfiler.collectGarbage");
  const { usedSize } = await cdp.send("Runtime.getHeapUsage");
  await cdp.detach();
  return usedSize;
}

async function check(page, before) {
  const growth = (await heap(page)) - before;
  // The first window includes startup; judge steady state.
  const summaries = (await page.evaluate(() => window.__perf)).slice(1);
  console.log("[perf]", JSON.stringify({ summaries, heapGrowthKB: Math.round(growth / 1024) }));
  expect(summaries.length).toBeGreaterThanOrEqual(4);
  for (const s of summaries) {
    expect(s.fps).toBeGreaterThan(55);
    expect(s.physicsMs + s.renderMs + s.netMs).toBeLessThan(CPU_BUDGET_MS);
    if (s.inputMs !== null) expect(s.inputMs).toBeLessThan(INPUT_BUDGET_MS);
  }
  expect(summaries.some((s) => s.inputMs !== null)).toBe(true);
  expect(growth).toBeLessThan(HEAP_GROWTH_BYTES);
}

async function restartIfOver(page) {
  if ((await inspect(page)).match.phase === "gameOver") await page.keyboard.press("r");
}

test("solo play holds 60 FPS, CPU budget, input latency and heap", async ({ page }) => {
  await page.goto("/game/?local&perf");
  await playing({ page });
  const before = await heap(page);
  const box = await page.locator("#gameCanvas").boundingBox();
  for (const end = Date.now() + PLAY_MS; Date.now() < end;) {
    const { x, y } = (await inspect(page)).match.balls[1];
    await page.mouse.move(box.x + box.width * (0.5 + x / 800), box.y + box.height * (0.5 + y / 600));
    await page.mouse.down();
    await page.waitForTimeout(300);
    await page.mouse.up();
    await page.waitForTimeout(1200);
    await restartIfOver(page);
  }
  await check(page, before);
});

test("two-player WebRTC play holds budgets on host and guest", async ({ browser, baseURL }) => {
  const { host, guest } = await pair(browser, baseURL, 0, "&perf"); // the invite link carries ?perf to the guest
  await playing(host, guest);
  const before = await Promise.all([host, guest].map(({ page }) => heap(page)));
  for (const end = Date.now() + PLAY_MS; Date.now() < end;) {
    for (const [peer, other] of [[host, 1], [guest, 0]]) {
      const target = (await inspect(peer.page)).match.balls[other];
      await dash(peer, target);
    }
    await restartIfOver(host.page);
  }
  await check(host.page, before[0]);
  await check(guest.page, before[1]);
});

test("five-player WebRTC play holds budgets on every peer", async ({ browser, baseURL }) => {
  const { peers } = await group(browser, baseURL, 5, 0, "&perf");
  await playing(...peers);
  const before = await Promise.all(peers.map(({ page }) => heap(page)));
  for (const end = Date.now() + PLAY_MS; Date.now() < end;) {
    for (const [slot, peer] of peers.entries()) {
      const { match } = await inspect(peer.page);
      if (!match.players[slot].out) await dash(peer, match.balls[(slot + 1) % peers.length]);
    }
    await restartIfOver(peers[0].page);
  }
  for (const [slot, { page }] of peers.entries()) await check(page, before[slot]);
});
