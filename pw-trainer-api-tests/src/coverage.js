const OPERATIONS = [
  ["GET", "/api/health"],
  ["GET", "/api/products"],
  ["GET", "/api/products/{id}"],
  ["GET", "/api/categories"],
  ["GET", "/api/products/{id}/reviews"],
  ["POST", "/api/products/{id}/reviews"],
  ["GET", "/api/cart"],
  ["POST", "/api/cart"],
  ["PATCH", "/api/cart/{productId}"],
  ["DELETE", "/api/cart/{productId}"],
  ["POST", "/api/cart/promo"],
  ["GET", "/api/orders"],
  ["POST", "/api/orders"],
  ["GET", "/api/orders/{id}"],
  ["GET", "/api/orders/{id}/invoice"],
  ["POST", "/api/auth/register"],
  ["POST", "/api/auth/login"],
  ["POST", "/api/auth/otp"],
  ["POST", "/api/auth/refresh"],
  ["POST", "/api/auth/logout"],
  ["GET", "/api/auth/me"],
  ["PATCH", "/api/users/me"],
  ["GET", "/api/admin/users"],
  ["POST", "/api/admin/products"],
  ["PATCH", "/api/admin/products/{id}"],
  ["DELETE", "/api/admin/products/{id}"],
  ["GET", "/api/admin/stats"],
  ["GET", "/api/feed"],
  ["GET", "/api/stocks/stream"],
  ["GET", "/ws/chat"],
  ["POST", "/api/files/upload"],
  ["GET", "/api/files/{id}/download"],
  ["GET", "/api/demo/errors/{code}"],
  ["GET", "/api/demo/slow"],
  ["GET", "/api/demo/empty"],
  ["POST", "/api/test/reset"],
  ["POST", "/api/test/seed"],
  ["GET", "/api/test/flags"],
  ["POST", "/api/test/flags"],
  ["GET", "/api/test/otp"],
  ["POST", "/api/test/create-user"],
];

function liveOperations(spec) {
  return Object.entries(spec.paths || {}).flatMap(([path, methods]) =>
    Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`),
  );
}

const expectedOperations = OPERATIONS.map(
  ([method, path]) => `${method} ${path}`,
);

module.exports = { OPERATIONS, expectedOperations, liveOperations };
