import { calls, expect, test, type Page } from "./helpers";

const section = (page: Page) => page.locator(".pd-section", { hasText: "More email accounts" });

test.describe("More email accounts (Settings)", () => {
  test("adds a Microsoft account, opens its sign-in, and removes it", async ({ page, context }) => {
    await page.goto("/settings");
    const box = section(page);
    await expect(box.getByText("Only your main accounts")).toBeVisible();

    await box.getByRole("radio", { name: "Microsoft" }).click();
    await box
      .getByRole("textbox", { name: "Email address of the account to add" })
      .fill("Ops@Contoso.com");
    // the sign-in page is n8n's; here it only has to open
    await context.route("http://localhost/n8n/**", (r) => r.fulfill({ body: "n8n sign-in" }));
    const signIn = context.waitForEvent("page");
    await box.getByRole("button", { name: "Add account" }).click();
    expect((await signIn).url()).toContain("/home/credentials/");
    const add = (await calls("mailboxes/add"))[0];
    expect(add?.body).toMatchObject({ provider: "microsoft", email: "Ops@Contoso.com" });

    await expect(box.getByText("ops@contoso.com")).toBeVisible();
    await expect(box.getByText("Sign in needed")).toBeVisible();
    await expect(box.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", /credentials/);

    page.once("dialog", (d) => d.accept());
    await box.getByRole("button", { name: "Remove ops@contoso.com" }).click();
    await expect(box.getByText("Only your main accounts")).toBeVisible();
    expect((await calls("mailboxes/remove"))[0]?.body).toMatchObject({
      key: expect.stringMatching(/^mbx/),
    });
  });
});
