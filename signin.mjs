import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
let url = process.env.LIVE,
  server = url
    ? null
    : await preview({ preview: { port: 4194, strictPort: true } });
url ||= "http://localhost:4194/";
let b = await chromium.launch({ channel: "chrome" }),
  p = await b.newPage({ viewport: { width: 390, height: 844 } }),
  errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.setDefaultTimeout(11000);
const click = (s) => p.getByText(s, { exact: true }).first().click(),
  nav = (s) => p.locator('nav button[aria-label="' + s + '"]').click(),
  signin = () => p.locator(".signin").click(),
  pass = randomUUID();
async function fill(password) {
  await p.locator("[name=username]").fill("MoonUser");
  await p.locator("[name=password]").fill(password);
  await p.locator(".login .primary").click();
}
try {
  await p.goto(url);
  await signin();
  await click("Create account");
  await fill(pass);
  await p.getByText("MoonUser").waitFor();
  await nav("Apps");
  await click("Notes");
  await p.locator("textarea").fill("Private draft");
  await signin();
  await click("Sign out");
  await p.locator(".signin").getByText("Sign in").waitFor();
  assert(
    !JSON.stringify(
      await p.evaluate(() => Object.entries(localStorage)),
    ).includes("Private draft"),
  );
  await p.reload();
  await signin();
  await fill("IncorrectPassword");
  await p
    .getByRole("alert")
    .getByText(/Incorrect/)
    .waitFor();
  await fill(pass);
  await p.getByText("MoonUser").waitFor();
  await nav("Apps");
  await click("Notes");
  assert.equal(await p.locator("textarea").inputValue(), "Private draft");
  await signin();
  p.once("dialog", (d) => d.accept());
  await click("Delete profile");
  await p.getByText("Sign in", { exact: true }).first().waitFor();
  assert(!(await p.evaluate(() => localStorage["lunar.user.moonuser"])));
  console.log(
    "Local sign in, isolation, failed password, restore and delete passed",
  );
  await nav("Games");
  await p.getByText("Popular picks").waitFor();
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  let data = await p.evaluate(
    async () => await (await fetch("./directory.json")).json(),
  );
  assert(data.length >= 1000);
  for (let game of data.slice(0, 2)) {
    await p.getByLabel("Find game").fill(game.name);
    await click(game.name);
    let [popup] = await Promise.all([
      p.waitForEvent("popup"),
      p.getByText(/^Play on /).click(),
    ]);
    await popup.waitForLoadState("domcontentloaded", { timeout: 20000 });
    console.log(await popup.title(), popup.url());
    assert(popup.url().startsWith(game.url));
    await popup.close();
    await click("← Library");
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
  server?.httpServer.close();
}
