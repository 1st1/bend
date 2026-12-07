export async function splitRight(page) {
  await page.getByRole("button", { name: "Commands", exact: true }).click();
  await page.getByLabel("Filter commands").fill("Split Right");
  await page.keyboard.press("Enter");
}
