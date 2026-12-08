const { request } = require("../src/client");
const { expectJson, expectError, expectProduct } = require("../src/assertions");
const { unique } = require("../src/fixtures");

async function getProducts(query = {}) {
  const response = await request("get", "/api/products", { query });
  expectJson(response, 200);
  expect(response.body).toMatchObject({
    items: expect.any(Array),
    total: expect.any(Number),
    page: expect.any(Number),
    pages: expect.any(Number),
    pageSize: expect.any(Number),
  });
  expect(response.body.pageSize).toBeGreaterThan(0);
  expect(response.body.pages).toBe(
    Math.max(1, Math.ceil(response.body.total / response.body.pageSize)),
  );
  response.body.items.forEach(expectProduct);
  return response.body;
}

describe("catalog", () => {
  let all;
  let categories;
  let sample;

  beforeAll(async () => {
    all = await getProducts({ pageSize: 100 });
    const categoryResponse = await request("get", "/api/categories");
    expectJson(categoryResponse, 200);
    categories = categoryResponse.body;
    expect(Array.isArray(categories)).toBe(true);
    expect(categories.length).toBeGreaterThan(0);
    for (const category of categories) {
      expect(category).toMatchObject({
        id: expect.any(String),
        slug: expect.any(String),
        name: expect.any(String),
      });
    }
    expect(new Set(categories.map((category) => category.id)).size).toBe(
      categories.length,
    );
    sample = all.items.find((product) => product.stock >= 2) || all.items[0];
    expect(sample).toBeDefined();
  });

  test("GET /api/products returns a complete page and product schema", () => {
    expect(all.total).toBeGreaterThan(0);
    expect(all.items.length).toBe(all.total);
    for (const product of all.items) {
      expect(
        categories.some((category) => category.id === product.categoryId),
      ).toBe(true);
    }
  });

  test("q filters every returned item by name", async () => {
    const query = sample.name.split(" ")[0];
    const result = await getProducts({ q: query, pageSize: 100 });
    expect(result.items.length).toBeGreaterThan(0);
    expect(
      result.items.every((item) =>
        item.name.toLowerCase().includes(query.toLowerCase()),
      ),
    ).toBe(true);
  });

  test("category filters every returned item", async () => {
    const result = await getProducts({
      category: sample.categoryId,
      pageSize: 100,
    });
    expect(result.items.length).toBeGreaterThan(0);
    expect(
      result.items.every((item) => item.categoryId === sample.categoryId),
    ).toBe(true);
  });

  test("minPrice and maxPrice use major currency units and constrain all priceCents", async () => {
    const minPrice = Math.floor(sample.priceCents / 100);
    const maxPrice = Math.ceil(sample.priceCents / 100);
    const result = await getProducts({ minPrice, maxPrice, pageSize: 100 });
    expect(result.items.some((item) => item.id === sample.id)).toBe(true);
    expect(
      result.items.every(
        (item) =>
          item.priceCents >= minPrice * 100 &&
          item.priceCents <= maxPrice * 100,
      ),
    ).toBe(true);
  });

  test.each([
    [true, (stock) => stock > 0],
    [false, (stock) => stock === 0],
  ])("inStock=%s filters by actual stock", async (inStock, predicate) => {
    const result = await getProducts({ inStock, pageSize: 100 });
    expect(result.items.every((item) => predicate(item.stock))).toBe(true);
  });

  test.each([
    ["price_asc", (a, b) => a.priceCents - b.priceCents],
    ["price_desc", (a, b) => b.priceCents - a.priceCents],
    ["rating", (a, b) => b.rating - a.rating],
    ["name", (a, b) => a.name.localeCompare(b.name)],
  ])(
    "sort=%s sorts the complete numeric/text result",
    async (sort, compare) => {
      const result = await getProducts({ sort, pageSize: 100 });
      const expected = [...result.items].sort(compare);
      expect(result.items.map((item) => item.id)).toEqual(
        expected.map((item) => item.id),
      );
    },
  );

  test("page/pageSize return disjoint adjacent pages and consistent totals", async () => {
    const first = await getProducts({ page: 1, pageSize: 2 });
    const second = await getProducts({ page: 2, pageSize: 2 });
    expect(first.items).toHaveLength(2);
    expect(second.items).toHaveLength(2);
    expect(first.total).toBe(second.total);
    expect(
      first.items.some((item) =>
        second.items.some((other) => other.id === item.id),
      ),
    ).toBe(false);
  });

  test("page beyond the last page is clamped to the last page", async () => {
    const result = await getProducts({ page: 99999, pageSize: 12 });
    expect(result.page).toBe(result.pages);
    expect(result.items.length).toBeGreaterThan(0);
  });

  test.each([
    { page: 0 },
    { page: -1 },
    { page: "abc" },
    { pageSize: 0 },
    { pageSize: -1 },
    { pageSize: "abc" },
    { minPrice: "abc" },
    { maxPrice: "abc" },
    { inStock: "maybe" },
  ])("invalid query %p returns 400 Error", async (query) => {
    const response = await request("get", "/api/products", { query });
    expectError(response, 400);
  });

  test("combined filters and an empty result stay internally consistent", async () => {
    const combined = await getProducts({
      q: sample.name,
      category: sample.categoryId,
      minPrice: Math.floor(sample.priceCents / 100),
      maxPrice: Math.ceil(sample.priceCents / 100),
      inStock: sample.stock > 0,
      pageSize: 100,
    });
    expect(combined.items.some((item) => item.id === sample.id)).toBe(true);
    const empty = await getProducts({ q: unique("no-such-product") });
    expect(empty).toMatchObject({ items: [], total: 0, page: 1, pages: 1 });
  });

  test("GET /api/products/:id returns Product with category and reviewCount", async () => {
    const response = await request("get", `/api/products/${sample.id}`);
    expectJson(response, 200);
    expectProduct(response.body);
    expect(response.body.id).toBe(sample.id);
    expect(response.body.category.id).toBe(sample.categoryId);
    expect(Number.isInteger(response.body.reviewCount)).toBe(true);
  });

  test("GET /api/products/:id returns 404 Error for an unknown id", async () => {
    const response = await request(
      "get",
      "/api/products/__definitely_missing__",
    );
    expectError(response, 404);
  });
});
