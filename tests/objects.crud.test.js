const { createObject, getObject, replaceObject, updateObject, deleteObject } = require('../src/api');

// Фактическое поведение мутационных эндпоинтов зафиксировано эмпирически:
// POST /objects -> 200 (не 201), тело {id, name, createdAt, data}
// PUT /objects/:id -> 200, замещает объект
// PATCH /objects/:id -> 200, тело {id, name, updatedAt, data}
// DELETE /objects/:id -> 200 {message}; повторный DELETE -> 404
// PUT/PATCH по несуществующему id -> 404
//
// Тесты создают объекты в живой мок-БД и удаляют их после прогона (afterAll),
// каждый с уникальным name, поэтому гонки между тестами исключены.

const UNIQUE_NAME = `jest-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const NON_EXISTENT_ID = '00000000-0000-0000-0000-000000000000';

describe('CRUD /objects (POST, GET, PUT, PATCH, DELETE)', () => {
  let createdId;

  beforeAll(async () => {
    const res = await createObject({ name: UNIQUE_NAME, data: { color: 'original' } });
    expect(res.status).toBe(200);
    createdId = res.body.id;
    expect(typeof createdId).toBe('string');
    expect(createdId.length).toBeGreaterThan(0);
  });

  afterAll(async () => {
    if (createdId) {
      await deleteObject(createdId).catch(() => {});
    }
  });

  test('POST создаёт объект и возвращает id, name, createdAt, data', async () => {
    const res = await createObject({ name: `${UNIQUE_NAME}-post`, data: { color: 'red' } });

    expect(res.status).toBe(200);
    expect(typeof res.body.id).toBe('string');
    expect(res.body.name).toBe(`${UNIQUE_NAME}-post`);
    expect(typeof res.body.createdAt).toBe('number');
    expect(res.body.data).toEqual({ color: 'red' });

    // cleanup созданного внутри теста объекта
    await deleteObject(res.body.id).catch(() => {});
  });

  test('созданный объект доступен через GET /objects/:id', async () => {
    const res = await getObject(createdId);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(createdId);
    expect(res.body.name).toBe(UNIQUE_NAME);
  });

  test('PUT замещает объект новыми данными', async () => {
    const res = await replaceObject(createdId, { name: `${UNIQUE_NAME}-put` });

    expect(res.status).toBe(200);

    const after = await getObject(createdId);
    expect(after.status).toBe(200);
    expect(after.body.name).toBe(`${UNIQUE_NAME}-put`);
  });

  test('PATCH обновляет объект и помечает updatedAt', async () => {
    const res = await updateObject(createdId, { data: { color: 'patched', extra: true } });

    expect(res.status).toBe(200);
    expect(typeof res.body.updatedAt).toBe('number');
    expect(res.body.data).toEqual({ color: 'patched', extra: true });
  });

  test('PUT и PATCH по несуществующему id возвращают 404', async () => {
    const put = await replaceObject(NON_EXISTENT_ID, { name: 'x' });
    const patch = await updateObject(NON_EXISTENT_ID, { data: {} });

    expect(put.status).toBe(404);
    expect(typeof put.body.error).toBe('string');
    expect(patch.status).toBe(404);
    expect(typeof patch.body.error).toBe('string');
  });

  test('DELETE удаляет объект, повторный DELETE и GET после удаления — 404', async () => {
    const del = await deleteObject(createdId);
    expect(del.status).toBe(200);
    expect(typeof del.body.message).toBe('string');

    const afterDelete = await getObject(createdId);
    expect(afterDelete.status).toBe(404);

    const secondDelete = await deleteObject(createdId);
    expect(secondDelete.status).toBe(404);

    // объект удалён — cleanup в afterAll не нужен, но безопасен
    createdId = undefined;
  });
});