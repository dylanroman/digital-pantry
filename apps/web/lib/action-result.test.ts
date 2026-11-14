import { describe, expect, it } from "vitest";

import { failFromError } from "./action-result";
import { ApiError, apiErrorFromBody } from "./api/errors";

describe("failFromError", () => {
  it("maps validation details to per-field messages", () => {
    const error = new ApiError(
      400,
      "VALIDATION_ERROR",
      "Request validation failed",
      [
        {
          field: "foodName",
          messages: ["foodName should not be empty", "second"],
        },
        { field: "nutrients.0.amount", messages: ["amount must be a decimal"] },
      ],
    );
    expect(failFromError(error)).toEqual({
      ok: false,
      error: "Please fix the highlighted fields.",
      code: "VALIDATION_ERROR",
      fieldErrors: {
        foodName: "FoodName should not be empty",
        "nutrients.0.amount": "Amount must be a decimal",
      },
    });
  });

  it("passes API messages through", () => {
    expect(
      failFromError(new ApiError(409, "CONFLICT", "Already in the pantry")),
    ).toEqual({
      ok: false,
      error: "Already in the pantry",
      code: "CONFLICT",
    });
  });

  it("hides unexpected errors", () => {
    expect(failFromError(new Error("secret stack"))).toEqual({
      ok: false,
      error: "Something went wrong. Please try again.",
    });
  });
});

describe("apiErrorFromBody", () => {
  it("parses the API error envelope", () => {
    const error = apiErrorFromBody(422, {
      success: false,
      error: {
        code: "UNSUPPORTED_USDA_FOOD",
        message: "Only branded",
        details: [],
      },
    });
    expect(error).toMatchObject({
      status: 422,
      code: "UNSUPPORTED_USDA_FOOD",
      message: "Only branded",
    });
  });

  it("falls back for unexpected bodies", () => {
    expect(apiErrorFromBody(500, "<html>")).toMatchObject({
      status: 500,
      code: "ERROR",
    });
  });
});
