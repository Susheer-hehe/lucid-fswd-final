const { chromium } = require("playwright-core"),
  { spawn } = require("node:child_process"),
  assert = require("node:assert/strict");
(async () => {
  const server = spawn(process.execPath, ["dist/main.js"], {
    env: {
      ...process.env,
      PORT: "3987",
      DB_FILE: require("node:path").join(
        require("node:os").tmpdir(),
        "theatre-" + process.pid + ".sqlite",
      ),
    },
    windowsHide: true,
    stdio: ["ignore", "ignore", "inherit"],
  });
  let browser;
  try {
    browser = await chromium.launch({ channel: "chrome", headless: true });
    const page = await browser.newPage();
    page.setDefaultTimeout(12000);
    for (let n = 0; n < 80; n++) {
      if (
        await fetch("http://127.0.0.1:3987/health")
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await new Promise((r) => setTimeout(r, 150));
    }
    await page.goto("http://127.0.0.1:3987");
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await page
      .getByLabel("Passphrase")
      .fill(process.env.KEEPER_PASSWORD || "keeper-local");
    await click("Enter theatre");
    await click("Memory Theatre");
    await click("Lantern Canal");
    await page.getByText("Shared guarantee · 15/2").waitFor();
    await click("Rooms Below the Tide");
    await page.getByText("Shared guarantee · 25/3").waitFor();
    await page.locator("input[type=file]").setInputFiles("data/vertex.json");
    await click("Analyse file");
    await page.getByRole("heading", { name: "One shared vertex" }).waitFor();
    const pending = page.waitForEvent("download");
    await click("Export certificate");
    const file = await (await pending).path();
    const fs = require("node:fs");
    require("./checker.cjs").check(
      fs.readFileSync("data/vertex.json"),
      JSON.parse(fs.readFileSync(file)),
    );
    assert.equal(await page.locator('[role="alert"]').innerText(), "");
    console.log(
      "PASS Chrome keeper examples, upload and independent verification of exported certificate",
    );
  } finally {
    await browser?.close();
    server.kill();
  }
})();
