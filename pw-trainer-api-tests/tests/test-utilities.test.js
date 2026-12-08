const { request } = require("../src/client");
const { destructiveEnabled, destructiveSkipReason } = require("../src/config");
const { expectJson, expectError } = require("../src/assertions");
const { loginSeed } = require("../src/fixtures");

function guardedTest(name, fn) {
  if (destructiveEnabled) test(name, fn);
  else test.skip(`${name} [SKIPPED: ${destructiveSkipReason}]`, fn);
}

async function getFlags() {
  const response = await request("get", "/api/test/flags");
  expectJson(response, 200);
  return response.body;
}

function expectFlags(flags) {
  expect(flags).toEqual({
    apiDelayMs: expect.any(Number),
    apiErrorRate: expect.any(Number),
    vanishMs: expect.any(Number),
    movingButtons: expect.any(Boolean),
    rerenderMs: expect.any(Number),
    slowImages: expect.any(Boolean),
  });
}

describe("test utilities (safe reads)", () => {
  test("GET /api/test/flags returns the complete ChaosFlags shape", async () => {
    expectFlags(await getFlags());
  });
});

describe("guarded chaos/reset/seed utilities", () => {
  guardedTest(
    "POST flags updates and restores every original flag in finally",
    async () => {
      const original = await getFlags();
      try {
        const changed = { ...original, movingButtons: !original.movingButtons };
        const response = await request("post", "/api/test/flags", {
          body: changed,
        });
        expectJson(response, 200);
        expectFlags(response.body);
        expect(response.body.movingButtons).toBe(changed.movingButtons);
        expectFlags(await getFlags());
        expect((await getFlags()).movingButtons).toBe(changed.movingButtons);
      } finally {
        const restored = await request("post", "/api/test/flags", {
          body: original,
        });
        expect(restored.status).toBe(200);
        expect(await getFlags()).toEqual(original);
      }
    },
  );

  guardedTest(
    "deterministic apiDelayMs and apiErrorRate affect API and are restored",
    async () => {
      const original = await getFlags();
      try {
        await request("post", "/api/test/flags", {
          body: { ...original, apiDelayMs: 100, apiErrorRate: 0 },
        });
        const started = Date.now();
        const health = await request("get", "/api/health");
        expect(health.status).toBe(200);
        expect(Date.now() - started).toBeGreaterThanOrEqual(75);

        await request("post", "/api/test/flags", {
          body: { ...original, apiDelayMs: 0, apiErrorRate: 1 },
        });
        expectError(await request("get", "/api/products"), 500);
      } finally {
        await request("post", "/api/test/flags", { body: original });
        expect(await getFlags()).toEqual(original);
      }
    },
  );

  guardedTest(
    "reset/seed return ok and restore health/catalog/seed login, with reset+seed in finally",
    async () => {
      try {
        const reset = await request("post", "/api/test/reset");
        expectJson(reset, 200);
        expect(reset.body.ok).toBe(true);
        expect((await request("get", "/api/health")).body.ok).toBe(true);

        const seeded = await request("post", "/api/test/seed");
        expectJson(seeded, 200);
        expect(seeded.body.ok).toBe(true);
        const catalog = await request("get", "/api/products");
        expect(catalog.status).toBe(200);
        expect(catalog.body.total).toBeGreaterThan(0);
        const customer = await loginSeed("customer");
        expect(customer.response.status).toBe(200);
        expect(customer.user.role).toBe("customer");
      } finally {
        await request("post", "/api/test/reset");
        const restored = await request("post", "/api/test/seed");
        expect(restored.status).toBe(200);
      }
    },
  );
});
