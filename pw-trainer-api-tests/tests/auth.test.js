const superagent = require("superagent");
const { request, getSetCookies, getCookie } = require("../src/client");
const { expectJson, expectError, expectUser } = require("../src/assertions");
const {
  credentials,
  unique,
  uniqueEmail,
  login,
  loginSeed,
  registerUnique,
} = require("../src/fixtures");

function expectRefreshCookie(response) {
  const cookie = getSetCookies(response).find((value) =>
    value.startsWith("refresh_token="),
  );
  expect(cookie).toBeDefined();
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/Path=\//i);
}

describe("registration, login and token lifecycle", () => {
  test("register returns safe user/accessToken, working Bearer and HttpOnly refresh cookie", async () => {
    const fixture = await registerUnique();
    const response = fixture.response;
    expectJson(response, 201);
    expect(response.body.accessToken).toEqual(expect.any(String));
    expectUser(response.body.user);
    expect(response.body.user).toMatchObject({
      email: fixture.email,
      name: fixture.name,
      role: "customer",
    });
    expectRefreshCookie(response);

    const me = await request("get", "/api/auth/me", { token: fixture.token });
    expectJson(me, 200);
    expectUser(me.body);
    expect(me.body.id).toBe(response.body.user.id);
  });

  test("duplicate registration email is rejected", async () => {
    const fixture = await registerUnique();
    expect(fixture.response.status).toBe(201);
    const duplicate = await request("post", "/api/auth/register", {
      body: {
        email: fixture.email,
        password: fixture.password,
        name: unique("Duplicate"),
      },
    });
    expectError(duplicate, 409);
  });

  test.each([
    ["email", { password: "password123", name: "Valid Name" }],
    ["password", { email: uniqueEmail(), name: "Valid Name" }],
    ["name", { email: uniqueEmail(), password: "password123" }],
  ])("register without %s returns 400", async (field, body) => {
    expectError(await request("post", "/api/auth/register", { body }), 400);
  });

  test.each([
    [{ email: "not-an-email", password: "password123", name: "Valid Name" }],
    [{ email: uniqueEmail(), password: "12345", name: "Valid Name" }],
    [{ email: uniqueEmail(), password: "", name: "Valid Name" }],
    [{ email: uniqueEmail(), password: "password123", name: "X" }],
  ])("register rejects invalid fields %p", async (body) => {
    expectError(await request("post", "/api/auth/register", { body }), 400);
  });

  test("ordinary seed login returns user/accessToken and refresh cookie", async () => {
    const session = await loginSeed("customer");
    expectJson(session.response, 200);
    expectUser(session.user);
    expect(session.user.role).toBe("customer");
    expect(session.token).toEqual(expect.any(String));
    expectRefreshCookie(session.response);
  });

  test.each([
    [{ email: credentials.customer.email, password: "definitely-wrong" }],
    [{ email: uniqueEmail("missing"), password: "password123" }],
  ])("login with invalid credentials returns 401", async (body) => {
    expectError(await request("post", "/api/auth/login", { body }), 401);
  });

  test("me accepts valid Bearer and rejects absent/malformed/invalid Bearer", async () => {
    const session = await loginSeed("customer");
    const valid = await request("get", "/api/auth/me", {
      token: session.token,
    });
    expectJson(valid, 200);
    expect(valid.body.email).toBe(credentials.customer.email);
    for (const authorization of [
      undefined,
      "abc",
      "Bearer invalid.token.value",
    ]) {
      const response = await request("get", "/api/auth/me", {
        headers: authorization ? { Authorization: authorization } : undefined,
      });
      expectError(response, 401);
    }
  });

  test("refresh cookie issues a usable access token; absent/invalid cookies return 401", async () => {
    const fixture = await registerUnique();
    expect(fixture.response.status).toBe(201);
    const refreshed = await request("post", "/api/auth/refresh", {
      agent: fixture.agent,
    });
    expectJson(refreshed, 200);
    expect(refreshed.body.accessToken).toEqual(expect.any(String));
    const me = await request("get", "/api/auth/me", {
      token: refreshed.body.accessToken,
    });
    expectJson(me, 200);
    expect(me.body.email).toBe(fixture.email);

    expectError(await request("post", "/api/auth/refresh"), 401);
    expectError(
      await request("post", "/api/auth/refresh", {
        headers: { Cookie: "refresh_token=invalid" },
      }),
      401,
    );
  });

  test("logout invalidates the old refresh cookie and is idempotent without a cookie", async () => {
    const fixture = await registerUnique();
    const oldCookie = getCookie(fixture.response, "refresh_token");
    expect(oldCookie).toBeTruthy();
    const logout = await request("post", "/api/auth/logout", {
      agent: fixture.agent,
    });
    expect(logout.status).toBe(204);
    expect(logout.body).toEqual({});
    expectError(
      await request("post", "/api/auth/refresh", {
        headers: { Cookie: oldCookie },
      }),
      401,
    );
    expect(
      (await request("post", "/api/auth/logout", { agent: fixture.agent }))
        .status,
    ).toBe(204);
    expect((await request("post", "/api/auth/logout")).status).toBe(204);
  });
});

describe("OTP authentication", () => {
  test("seed admin login requires OTP; helper returns a short-lived code without exposing secrets in User", async () => {
    const session = await login(
      credentials.admin.email,
      credentials.admin.password,
      { resolveOtp: false },
    );
    expectJson(session.loginResponse, 200);
    expect(session.loginResponse.body.requiresOtp).toBe(true);
    expect(session.loginResponse.body.otpToken).toEqual(expect.any(String));
    expect(session.loginResponse.body.accessToken).toBeUndefined();

    const helper = await request("get", "/api/test/otp", {
      query: { email: credentials.admin.email },
    });
    expectJson(helper, 200);
    expect(helper.body).toMatchObject({
      email: credentials.admin.email,
      otp: expect.stringMatching(/^\d{6}$/),
      validForSec: expect.any(Number),
    });
    expect(helper.body.validForSec).toBeGreaterThan(0);
  });

  test("wrong OTP returns 401 and valid OTP returns a working accessToken/User", async () => {
    const wrongSession = await login(
      credentials.admin.email,
      credentials.admin.password,
      { resolveOtp: false },
    );
    const helper = await request("get", "/api/test/otp", {
      query: { email: credentials.admin.email },
    });
    const wrongCode = String((Number(helper.body.otp) + 1) % 1000000).padStart(
      6,
      "0",
    );
    const wrong = await request("post", "/api/auth/otp", {
      body: {
        otpToken: wrongSession.loginResponse.body.otpToken,
        code: wrongCode,
      },
    });
    expectError(wrong, 401);

    const validSession = await loginSeed("admin");
    expectJson(validSession.response, 200);
    expectUser(validSession.user);
    expect(validSession.user).toMatchObject({
      role: "admin",
      otpEnabled: true,
    });
    const me = await request("get", "/api/auth/me", {
      token: validSession.token,
    });
    expectJson(me, 200);
    expect(me.body.id).toBe(validSession.user.id);
  });

  test("OTP helper returns 404 for an unknown user", async () => {
    const response = await request("get", "/api/test/otp", {
      query: { email: uniqueEmail("missing") },
    });
    expectError(response, 404);
  });
});
