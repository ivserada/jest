const { request } = require("../src/client");
const { expectedOperations, liveOperations } = require("../src/coverage");
const { expectJson } = require("../src/assertions");

describe("OpenAPI contract and health", () => {
  test("live OpenAPI contains exactly the 41 operations covered by this project", async () => {
    const response = await request("get", "/api/openapi.json");
    expectJson(response, 200);
    expect(response.body.openapi).toBe("3.0.3");
    expect(liveOperations(response.body).sort()).toEqual(
      [...expectedOperations].sort(),
    );
    expect(expectedOperations).toHaveLength(41);
  });

  test("GET /api/health returns current health state", async () => {
    const response = await request("get", "/api/health");
    expectJson(response, 200);
    expect(response.body.ok).toBe(true);
    expect(Number.isNaN(Date.parse(response.body.now))).toBe(false);
  });
});
