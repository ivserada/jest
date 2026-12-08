const { request } = require("../src/client");
const { expectJson, expectError } = require("../src/assertions");
const { loginSeed, unique, validProduct } = require("../src/fixtures");

describe("product reviews", () => {
  let admin;
  let product;

  beforeAll(async () => {
    admin = await loginSeed("admin");
    expect(admin.response.status).toBe(200);
    const created = await request("post", "/api/admin/products", {
      token: admin.token,
      body: validProduct({ stock: 1 }),
    });
    expectJson(created, 201);
    product = created.body;
  });

  afterAll(async () => {
    if (admin?.token && product?.id) {
      const response = await request(
        "delete",
        `/api/admin/products/${product.id}`,
        { token: admin.token },
      );
      expect([200, 204]).toContain(response.status);
    }
  });

  test("GET reviews returns Review[] scoped to the temporary product id", async () => {
    const response = await request(
      "get",
      `/api/products/${product.id}/reviews`,
    );
    expectJson(response, 200);
    expect(Array.isArray(response.body)).toBe(true);
    for (const review of response.body) {
      expect(review).toMatchObject({
        id: expect.any(String),
        productId: product.id,
        author: expect.any(String),
        rating: expect.any(Number),
        text: expect.any(String),
        createdAt: expect.any(String),
      });
    }
  });

  test.each([1, 5])(
    "POST creates a boundary rating %i review and GET confirms it",
    async (rating) => {
      const review = {
        author: unique("Reviewer"),
        rating,
        text: `Unique review ${unique("text")}`,
      };
      const response = await request(
        "post",
        `/api/products/${product.id}/reviews`,
        { body: review },
      );
      expectJson(response, 201);
      expect(response.body).toMatchObject({
        id: expect.any(String),
        productId: product.id,
        ...review,
        createdAt: expect.any(String),
      });
      expect(Number.isNaN(Date.parse(response.body.createdAt))).toBe(false);

      const list = await request("get", `/api/products/${product.id}/reviews`);
      expectJson(list, 200);
      expect(list.body).toContainEqual(
        expect.objectContaining({ id: response.body.id, ...review }),
      );
    },
  );

  test.each([
    ["author", { rating: 4, text: "Missing author" }],
    ["rating", { author: "Missing rating", text: "Text" }],
    ["text", { author: "Missing text", rating: 4 }],
  ])(
    "POST without %s returns 400 and creates no review",
    async (field, body) => {
      const before = await request(
        "get",
        `/api/products/${product.id}/reviews`,
      );
      const response = await request(
        "post",
        `/api/products/${product.id}/reviews`,
        { body },
      );
      expectError(response, 400);
      const after = await request("get", `/api/products/${product.id}/reviews`);
      expect(after.body).toHaveLength(before.body.length);
    },
  );

  test.each([0, 6, -1, 1.5, "5"])(
    "POST rejects invalid rating %p",
    async (rating) => {
      const response = await request(
        "post",
        `/api/products/${product.id}/reviews`,
        {
          body: { author: unique("Reviewer"), rating, text: "Invalid rating" },
        },
      );
      expectError(response, 400);
    },
  );

  test.each([
    [{ author: "", rating: 4, text: "Valid text" }],
    [{ author: "Valid author", rating: 4, text: "" }],
    [{ author: "   ", rating: 4, text: "Valid text" }],
    [{ author: "Valid author", rating: 4, text: "   " }],
  ])("POST rejects blank required strings %p", async (body) => {
    const response = await request(
      "post",
      `/api/products/${product.id}/reviews`,
      { body },
    );
    expectError(response, 400);
  });

  test.each([
    ["GET", () => request("get", "/api/products/__missing__/reviews")],
    [
      "POST",
      () =>
        request("post", "/api/products/__missing__/reviews", {
          body: { author: "Nobody", rating: 5, text: "No product" },
        }),
    ],
  ])("%s reviews for an unknown product returns 404", async (method, call) => {
    expectError(await call(), 404);
  });
});
