const { request } = require("../src/client");
const { expectJson, expectError } = require("../src/assertions");

describe("deterministic demo endpoints", () => {
  test.each([401, 403, 404, 500])(
    "GET /api/demo/errors/%i returns the requested Error",
    async (code) => {
      const response = await request("get", `/api/demo/errors/${code}`);
      expectError(response, code);
    },
  );

  test.each([400, "abc", 302])(
    "unsupported demo error code %p returns 400",
    async (code) => {
      expectError(await request("get", `/api/demo/errors/${code}`), 400);
    },
  );

  test("slow honors a small ms value and returns its timing body", async () => {
    const started = Date.now();
    const response = await request("get", "/api/demo/slow", {
      query: { ms: 75 },
    });
    expectJson(response, 200);
    expect(response.body).toEqual({ ok: true, ms: 75 });
    expect(Date.now() - started).toBeGreaterThanOrEqual(50);
  });

  test("slow default is documented 2000 ms", async () => {
    const response = await request("get", "/api/demo/slow");
    expectJson(response, 200);
    expect(response.body).toEqual({ ok: true, ms: 2000 });
  });

  test("client timeout remains a visible network error for a delayed endpoint", async () => {
    await expect(
      request("get", "/api/demo/slow", {
        query: { ms: 250 },
        timeout: 20,
      }),
    ).rejects.toThrow(/timeout/i);
  });

  test("empty returns an empty items collection", async () => {
    const response = await request("get", "/api/demo/empty");
    expectJson(response, 200);
    expect(response.body).toEqual({ items: [] });
  });
});
