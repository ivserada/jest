const superagent = require("superagent");
const { request } = require("../src/client");
const {
  expectJson,
  expectError,
  expectCart,
  expectOrder,
} = require("../src/assertions");
const {
  loginSeed,
  registerUnique,
  validProduct,
  orderDetails,
} = require("../src/fixtures");

describe("orders, ownership, stock and invoices", () => {
  let admin;
  let manager;
  let owner;
  let other;
  let seedCustomer;
  let seedOrder;
  let product;
  let secondProduct;
  const createdProductIds = new Set();

  beforeAll(async () => {
    admin = await loginSeed("admin");
    manager = await loginSeed("manager");
    seedCustomer = await loginSeed("customer");
    owner = await registerUnique();
    other = await registerUnique();
    expect(admin.response.status).toBe(200);
    expect(manager.response.status).toBe(200);
    expect(seedCustomer.response.status).toBe(200);
    expect(owner.response.status).toBe(201);
    expect(other.response.status).toBe(201);
    const seedOrders = await request("get", "/api/orders", {
      token: seedCustomer.token,
    });
    expectJson(seedOrders, 200);
    expect(seedOrders.body.length).toBeGreaterThan(0);
    seedOrder = seedOrders.body[0];
    for (const overrides of [
      { stock: 30, priceCents: 10001 },
      { stock: 12, priceCents: 20002 },
    ]) {
      const created = await request("post", "/api/admin/products", {
        token: admin.token,
        body: validProduct(overrides),
      });
      if (created.body?.id) createdProductIds.add(created.body.id);
      expectJson(created, 201);
      if (!product) product = created.body;
      else secondProduct = created.body;
    }
  });

  afterAll(async () => {
    for (const id of createdProductIds) {
      const response = await request("delete", `/api/admin/products/${id}`, {
        token: admin.token,
      });
      expect([200, 204, 404]).toContain(response.status);
    }
  });

  async function createOrder(
    customer = owner,
    { payment = "card", qty = 1, withSecond = false } = {},
  ) {
    const agent = superagent.agent();
    const firstBefore = await request("get", `/api/products/${product.id}`);
    const secondBefore = withSecond
      ? await request("get", `/api/products/${secondProduct.id}`)
      : null;
    expect(
      (
        await request("post", "/api/cart", {
          agent,
          body: { productId: product.id, qty },
        })
      ).status,
    ).toBe(200);
    if (withSecond) {
      expect(
        (
          await request("post", "/api/cart", {
            agent,
            body: { productId: secondProduct.id, qty: 1 },
          })
        ).status,
      ).toBe(200);
    }
    const cartBefore = await request("get", "/api/cart", { agent });
    expectCart(cartBefore.body);
    const response = await request("post", "/api/orders", {
      agent,
      token: customer.token,
      body: orderDetails(customer.email, payment),
    });
    expectJson(response, 201);
    expectOrder(response.body);
    expect(response.body.totalCents).toBe(cartBefore.body.totalCents);
    expect(response.body.items).toHaveLength(withSecond ? 2 : 1);
    expect(response.body.items).toContainEqual(
      expect.objectContaining({
        productId: product.id,
        name: product.name,
        priceCents: product.priceCents,
        qty,
      }),
    );
    if (withSecond) {
      expect(response.body.items).toContainEqual(
        expect.objectContaining({
          productId: secondProduct.id,
          priceCents: secondProduct.priceCents,
          qty: 1,
        }),
      );
    }
    const cartAfter = await request("get", "/api/cart", { agent });
    expect(cartAfter.body).toMatchObject({
      items: [],
      promoCode: null,
      subtotalCents: 0,
      discountCents: 0,
      totalCents: 0,
    });
    expect(
      (await request("get", `/api/products/${product.id}`)).body.stock,
    ).toBe(firstBefore.body.stock - qty);
    if (withSecond) {
      expect(
        (await request("get", `/api/products/${secondProduct.id}`)).body.stock,
      ).toBe(secondBefore.body.stock - 1);
    }
    return { order: response.body, agent };
  }

  test("GET /api/orders requires Bearer", async () => {
    expectError(await request("get", "/api/orders"), 401);
  });

  test.each(["card", "cash"])(
    "POST %s order preserves cart sums/items, clears cart and decrements stock",
    async (payment) => {
      const { order } = await createOrder(owner, {
        payment,
        qty: 2,
        withSecond: true,
      });
      expect(order.totalCents).toBe(
        product.priceCents * 2 + secondProduct.priceCents,
      );
    },
  );

  test("customer order list contains only that customer orders", async () => {
    const isolated = await registerUnique();
    const { order } = await createOrder(isolated);
    const own = await request("get", "/api/orders", { token: isolated.token });
    expectJson(own, 200);
    expect(own.body).toHaveLength(1);
    expect(own.body[0].id).toBe(order.id);
    own.body.forEach(expectOrder);
    const stranger = await request("get", "/api/orders", {
      token: other.token,
    });
    expect(stranger.body.some((item) => item.id === order.id)).toBe(false);
  });

  test("owner/manager/admin can GET a seed-owned order; other customer gets 403; unknown id gets 404", async () => {
    for (const [label, token] of [
      ["owner", seedCustomer.token],
      ["manager", manager.token],
      ["admin", admin.token],
    ]) {
      const response = await request("get", `/api/orders/${seedOrder.id}`, {
        token,
      });
      expectJson(response, 200);
      expectOrder(response.body);
      expect(response.body.id).toBe(seedOrder.id);
    }
    expectError(
      await request("get", `/api/orders/${seedOrder.id}`, {
        token: other.token,
      }),
      403,
    );
    expectError(await request("get", `/api/orders/${seedOrder.id}`), 401);
    expectError(
      await request("get", "/api/orders/__missing__", { token: admin.token }),
      404,
    );
  });

  test("POST /api/orders binds a new order to the Bearer user (regression)", async () => {
    const { order } = await createOrder(owner);
    expect(order.userId).toBe(owner.response.body.user.id);
  });

  test("invoice is a nonempty PDF for seed owner and enforces stranger/unknown access", async () => {
    const response = await request(
      "get",
      `/api/orders/${seedOrder.id}/invoice`,
      {
        token: seedCustomer.token,
        responseType: "buffer",
      },
    );
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toMatch(/application\/pdf/i);
    expect(response.headers["content-disposition"]).toMatch(/attachment/i);
    expect(response.headers["content-disposition"]).toMatch(/\.pdf/i);
    expect(Buffer.isBuffer(response.body)).toBe(true);
    expect(response.body.length).toBeGreaterThan(100);
    expect(response.body.subarray(0, 4).toString("ascii")).toBe("%PDF");
    expectError(
      await request("get", "/api/orders/__missing__/invoice", {
        token: seedCustomer.token,
      }),
      404,
    );
  });

  test.each([
    ["other customer", () => other.token, 403],
    ["anonymous", () => undefined, 401],
  ])(
    "invoice denies %s access to another customer order",
    async (role, token, status) => {
      expectError(
        await request("get", `/api/orders/${seedOrder.id}/invoice`, {
          token: token(),
        }),
        status,
      );
    },
  );

  test("POST empty cart returns 400 without creating an order", async () => {
    const agent = superagent.agent();
    const empty = await request("post", "/api/orders", {
      agent,
      token: owner.token,
      body: orderDetails(owner.email),
    });
    expectError(empty, 400);
  });

  test.each(["email", "phone", "address", "payment"])(
    "POST without %s returns 400 and keeps cart",
    async (field) => {
      const agent = superagent.agent();
      await request("post", "/api/cart", {
        agent,
        body: { productId: product.id, qty: 1 },
      });
      const details = orderDetails(owner.email);
      delete details[field];
      const response = await request("post", "/api/orders", {
        agent,
        token: owner.token,
        body: details,
      });
      expectError(response, 400);
      expect(
        (await request("get", "/api/cart", { agent })).body.items,
      ).toHaveLength(1);
    },
  );

  test.each([
    [{ email: "not-an-email" }],
    [{ payment: "crypto" }],
    [{ payment: "" }],
  ])("POST rejects invalid contact/payment %p", async (changes) => {
    const agent = superagent.agent();
    await request("post", "/api/cart", {
      agent,
      body: { productId: product.id, qty: 1 },
    });
    const response = await request("post", "/api/orders", {
      agent,
      token: owner.token,
      body: { ...orderDetails(owner.email), ...changes },
    });
    expectError(response, 400);
  });

  test("stock race returns 409 to the second buyer and does not clear their cart", async () => {
    const created = await request("post", "/api/admin/products", {
      token: admin.token,
      body: validProduct({ stock: 1 }),
    });
    createdProductIds.add(created.body.id);
    expect(created.status).toBe(201);
    const first = await registerUnique();
    const second = await registerUnique();
    const firstAgent = superagent.agent();
    const secondAgent = superagent.agent();
    for (const agent of [firstAgent, secondAgent]) {
      const added = await request("post", "/api/cart", {
        agent,
        body: { productId: created.body.id, qty: 1 },
      });
      expect(added.status).toBe(200);
    }
    const successful = await request("post", "/api/orders", {
      agent: firstAgent,
      token: first.token,
      body: orderDetails(first.email),
    });
    expectJson(successful, 201);
    const conflict = await request("post", "/api/orders", {
      agent: secondAgent,
      token: second.token,
      body: orderDetails(second.email),
    });
    expectError(conflict, 409);
    expect(
      (await request("get", "/api/cart", { agent: secondAgent })).body.items,
    ).toHaveLength(1);
    expect(
      (await request("get", `/api/products/${created.body.id}`)).body.stock,
    ).toBe(0);
  });
});
