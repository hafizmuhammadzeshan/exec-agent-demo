import { describe, expect, it } from "vitest";
import { deriveBrand } from "./brand";

describe("deriveBrand", () => {
  it("derives name, initials and first name from the owner", () => {
    expect(deriveBrand("Alex Morgan")).toEqual({
      ownerName: "Alex Morgan",
      productName: "Alex Morgan",
      initials: "AM",
      firstName: "Alex",
      hasOwner: true,
    });
  });

  it("uses the first two initials of a long name and uppercases them", () => {
    expect(deriveBrand("mary jane watson").initials).toBe("MJ");
  });

  it("handles a single name and extra whitespace", () => {
    const brand = deriveBrand("   Priya   ");
    expect(brand.ownerName).toBe("Priya");
    expect(brand.initials).toBe("P");
    expect(brand.firstName).toBe("Priya");
  });

  it("lets PRODUCT_NAME override the name used in sentences", () => {
    const brand = deriveBrand("Alex Morgan", "Atlas");
    expect(brand.productName).toBe("Atlas");
    expect(brand.ownerName).toBe("Alex Morgan");
  });

  it.each([undefined, null, "", "   "])("never crashes on an empty owner (%j)", (value) => {
    expect(deriveBrand(value)).toEqual({
      ownerName: "Your dashboard",
      productName: "Dashboard",
      initials: "·",
      firstName: "",
      hasOwner: false,
    });
  });

  it("does not split surrogate pairs in initials", () => {
    expect(deriveBrand("😀 Smith").initials).toBe("😀S");
  });
});
