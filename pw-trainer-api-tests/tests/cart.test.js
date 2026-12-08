const superagent = require("superagent");
const { request } = require("../src/client");
const { expectJson, expectError, expectCart } = require("../src/assertions");

async function cart(agent) {
  const response = await request("get", "/api/cart", { agent });
  expectJson(response, 200);
  expectCart(response.body);
  return response.body;
}

async function add(agent, productId, qty) {
  const body = { productId };
  if (qty !== undefined) body.qty = qty;
  const response = await request("post", "/api/cart", { agent, body });
  expectJson(response, 200);
  expectCart(response.body);
  return response.body;
}

describe("cart and calculations", () => {
  let product;
  let limitedStockProduct;

  beforeAll(async () => {
    const response = await request("get", "/api/products", {
      query: { pageSize: 100 },
    });
    expectJson(response, 200);
    product = response.body.items.find((item) => item.stock >= 3);
    limitedStockProduct = response.body.items.find(
      (item) => item.stock > 0 && item.stock < 99,
    );
    expect(product).toBeDefined();
  });

  test("a new isolated sid has an empty zero cart and a session cookie", async () => {
    const agent = superagent.agent();
    const response = await request("get", "/api/cart", { agent });
    expectJson(response, 200);
    expect(response.body).toMatchObject({
      items: [],
      promoCode: null,
      subtotalCents: 0,
      discountCents: 0,
      totalCents: 0,
    });
    expect(
      response.headers["set-cookie"]?.some((cookie) =>
        cookie.startsWith("sid="),
      ),
    ).toBe(true);
    expect(
      response.headers["set-cookie"]?.some((cookie) =>
        /HttpOnly/i.test(cookie),
      ),
    ).toBe(true);
  });

  test("POST adds an item, repeated POST sums qty and subtotal uses priceCents", async () => {
    const agent = superagent.agent();
    const first = await add(agent, product.id, 1);
    const second = await add(agent, product.id, 2);
    expect(first.items[0].qty).toBe(1);
    expect(second.items).toHaveLength(1);
    expect(second.items[0]).toMatchObject({ productId: product.id, qty: 3 });
    expect(second.subtotalCents).toBe(product.priceCents * 3);
    expect((await cart(agent)).items[0].qty).toBe(3);
  });

  test("two sid agents are isolated even for the same product", async () => {
    const first = superagent.agent();
    const second = superagent.agent();
    await add(first, product.id, 2);
    await add(second, product.id, 1);
    expect((await cart(first)).items[0].qty).toBe(2);
    expect((await cart(second)).items[0].qty).toBe(1);
  });

  test("POST without qty defaults to one", async () => {
    const agent = superagent.agent();
    expect((await add(agent, product.id)).items[0].qty).toBe(1);
  });

  test.each([
    ["zero", 0, 400],
    ["negative", -1, 400],
    ["fraction", 1.5, 400],
  ])("POST rejects %s qty", async (name, qty, status) => {
    const response = await request("post", "/api/cart", {
      agent: superagent.agent(),
      body: { productId: product.id, qty },
    });
    expectError(response, status);
  });

  test("POST validates required productId and unknown productId", async () => {
    expectError(
      await request("post", "/api/cart", {
        agent: superagent.agent(),
        body: {},
      }),
      400,
    );
    expectError(
      await request("post", "/api/cart", {
        agent: superagent.agent(),
        body: { productId: "__missing__", qty: 1 },
      }),
      404,
    );
  });

  test("POST permits a cart qty above current stock; order checkout must enforce stock", async () => {
    expect(limitedStockProduct).toBeDefined();
    const agent = superagent.agent();
    const response = await request("post", "/api/cart", {
      agent,
      body: {
        productId: limitedStockProduct.id,
        qty: limitedStockProduct.stock + 1,
      },
    });
    expectJson(response, 200);
    expectCart(response.body);
    expect(response.body.items[0].qty).toBe(limitedStockProduct.stock + 1);
  });

  test("PATCH changes qty and recalculates totals", async () => {
    const agent = superagent.agent();
    await add(agent, product.id, 1);
    const response = await request("patch", `/api/cart/${product.id}`, {
      agent,
      body: { qty: 3 },
    });
    expectJson(response, 200);
    expectCart(response.body);
    expect(response.body.items[0].qty).toBe(3);
    expect(response.body.subtotalCents).toBe(product.priceCents * 3);
    expect((await cart(agent)).items[0].qty).toBe(3);
  });

  test("PATCH qty=0 removes the line and recalculates the cart", async () => {
    const agent = superagent.agent();
    await add(agent, product.id, 2);
    const response = await request("patch", `/api/cart/${product.id}`, {
      agent,
      body: { qty: 0 },
    });
    expectJson(response, 200);
    expect(response.body).toMatchObject({
      items: [],
      subtotalCents: 0,
      totalCents: 0,
    });
  });

  test.each([-2, 2.5])(
    "PATCH rejects invalid qty %p without changing the line",
    async (qty) => {
      const agent = superagent.agent();
      await add(agent, product.id, 2);
      const response = await request("patch", `/api/cart/${product.id}`, {
        agent,
        body: { qty },
      });
      expectError(response, 400);
      expect((await cart(agent)).items[0].qty).toBe(2);
    },
  );

  test("PATCH unknown position returns 404", async () => {
    const response = await request("patch", "/api/cart/__missing__", {
      agent: superagent.agent(),
      body: { qty: 1 },
    });
    expectError(response, 404);
  });

  test("DELETE removes a line; repeated and unknown deletes are idempotent", async () => {
    const agent = superagent.agent();
    await add(agent, product.id, 1);
    const response = await request("delete", `/api/cart/${product.id}`, {
      agent,
    });
    expectJson(response, 200);
    expect(response.body.items).toEqual([]);
    expect((await cart(agent)).items).toEqual([]);
    const repeated = await request("delete", `/api/cart/${product.id}`, {
      agent,
    });
    expectJson(repeated, 200);
    expect(repeated.body.items).toEqual([]);
    const unknown = await request("delete", "/api/cart/__missing__", { agent });
    expectJson(unknown, 200);
    expect(unknown.body.items).toEqual([]);
  });

  test("SALE10/PW20 discounts, repeated application and code switching are deterministic", async () => {
    const agent = superagent.agent();
    await add(agent, product.id, 2);
    const sale = await request("post", "/api/cart/promo", {
      agent,
      body: { code: "SALE10" },
    });
    expectJson(sale, 200);
    expectCart(sale.body);
    expect(sale.body).toMatchObject({
      promoCode: "SALE10",
      discountPercent: 10,
    });
    expect(sale.body.discountCents).toBe(
      Math.round(sale.body.subtotalCents * 0.1),
    );

    const repeated = await request("post", "/api/cart/promo", {
      agent,
      body: { code: "SALE10" },
    });
    expect(repeated.body.totalCents).toBe(sale.body.totalCents);
    const pw = await request("post", "/api/cart/promo", {
      agent,
      body: { code: "PW20" },
    });
    expectCart(pw.body);
    expect(pw.body).toMatchObject({ promoCode: "PW20", discountPercent: 20 });
    expect(pw.body.discountCents).toBe(Math.round(pw.body.subtotalCents * 0.2));
    expect((await cart(agent)).promoCode).toBe("PW20");
  });

  test.each([{}, { code: "" }, { code: "NOT_A_CODE" }])(
    "invalid promo %p returns 400 and is not treated as productId",
    async (body) => {
      const response = await request("post", "/api/cart/promo", {
        agent: superagent.agent(),
        body,
      });
      expectError(response, 400);
    },
  );
});
