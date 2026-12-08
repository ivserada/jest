const superagent = require("superagent");
const { request, getCookie } = require("./client");

const credentials = {
  customer: {
    email: process.env.CUSTOMER_EMAIL || "customer@shop.test",
    password: process.env.SEED_PASSWORD || "password123",
  },
  manager: {
    email: process.env.MANAGER_EMAIL || "manager@shop.test",
    password: process.env.SEED_PASSWORD || "password123",
  },
  admin: {
    email: process.env.ADMIN_EMAIL || "admin@shop.test",
    password: process.env.SEED_PASSWORD || "password123",
  },
};

function unique(prefix = "jest") {
  return `${prefix}-${Date.now()}-${process.pid}-${Math.random().toString(36).slice(2, 9)}`;
}

function uniqueEmail(prefix = "user") {
  return `${unique(prefix)}@shop.test`;
}

async function login(email, password, { resolveOtp = true } = {}) {
  const agent = superagent.agent();
  const loginResponse = await request("post", "/api/auth/login", {
    agent,
    body: { email, password },
  });
  let response = loginResponse;
  let otpResponse;
  let otpHelperResponse;

  if (
    loginResponse.status === 200 &&
    loginResponse.body.requiresOtp &&
    resolveOtp
  ) {
    otpHelperResponse = await request("get", "/api/test/otp", {
      agent,
      query: { email },
    });
    if (otpHelperResponse.status === 200) {
      otpResponse = await request("post", "/api/auth/otp", {
        agent,
        body: {
          otpToken: loginResponse.body.otpToken,
          code: otpHelperResponse.body.otp,
        },
      });
      response = otpResponse;
    }
  }

  return {
    agent,
    loginResponse,
    otpHelperResponse,
    otpResponse,
    response,
    token: response.body && response.body.accessToken,
    user: response.body && response.body.user,
    refreshCookie:
      getCookie(response, "refresh_token") ||
      getCookie(loginResponse, "refresh_token"),
  };
}

function loginSeed(role) {
  const account = credentials[role];
  if (!account) throw new Error(`Unknown seed role: ${role}`);
  return login(account.email, account.password);
}

async function registerUnique({ role, otpEnabled } = {}) {
  const email = uniqueEmail(role || "customer");
  const password = "password123";
  const name = unique("Test User");
  const agent = superagent.agent();
  const body = { email, password, name };
  if (otpEnabled !== undefined) body.otpEnabled = otpEnabled;
  const response = await request("post", "/api/auth/register", { agent, body });
  return {
    agent,
    response,
    email,
    password,
    name,
    token: response.body?.accessToken,
  };
}

function validProduct(overrides = {}) {
  const id = unique("product");
  return {
    name: id,
    categoryId: "c-electronics",
    priceCents: 12345,
    stock: 8,
    hue: 123,
    description: `Temporary ${id}`,
    featured: false,
    ...overrides,
  };
}

const orderDetails = (email, payment = "card") => ({
  email,
  phone: "+7 900 000-00-00",
  address: `Test address ${unique("order")}`,
  payment,
});

module.exports = {
  credentials,
  unique,
  uniqueEmail,
  login,
  loginSeed,
  registerUnique,
  validProduct,
  orderDetails,
};
