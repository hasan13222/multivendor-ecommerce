import { describe, expect, it } from "vitest";
import { categoryValidations } from "../src/app/modules/category/category.validation";

const { createCategoryValidationSchema: create, updateCategoryValidationSchema: update } =
  categoryValidations;

describe("category validation", () => {
  it("create accepts a name with or without an image URL", () => {
    expect(create.safeParse({ body: { name: "Beauty" } }).success).toBe(true);
    expect(
      create.safeParse({ body: { name: "Beauty", image: "https://i.ibb.co/x/beauty.png" } }).success,
    ).toBe(true);
  });

  it("create rejects a missing or blank name", () => {
    expect(create.safeParse({ body: {} }).success).toBe(false);
    expect(create.safeParse({ body: { name: "   " } }).success).toBe(false);
  });

  it("create rejects an image that is not a URL", () => {
    expect(create.safeParse({ body: { name: "Beauty", image: "beauty.png" } }).success).toBe(false);
  });

  it("update allows changing only the image, or clearing it with null", () => {
    expect(update.safeParse({ body: { image: "https://i.ibb.co/x/beauty.png" } }).success).toBe(true);
    expect(update.safeParse({ body: { image: null } }).success).toBe(true);
    expect(update.safeParse({ body: { name: "Beauty" } }).success).toBe(true);
  });

  it("update rejects a blank name or a non-URL image", () => {
    expect(update.safeParse({ body: { name: "" } }).success).toBe(false);
    expect(update.safeParse({ body: { image: "not a url" } }).success).toBe(false);
  });
});
