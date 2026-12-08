const {
  createObject,
  getObject,
  replaceObject,
  updateObject,
  deleteObject,
  call,
} = require("../src/api");

// Фактическое поведение мутационных эндпоинтов зафиксировано эмпирически:
// POST /objects -> 200 (не 201), тело {id, name, createdAt, data}; name и data необязательны
// PUT /objects/:id -> 200, замещает объект; PATCH /objects/:id -> 200, обновляет переданные поля
// DELETE /objects/:id -> 200 {message}; повторный DELETE -> 404
// Некорректный JSON в POST/PUT/PATCH -> 400; PUT/PATCH по несуществующему id -> 404

const UNIQUE_NAME = `jest-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const NON_EXISTENT_ID = "00000000-0000-0000-0000-000000000000";
const INVALID_JSON = "{invalid json";

describe("CRUD /objects (POST, GET, PUT, PATCH, DELETE)", () => {
  const createdIds = new Set();

  async function createTracked(body) {
    const res = await createObject(body);
    if (res.body && typeof res.body.id === "string") {
      // Регистрируем id до остальных проверок, чтобы не потерять объект при падении теста.
      createdIds.add(res.body.id);
    }
    expect(res.status).toBe(200);
    expect(typeof res.body.id).toBe("string");
    expect(res.body.id.length).toBeGreaterThan(0);
    return res;
  }

  async function cleanup() {
    for (const id of Array.from(createdIds)) {
      const res = await deleteObject(id);
      expect([200, 404]).toContain(res.status);
      createdIds.delete(id);
    }
  }

  afterEach(cleanup);
  // Повторяем очистку, если предыдущая попытка прервалась из-за сетевой ошибки.
  afterAll(cleanup);

  test("POST создаёт объект и возвращает id, name, createdAt, data", async () => {
    const res = await createTracked({
      name: `${UNIQUE_NAME}-post`,
      data: { color: "red" },
    });

    expect(res.body.name).toBe(`${UNIQUE_NAME}-post`);
    expect(typeof res.body.createdAt).toBe("number");
    expect(res.body.data).toEqual({ color: "red" });
  });

  test("POST без name и data принимает запрос и возвращает null в этих полях", async () => {
    const res = await createTracked({});

    expect(res.body.name).toBeNull();
    expect(res.body.data).toBeNull();
    expect(typeof res.body.createdAt).toBe("number");
  });

  test("POST с некорректным JSON возвращает 400", async () => {
    const res = await call("post", "/objects", INVALID_JSON);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid request body" });
  });

  describe("операции с независимым объектом", () => {
    let original;

    beforeEach(async () => {
      const res = await createTracked({
        name: `${UNIQUE_NAME}-fixture`,
        data: { color: "original", keepUntilPut: true },
      });
      original = res.body;
    });

    test("созданный объект доступен через GET /objects/:id", async () => {
      const res = await getObject(original.id);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: original.id,
        name: original.name,
        data: { color: "original", keepUntilPut: true },
      });
    });

    test("PUT полностью замещает объект и не сохраняет старое data", async () => {
      const replacementName = `${UNIQUE_NAME}-put`;
      const res = await replaceObject(original.id, { name: replacementName });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: original.id,
        name: replacementName,
        data: null,
      });

      const after = await getObject(original.id);
      expect(after.status).toBe(200);
      expect(after.body).toMatchObject({
        id: original.id,
        name: replacementName,
        data: null,
      });
    });

    test("PATCH меняет только переданные поля и сохраняет результат", async () => {
      const patchedData = { color: "patched", extra: true };
      const res = await updateObject(original.id, { data: patchedData });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: original.id,
        name: original.name,
        data: patchedData,
      });
      expect(typeof res.body.updatedAt).toBe("number");

      const after = await getObject(original.id);
      expect(after.status).toBe(200);
      expect(after.body).toMatchObject({
        id: original.id,
        name: original.name,
        data: patchedData,
      });
    });

    test.each([
      ["PUT", replaceObject],
      ["PATCH", updateObject],
    ])(
      "%s с некорректным JSON возвращает 400 и не меняет объект",
      async (method, request) => {
        const res = await request(original.id, INVALID_JSON);

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: "Invalid request body" });

        const after = await getObject(original.id);
        expect(after.status).toBe(200);
        expect(after.body).toMatchObject({
          id: original.id,
          name: original.name,
          data: original.data,
        });
      },
    );

    test("DELETE удаляет объект, повторный DELETE и GET после удаления — 404", async () => {
      const del = await deleteObject(original.id);
      expect(del.status).toBe(200);
      expect(typeof del.body.message).toBe("string");

      const afterDelete = await getObject(original.id);
      expect(afterDelete.status).toBe(404);

      const secondDelete = await deleteObject(original.id);
      expect(secondDelete.status).toBe(404);
      createdIds.delete(original.id);
    });
  });

  test("PUT и PATCH по несуществующему id возвращают 404", async () => {
    const put = await replaceObject(NON_EXISTENT_ID, { name: "x" });
    const patch = await updateObject(NON_EXISTENT_ID, { data: {} });

    expect(put.status).toBe(404);
    expect(typeof put.body.error).toBe("string");
    expect(patch.status).toBe(404);
    expect(typeof patch.body.error).toBe("string");
  });
});
