import { test, expect } from "@playwright/test";
import { playing } from "./helpers.js";

async function game(page, fn) {
  return page.evaluate(async (body) => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    return new Function("game", body)(game);
  }, fn);
}

test("effects fire dash and hit sounds, and sound can be toggled and persists", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/game/?local");
  await playing({ page });
  await game(page, `game.played = []; const play = game.sound.play.bind(game.sound);
    game.sound.play = (event, detail) => { game.played.push(event); play(event, detail); };`);

  const box = await page.locator("#gameCanvas").boundingBox();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.mouse.up();
  await expect.poll(() => game(page, "return game.played")).toEqual(expect.arrayContaining(["dash", "hit"]));
  expect(await game(page, "return game.sound.ctx.state")).toBe("running");

  const sound = page.getByRole("button", { name: /Sound/ });
  await expect(sound).toHaveText("Sound: on (M)");
  await sound.click();
  await expect(sound).toHaveText("Sound: off (M)");
  await page.reload();
  await expect(sound).toHaveText("Sound: off (M)");
  await page.locator("#gameCanvas").click();
  await page.keyboard.press("m");
  await expect(sound).toHaveText("Sound: on (M)");
  expect(errors).toEqual([]);
});
