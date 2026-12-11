import { test, expect } from "@playwright/test";
import { playing } from "./helpers.js";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

const game = (page, body) => page.evaluate(async (body) => {
  const { app } = await import("/js/bundle.js");
  const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
  return new Function("game", body)(game);
}, body);

test("touch aims at the finger, holding charges, lifting dashes, and the page does not scroll", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/game/?local");
  await playing({ page });
  // The ?local tuning panel overlaps the arena on a narrow screen; it is a developer tool, not player UI.
  await page.evaluate(() => { document.getElementById("tuning").hidden = true; document.body.append(Object.assign(document.createElement("div"), { style: "height: 2000px" })); });

  const box = await page.locator("#gameCanvas").boundingBox();
  const x = box.x + box.width * 0.8;
  const y = box.y + box.height * 0.5;
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await expect.poll(() => game(page, "return game.match.players[game.me].charge")).toBeGreaterThan(10);
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - 150 }] });
  await expect.poll(() => game(page, "return game.localControl.aim.y")).toBeLessThan(0);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  await expect.poll(() => game(page, "return game.match.players[game.me].cooldown")).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(errors).toEqual([]);
});

test("touch devices show touch instructions and thumb-sized buttons without key hints", async ({ page }) => {
  await page.goto("/game/?local");
  await expect(page.getByText(/^Touch to aim/)).toBeVisible();
  await expect(page.getByText(/^Mouse to aim/)).toBeHidden();
  for (const name of ["Restart", "Sound: on"]) {
    const button = page.getByRole("button", { name, exact: true });
    await expect(button).toBeVisible();
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
});
