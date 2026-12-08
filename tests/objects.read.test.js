const {
  listObjects,
  getObject,
  createObject,
  deleteObject,
  call,
} = require("../src/api");

// Фактическое поведение публичного API зафиксировано эмпирически:
// GET /objects -> 200, массив объектов {id, name, data}
// GET /objects?id=... -> 200, фильтр; неизвестный id -> 200 []
// GET /objects/{id} -> 200; неизвестный id -> 404 {error}
// неизвестный маршрут -> 401 {message}

const UNIQUE_NAME = `jest-read-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const createdIds = new Set();
let first;
let second;

beforeAll(async () => {
  for (const suffix of ["first", "second"]) {
    const res = await createObject({
      name: `${UNIQUE_NAME}-${suffix}`,
      data: { source: "read-test" },
    });
    if (res.body && typeof res.body.id === "string")
      createdIds.add(res.body.id);
    expect(res.status).toBe(200);
    if (suffix === "first") first = res.body;
    else second = res.body;
  }
});

afterAll(async () => {
  for (const id of createdIds) {
    const res = await deleteObject(id);
    expect([200, 404]).toContain(res.status);
    createdIds.delete(id);
  }
});

describe("GET /objects (чтение публичных объектов)", () => {
  test("возвращает 200 и непустой массив объектов", async () => {
    const res = await listObjects();

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);

    for (const item of res.body) {
      expect(typeof item.id).toBe("string");
      expect(item.id.length).toBeGreaterThan(0);
      expect(item.name === null || typeof item.name === "string").toBe(true);
    }
  });

  test("фильтр ?id= возвращает только запрошенные объекты", async () => {
    const res = await listObjects(`id=${first.id},${second.id}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);

    const ids = res.body.map((o) => o.id).sort();
    expect(ids).toEqual([first.id, second.id].sort());
  });

  test("фильтр по несуществующему id возвращает 200 и пустой массив", async () => {
    const res = await listObjects("id=000000000000000000000000");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});

describe("GET /objects/:id (одиночный объект)", () => {
  test("возвращает 200 и объект с запрошенным id", async () => {
    const res = await getObject(first.id);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: first.id,
      name: first.name,
      data: { source: "read-test" },
    });
  });

  test("для неизвестного id возвращает 404 с сообщением об ошибке", async () => {
    const res = await getObject("00000000-0000-0000-0000-000000000000");

    expect(res.status).toBe(404);
    expect(typeof res.body.error).toBe("string");
    expect(res.body.error).toContain("00000000-0000-0000-0000-000000000000");
  });
});

describe("неизвестный маршрут", () => {
  test("возвращает 401 Unauthorized path", async () => {
    const res = await call("get", "/nope");

    expect(res.status).toBe(401);
    expect(typeof res.body.message).toBe("string");
  });
});
