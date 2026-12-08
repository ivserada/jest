const { request } = require("../src/client");
const { expectJson, expectError, expectProduct } = require("../src/assertions");
const { loginSeed, validProduct } = require("../src/fixtures");

describe("temporary admin products and roles", () => {
  let admin;
  let manager;
  let customer;
  const createdIds = new Set();

  beforeAll(async () => {
    admin = await loginSeed("admin");
    manager = await loginSeed("manager");
    customer = await loginSeed("customer");
    for (const session of [admin, manager, customer])
      expect(session.response.status).toBe(200);
  });

  afterEach(async () => {
    for (const id of [...createdIds]) {
      const response = await request("delete", `/api/admin/products/${id}`, {
        token: admin.token,
      });
      expect([200, 204, 404]).toContain(response.status);
      if (response.status !== 404) {
        const missing = await request("get", `/api/products/${id}`);
        expect(missing.status).toBe(404);
      }
      createdIds.delete(id);
    }
  });

  async function createTemp(token = admin.token, overrides = {}) {
    const response = await request("post", "/api/admin/products", {
      token,
      body: validProduct(overrides),
    });
    if (response.body?.id) createdIds.add(response.body.id);
    expectJson(response, 201);
    expectProduct(response.body);
    return response.body;
  }

  test.each([
    ["manager", () => manager.token],
    ["admin", () => admin.token],
  ])(
    "POST allows %s and public GET returns the same Product",
    async (role, token) => {
      const created = await createTemp(token());
      const publicProduct = await request("get", `/api/products/${created.id}`);
      expectJson(publicProduct, 200);
      expect(publicProduct.body).toMatchObject({
        id: created.id,
        name: created.name,
        categoryId: created.categoryId,
        priceCents: created.priceCents,
        stock: created.stock,
      });
    },
  );

  test.each([
    ["customer", () => customer.token, 403],
    ["anonymous", () => undefined, 401],
  ])(
    "POST denies %s without leaving a product",
    async (role, token, status) => {
      const response = await request("post", "/api/admin/products", {
        token: token(),
        body: validProduct(),
      });
      if (response.body?.id) createdIds.add(response.body.id);
      expectError(response, status);
    },
  );

  test.each([
    [{}],
    [{ name: "Incomplete" }],
    [validProduct({ priceCents: -1 })],
    [validProduct({ priceCents: 1.5 })],
    [validProduct({ stock: -1 })],
    [validProduct({ stock: 1.5 })],
  ])("POST validates required and numeric fields %p", async (body) => {
    const response = await request("post", "/api/admin/products", {
      token: manager.token,
      body,
    });
    if (response.body?.id) createdIds.add(response.body.id);
    expectError(response, 400);
  });

  test.each([
    ["manager", () => manager.token],
    ["admin", () => admin.token],
  ])(
    "PATCH allows %s only on a temporary product and public GET confirms changes",
    async (role, token) => {
      const product = await createTemp();
      const changes = {
        name: `${product.name}-patched`,
        priceCents: 23456,
        stock: 5,
        featured: true,
      };
      const response = await request(
        "patch",
        `/api/admin/products/${product.id}`,
        {
          token: token(),
          body: changes,
        },
      );
      expectJson(response, 200);
      expect(response.body).toMatchObject({ id: product.id, ...changes });
      const publicProduct = await request("get", `/api/products/${product.id}`);
      expect(publicProduct.body).toMatchObject({ id: product.id, ...changes });
    },
  );

  test("PATCH unknown id returns 404 and customer PATCH cannot alter a product", async () => {
    expectError(
      await request("patch", "/api/admin/products/__missing__", {
        token: manager.token,
        body: { name: "Missing" },
      }),
      404,
    );
    const product = await createTemp();
    const denied = await request("patch", `/api/admin/products/${product.id}`, {
      token: customer.token,
      body: { name: "Unauthorized change", stock: 0 },
    });
    expectError(denied, 403);
    const publicProduct = await request("get", `/api/products/${product.id}`);
    expect(publicProduct.body.name).toBe(product.name);
    expect(publicProduct.body.stock).toBe(product.stock);
  });

  test("DELETE returns 204, public GET becomes 404 and repeated/unknown DELETE returns 404", async () => {
    const product = await createTemp();
    const response = await request(
      "delete",
      `/api/admin/products/${product.id}`,
      { token: admin.token },
    );
    expectError(await request("get", `/api/products/${product.id}`), 404);
    expectError(
      await request("delete", `/api/admin/products/${product.id}`, {
        token: admin.token,
      }),
      404,
    );
    expectError(
      await request("delete", "/api/admin/products/__missing__", {
        token: admin.token,
      }),
      404,
    );
    createdIds.delete(product.id);
    expect(response.status).toBe(204);
  });

  test("customer cannot DELETE; admin cleans up the unchanged temporary product", async () => {
    const product = await createTemp();
    expectError(
      await request("delete", `/api/admin/products/${product.id}`, {
        token: customer.token,
      }),
      403,
    );
    const stillThere = await request("get", `/api/products/${product.id}`);
    expectJson(stillThere, 200);
    expect(stillThere.body.id).toBe(product.id);
  });

  test("anonymous PATCH/DELETE are rejected", async () => {
    const product = await createTemp();
    expectError(
      await request("patch", `/api/admin/products/${product.id}`, {
        body: { name: "Anonymous" },
      }),
      401,
    );
    expectError(
      await request("delete", `/api/admin/products/${product.id}`),
      401,
    );
  });
});
