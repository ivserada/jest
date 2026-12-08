const { request } = require("../src/client");
const { expectJson, expectError, expectUser } = require("../src/assertions");
const {
  login,
  registerUnique,
  unique,
  uniqueEmail,
} = require("../src/fixtures");

describe("current user profile", () => {
  test.each([
    [{ name: unique("Updated Name") }],
    [{ avatarHue: 275 }],
    [{ name: unique("Both Fields"), avatarHue: 91 }],
  ])("PATCH /api/users/me updates %p and me confirms it", async (changes) => {
    const fixture = await registerUnique();
    const original = fixture.response.body.user;
    const response = await request("patch", "/api/users/me", {
      token: fixture.token,
      body: changes,
    });
    expectJson(response, 200);
    expectUser(response.body);
    expect(response.body).toMatchObject({
      ...changes,
      email: original.email,
      role: original.role,
    });
    const me = await request("get", "/api/auth/me", { token: fixture.token });
    expect(me.body).toMatchObject({
      ...changes,
      email: original.email,
      role: original.role,
    });
  });

  test("email and role cannot be changed through profile PATCH", async () => {
    const fixture = await registerUnique();
    const original = fixture.response.body.user;
    const response = await request("patch", "/api/users/me", {
      token: fixture.token,
      body: {
        name: unique("Immutable"),
        email: "attacker@shop.test",
        role: "admin",
      },
    });
    expectJson(response, 200);
    expect(response.body.email).toBe(original.email);
    expect(response.body.role).toBe(original.role);
    const me = await request("get", "/api/auth/me", { token: fixture.token });
    expect(me.body.email).toBe(original.email);
    expect(me.body.role).toBe(original.role);
  });

  test("profile PATCH requires authentication", async () => {
    expectError(
      await request("patch", "/api/users/me", { body: { name: "No Auth" } }),
      401,
    );
  });

  test.each([
    [{ name: "X" }],
    [{ avatarHue: -1 }],
    [{ avatarHue: 361 }],
    [{ avatarHue: "blue" }],
  ])("profile PATCH rejects invalid fields %p", async (body) => {
    const fixture = await registerUnique();
    expectError(
      await request("patch", "/api/users/me", { token: fixture.token, body }),
      400,
    );
  });
});

describe("test create-user utility", () => {
  test.each(["customer", "manager"])(
    "creates a unique %s that can login",
    async (role) => {
      const body = {
        email: uniqueEmail(`utility-${role}`),
        password: "password123",
        name: unique(`Utility ${role}`),
        role,
      };
      const response = await request("post", "/api/test/create-user", { body });
      expectJson(response, 201);
      expect(response.body.user).toBeDefined();
      expectUser(response.body.user);
      expect(response.body.user).toMatchObject({
        email: body.email,
        name: body.name,
        role,
      });
      const session = await login(body.email, body.password);
      expectJson(session.response, 200);
      expect(session.user.id).toBe(response.body.user.id);
    },
  );

  test("create-user rejects duplicate email without replacing the original user", async () => {
    const body = {
      email: uniqueEmail("utility-duplicate"),
      password: "password123",
      name: unique("Original"),
      role: "customer",
    };
    const created = await request("post", "/api/test/create-user", { body });
    expect(created.status).toBe(201);
    const duplicate = await request("post", "/api/test/create-user", {
      body: { ...body, name: unique("Replacement") },
    });
    expectError(duplicate, 409);
    const session = await login(body.email, body.password);
    expect(session.user.name).toBe(body.name);
  });

  test.each([
    [{}],
    [{ email: "bad", password: "123", name: "X", role: "customer" }],
    [
      {
        email: uniqueEmail(),
        password: "password123",
        name: "Valid Name",
        role: "superadmin",
      },
    ],
  ])("create-user validates %p", async (body) => {
    expectError(await request("post", "/api/test/create-user", { body }), 400);
  });
});
