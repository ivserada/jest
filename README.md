# restful-api-jest-tests

Jest-тест-сьют для публичных эндпоинтов мок-API `https://api.restful-api.dev` (базовый путь `/objects`).
HTTP-клиент — **superagent**. Базовый URL переопределяется переменной окружения `BASE_URL`.

## Запуск

```bash
npm test            # или npx jest --runInBand
```

Все тесты ходят в живой API, поэтому таймаут увеличен (30 с). Тесты, изменяющие данные,
используют независимые объекты с уникальными именами. Все созданные id регистрируются сразу,
а объекты удаляются после каждого теста; `afterAll` повторяет очистку после сбоя.

## Покрытие

`tests/objects.read.test.js`

- `GET /objects` → 200, массив `{id: string, name: string, data}`
- `GET /objects?id=<id1>,<id2>` → 200, фильтр по списку id
- `GET /objects?id=<несуществующий>` → 200, `[]`
- `GET /objects/{id}` → 200; неизвестный id → 404 `{error}`
- неизвестный маршрут → 401 `{message: "Unauthorized path"}`

`tests/objects.crud.test.js`

- `POST /objects` → **200** (не 201), тело `{id, name, createdAt, data}`
- POST без `name` и `data` → 200, оба поля равны `null`
- `PUT /objects/{id}` → 200, полное замещение объекта подтверждено последующим GET
- `PATCH /objects/{id}` → 200, частичное обновление и `updatedAt` подтверждены последующим GET
- POST/PUT/PATCH с некорректным JSON → 400 `{error: "Invalid request body"}`
- `DELETE /objects/{id}` → 200 `{message}`; повторный DELETE и GET после удаления → 404
- PUT/PATCH по несуществующему id → 404 `{error}`

## Ограничение квоты

Публичный API отдаёт **50 запросов в 24 часа** на IP. При исчерпании квоты все запросы
возвращают **HTTP 405** с телом:

```json
{
  "error": "You've reached the daily request limit for our public API (50 requests per 24 hours)..."
}
```

Это внешнее ограничение, а не ошибка тестов: при исчерпании квоты прогон упадёт с 405.
Квота сбрасывается за 24 часа; лимит можно повысить бесплатным аккаунтом
(https://restful-api.dev/sign-in).
