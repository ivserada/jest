const { request } = require("../src/client");
const {
  expectJson,
  expectError,
  expectUser,
  expectOrder,
} = require("../src/assertions");
const { loginSeed } = require("../src/fixtures");

describe("admin users and statistics access control", () => {
  let admin;
  let manager;
  let customer;

  beforeAll(async () => {
    admin = await loginSeed("admin");
    manager = await loginSeed("manager");
    customer = await loginSeed("customer");
    for (const session of [admin, manager, customer])
      expect(session.response.status).toBe(200);
  });

  test("GET /api/admin/users allows only admin and returns safe User[]", async () => {
    const response = await request("get", "/api/admin/users", {
      token: admin.token,
    });
    expectJson(response, 200);
    expect(Array.isArray(response.body)).toBe(true);
    expect(response.body.length).toBeGreaterThanOrEqual(3);
    response.body.forEach(expectUser);
    expect(response.body.some((user) => user.id === admin.user.id)).toBe(true);
  });

  test.each([
    ["customer", () => customer.token, 403],
    ["manager", () => manager.token, 403],
    ["anonymous", () => undefined, 401],
  ])("GET /api/admin/users denies %s", async (role, token, status) => {
    expectError(
      await request("get", "/api/admin/users", { token: token() }),
      status,
    );
  });

  test.each([
    ["admin", () => admin.token],
    ["manager", () => manager.token],
  ])(
    "GET /api/admin/stats returns consistent counters for %s",
    async (role, token) => {
      const response = await request("get", "/api/admin/stats", {
        token: token(),
      });
      expectJson(response, 200);
      for (const key of [
        "products",
        "users",
        "orders",
        "reviews",
        "revenueCents",
        "lowStock",
        "outOfStock",
      ]) {
        expect(Number.isInteger(response.body[key])).toBe(true);
        expect(response.body[key]).toBeGreaterThanOrEqual(0);
      }
      const catalog = await request("get", "/api/products", {
        query: { pageSize: 1 },
      });
      expect(response.body.products).toBe(catalog.body.total);
      const users = await request("get", "/api/admin/users", {
        token: admin.token,
      });
      expect(response.body.users).toBe(users.body.length);
      const orders = await request("get", "/api/orders", {
        token: admin.token,
      });
      expectJson(orders, 200);
      orders.body.forEach(expectOrder);
      expect(response.body.orders).toBe(orders.body.length);
    },
  );

  test.each([
    ["customer", () => customer.token, 403],
    ["anonymous", () => undefined, 401],
  ])("GET /api/admin/stats denies %s", async (role, token, status) => {
    expectError(
      await request("get", "/api/admin/stats", { token: token() }),
      status,
    );
  });
});
