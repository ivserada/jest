function expectJson(response, status) {
  expect(response.status).toBe(status);
  expect(response.headers["content-type"] || "").toMatch(/application\/json/i);
}

function expectError(response, status) {
  expectJson(response, status);
  expect(response.body).toEqual(expect.any(Object));
  expect(typeof response.body.error).toBe("string");
  expect(
    typeof response.body.message === "string" ||
      Array.isArray(response.body.issues),
  ).toBe(true);
}

function expectUser(user) {
  expect(user).toMatchObject({
    id: expect.any(String),
    email: expect.any(String),
    name: expect.any(String),
    role: expect.stringMatching(/^(customer|manager|admin)$/),
    otpEnabled: expect.any(Boolean),
  });
  for (const key of Object.keys(user)) {
    expect(key.toLowerCase()).not.toMatch(/password|hash|secret|token/);
  }
}

function expectProduct(product) {
  expect(product).toMatchObject({
    id: expect.any(String),
    slug: expect.any(String),
    name: expect.any(String),
    categoryId: expect.any(String),
    priceCents: expect.any(Number),
    rating: expect.any(Number),
    stock: expect.any(Number),
    hue: expect.any(Number),
    description: expect.any(String),
    featured: expect.any(Boolean),
  });
  expect(Number.isInteger(product.priceCents)).toBe(true);
  expect(Number.isInteger(product.stock)).toBe(true);
}

function expectCart(cart) {
  expect(Array.isArray(cart.items)).toBe(true);
  expect(Number.isInteger(cart.subtotalCents)).toBe(true);
  expect(Number.isInteger(cart.discountCents)).toBe(true);
  expect(Number.isInteger(cart.totalCents)).toBe(true);
  const subtotal = cart.items.reduce((sum, item) => {
    expect(item).toMatchObject({
      productId: expect.any(String),
      qty: expect.any(Number),
    });
    expect(Number.isInteger(item.qty)).toBe(true);
    expect(item.qty).toBeGreaterThan(0);
    expect(item.product.priceCents).toEqual(expect.any(Number));
    return sum + item.qty * item.product.priceCents;
  }, 0);
  expect(cart.subtotalCents).toBe(subtotal);
  expect(cart.totalCents).toBe(subtotal - cart.discountCents);
}

function expectOrder(order) {
  expect(order).toMatchObject({
    id: expect.any(String),
    number: expect.any(String),
    status: expect.stringMatching(/^(new|paid|shipped|delivered|cancelled)$/),
    items: expect.any(Array),
    totalCents: expect.any(Number),
    createdAt: expect.any(String),
  });
  expect(Number.isNaN(Date.parse(order.createdAt))).toBe(false);
  for (const item of order.items) {
    expect(item).toMatchObject({
      productId: expect.any(String),
      name: expect.any(String),
      priceCents: expect.any(Number),
      qty: expect.any(Number),
    });
  }
}

module.exports = {
  expectJson,
  expectError,
  expectUser,
  expectProduct,
  expectCart,
  expectOrder,
};
