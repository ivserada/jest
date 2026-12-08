const superagent = require("superagent");
const { request } = require("../src/client");
const { readSseEvents } = require("../src/sse");
const { chatExchange } = require("../src/websocket");
const { expectJson, expectProduct } = require("../src/assertions");
const {
  loginSeed,
  registerUnique,
  unique,
  validProduct,
  orderDetails,
} = require("../src/fixtures");

describe("SSE and WebSocket realtime protocols", () => {
  let admin;
  let product;
  const createdIds = new Set();

  beforeAll(async () => {
    admin = await loginSeed("admin");
    expect(admin.response.status).toBe(200);
    const created = await request("post", "/api/admin/products", {
      token: admin.token,
      body: validProduct({ stock: 4 }),
    });
    expectJson(created, 201);
    product = created.body;
    createdIds.add(product.id);
  });

  afterAll(async () => {
    for (const id of createdIds) {
      const response = await request("delete", `/api/admin/products/${id}`, {
        token: admin.token,
      });
      expect([200, 204, 404]).toContain(response.status);
    }
  });

  test("stock stream emits JSON productId/stock and closes cleanly", async () => {
    const result = await readSseEvents("/api/stocks/stream", {
      query: { productId: product.id },
    });
    expect(result.status).toBe(200);
    expect(result.headers["content-type"]).toMatch(/text\/event-stream/);
    expect(result.events).toHaveLength(1);
    expect(result.events[0].event).toBe("stock");
    expect(result.events[0].data).toMatchObject({
      productId: product.id,
      stock: 4,
    });
    expect(Number.isNaN(Date.parse(result.events[0].data.at))).toBe(false);
  });

  test("stock stream without query defaults to p1", async () => {
    const result = await readSseEvents("/api/stocks/stream");
    expect(result.events[0].data.productId).toBe("p1");
    expect(Number.isInteger(result.events[0].data.stock)).toBe(true);
  });

  test("unknown stock productId currently falls back to p1 instead of an error", async () => {
    const result = await readSseEvents("/api/stocks/stream", {
      query: { productId: "__missing__" },
    });
    expect(result.events[0].data.productId).toBe("p1");
  });

  test("stock stream emits a new event after a temporary admin stock update", async () => {
    const result = await readSseEvents("/api/stocks/stream", {
      query: { productId: product.id },
      predicate: (event) =>
        event.data.productId === product.id && event.data.stock === 7,
      onOpen: async () => {
        const updated = await request(
          "patch",
          `/api/admin/products/${product.id}`,
          {
            token: admin.token,
            body: { stock: 7 },
          },
        );
        expectJson(updated, 200);
      },
    });
    expect(result.events[0].data).toMatchObject({
      productId: product.id,
      stock: 7,
    });
    const publicProduct = await request("get", `/api/products/${product.id}`);
    expect(publicProduct.body.stock).toBe(7);
  });

  test("feed returns an existing JSON message event with a well-formed body", async () => {
    const result = await readSseEvents("/api/feed");
    expect(result.status).toBe(200);
    expect(result.headers["content-type"]).toMatch(/text\/event-stream/);
    expect(result.events[0]).toMatchObject({
      event: "message",
      data: {
        id: expect.any(String),
        kind: expect.stringMatching(/^(order|review)$/),
        text: expect.any(String),
        at: expect.any(String),
      },
    });
  });

  test("feed emits a JSON order event for a newly created isolated order", async () => {
    const customer = await registerUnique();
    expect(customer.response.status).toBe(201);
    const cartAgent = superagent.agent();
    const added = await request("post", "/api/cart", {
      agent: cartAgent,
      body: { productId: product.id, qty: 1 },
    });
    expect(added.status).toBe(200);
    let createdOrder;
    const result = await readSseEvents("/api/feed", {
      predicate: (event) =>
        createdOrder &&
        event.data.kind === "order" &&
        event.data.text.includes(createdOrder.number),
      onOpen: async () => {
        const response = await request("post", "/api/orders", {
          agent: cartAgent,
          token: customer.token,
          body: orderDetails(customer.email),
        });
        expectJson(response, 201);
        createdOrder = response.body;
      },
    });
    expect(createdOrder.number).toEqual(expect.any(String));
    expect(result.events[0].data.text).toContain(createdOrder.number);
    expect(Number.isNaN(Date.parse(result.events[0].data.at))).toBe(false);
  });

  test("WebSocket sends history and returns a unique JSON message echo", async () => {
    const text = unique("websocket-message");
    const result = await chatExchange({ text, author: "Jest Realtime Test" });
    expect(Array.isArray(result.history)).toBe(true);
    expect(result.message).toMatchObject({
      id: expect.any(String),
      author: "Jest Realtime Test",
      text,
    });
    expect(Number.isNaN(Date.parse(result.message.at))).toBe(false);
  });
});
