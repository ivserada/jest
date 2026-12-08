# План API-тестирования Playwright Practice Shop

Источник контракта: `https://pw-trainer.onrender.com/api/openapi.json`.
Стек: Jest + superagent, CommonJS; WebSocket — через `ws` (или доступный стабильный WebSocket API Node).
Проект изолирован от существующего `restful-api.dev` сьюта.

## Цель и критерии готовности

Покрыть каждую операцию OpenAPI хотя бы одним успешным сценарием, документированные ошибки,
схемы ответов, параметры, авторизацию/роли и межендпоинтные бизнес-инварианты.
Каждый тест проверяет HTTP status, тип содержимого и значимое тело/заголовки, а не только status.
Изменения состояния подтверждаются повторным чтением. Тесты не зависят от порядка между файлами.
Все мутирующие данные имеют уникальные идентификаторы и очищаются там, где API это позволяет.

## Инфраструктура

- `BASE_URL`, по умолчанию `https://pw-trainer.onrender.com`; таймаут не менее 30 секунд для холодного Render.
- Изолированный `superagent.agent()` на пользователя/корзину: отдельные cookie `sid` и refresh token.
- Клиент нормализует 4xx/5xx в response, но сетевые ошибки не подавляет.
- Фикстуры: seed-пользователи `customer@shop.test`, `manager@shop.test`, `admin@shop.test`, пароль `password123`;
  учётные данные можно переопределить переменными окружения. Не выводить токены и пароли.
- Уникальные email/name для регистрации и отзывов. Не менять общие seed-сущности.
- Никаких общих `test/reset`, `test/seed`, chaos-флагов или удаления seed-данных на deployed/shared API.
- `RUN_DESTRUCTIVE=1` включает reset/seed только для отдельного локального/одноразового окружения.
- Chaos-флаги восстанавливаются в `finally`; лучше выполнять только в изолированном окружении.
- Мутирующие файлы запускать последовательно (`--runInBand`); не использовать `test.concurrent`.
- Реальные API-ответы проверить разведочными безопасными запросами до написания точных ожиданий.
  Не подгонять тест под ошибочное поведение молча: зафиксировать дефект контракта в итоговом отчёте.

## Матрица покрытия

### Meta и каталог

1. `GET /api/health`: 200 и фактическое тело health.
2. `GET /api/products`: массив `items`, `total/page/pages`, поля Product.
3. Отдельно `q`, `category`, `minPrice`, `maxPrice`, `inStock=true/false`: все items соответствуют фильтру,
   а total/pages согласованы с выборкой. Использовать известные seed-данные, полученные из каталога.
4. Все `sort=price_asc|price_desc|rating|name`: проверить фактический порядок, включая числовую сортировку.
5. `page/pageSize`: размер страницы, отсутствие пересечений соседних страниц, граница за последней страницей,
   невалидные/нулевые значения — проверить и зафиксировать фактический контракт.
6. Комбинированный фильтр и пустая выдача.
7. `GET /api/products/:id`: успешный Product; несуществующий id → 404 Error.
8. `GET /api/categories`: массив категорий, уникальность id, связь Product.categoryId с каталогом.

### Отзывы

9. `GET /api/products/:id/reviews`: массив и поля Review; поведение для неизвестного товара проверить.
10. `POST` с уникальным автором → 201, созданный отзыв появляется при GET.
11. Пропуск каждого обязательного `author/rating/text`; rating 1 и 5, вне диапазона, дробный/строковый;
    пустые строки и неизвестный productId. Ожидания установить по фактической валидации.

### Корзина и расчёты

12. Новый sid: `GET /api/cart` → пустая корзина, нулевые суммы.
13. `POST /api/cart`: добавить товар, повторно добавить — суммирование qty; subtotal по priceCents.
14. Изоляция двух sid; unknown productId → 404; qty 0/отрицательный/дробный/отсутствующий/больше stock.
15. `PATCH /api/cart/:productId`: изменить qty, пересчитать суммы; несуществующая позиция и невалидные qty.
16. `DELETE`: удалить позицию и подтвердить GET; повторное удаление/unknown id.
17. Промокоды `SALE10`, `PW20`: code, discount и total; повторное применение/смена кода; неверный/пустой code → 400.
18. Порядок маршрутов: `/api/cart/promo` не должен обрабатываться как productId.

### Пользователи и аутентификация

19. Регистрация → 201 `{user, accessToken}`, роль customer, отсутствие password/hash в ответе;
    access token работает в `/api/auth/me`; refresh cookie выставлен и HttpOnly.
20. Повторный email, некорректный email, короткий/пустой password, отсутствие каждого обязательного поля.
21. Обычный login → user/accessToken и refresh cookie; неверный пароль и неизвестный email → 401.
22. `/api/auth/me`: валидный Bearer → User; без Bearer, malformed и невалидный Bearer → 401.
23. Refresh: валидная cookie → новый accessToken, который проходит me; без/с невалидной cookie → 401.
24. Logout → 204; refresh старой cookie после logout → 401; logout повторно/без cookie — зафиксировать контракт.
25. OTP: seed/test OTP-пользователь, login → `requiresOtp/otpToken`, `GET /api/test/otp?email=...`,
    неверный code → 401, валидный code → accessToken/User. Если OTP-пользователь не предусмотрен API,
    явно отметить ограничение, не угадывать код.
26. `PATCH /api/users/me` на новом пользователе: name и avatarHue отдельно/вместе, неизменность email/role,
    подтверждение через me; 401 без токена; невалидные поля — по фактическому контракту.
27. `POST /api/test/create-user`: создать уникального customer/manager для тестов, проверить 201/User и login;
    невалидные данные/дубли по фактическому поведению. Не изменять существующих администраторов.

### Заказы и права доступа

28. `GET /api/orders` без токена → 401; с customer token → только его заказы.
29. `POST /api/orders`: собственная sid корзина, товар и валидные контакты/payment → 201;
    схема Order/OrderItem, суммы и позиции совпадают с корзиной; корзина очищается; stock уменьшается.
30. Проверить `card` и `cash`, пустую корзину, отсутствие обязательных полей, некорректные email/payment.
31. Нехватка stock → 409 через управляемый admin/manager товар или безопасную специальную фикстуру;
    не исчерпывать общий seed stock.
32. `GET /api/orders/:id`: владелец → 200; другой customer → 403; admin/manager → 200; unknown id → 404.
33. Для owner-заказа установить связь с Bearer токеном по фактической реализации; не допускать утечки чужих заказов.
34. `GET /api/orders/:id/invoice`: 200, `application/pdf`, nonempty body, PDF signature `%PDF`,
    подходящий Content-Disposition; владелец/чужой/unknown id — проверить права и ошибки.

### Администрирование

35. `GET /api/admin/users`: admin → 200 User[], отсутствие паролей; customer/manager → 403; anonymous → 401/403 по контракту.
36. `GET /api/admin/stats`: admin и manager → 200, проверить фактические счётчики; customer/anonymous запрещены.
37. `POST /api/admin/products`: manager и admin → 201 Product, чтение по public id; customer/anonymous запрещены;
    валидация обязательных полей и чисел.
38. `PATCH /api/admin/products/:id`: manager/admin меняют только временный товар, проверка public GET;
    unknown id → 404; customer запрещён.
39. `DELETE /api/admin/products/:id`: удалить только созданный товар → 204, последующий public GET → 404;
    customer запрещён; повторное удаление/unknown id зафиксировать.

### Файлы

40. `POST /api/files/upload`: multipart txt/png/jpg/pdf → 201, метаданные file; сохранить id.
41. `GET /api/files/:id/download`: Content-Type/Disposition, byte-for-byte содержимое; unknown id → 404.
42. > 1 MiB → 413; неподдерживаемый MIME/расширение, отсутствие file и пустой файл — по фактическому контракту.
43. Временные файлы создавать в памяти или temp dir и гарантированно удалять; не хранить бинарные fixtures в репозитории без нужды.

### Realtime

44. `GET /api/feed`: `text/event-stream`, прочитать первый SSE event/heartbeat с ограничением по времени,
    проверить формат `data:`/JSON, закрыть stream в `finally`. Если событие создаётся заказом, использовать отдельный sid.
45. `GET /api/stocks/stream?productId=...`: первое событие содержит productId/stock; default без query;
    корректно завершить поток; unknown productId — фактическое поведение.
46. `GET /ws/chat` как WebSocket `ws(s)://.../ws/chat`: upgrade/open, отправить уникальное сообщение,
    получить ответ/echo, проверить JSON по фактическому протоколу, close в `finally` и timeout на ожидание.
47. SSE/WebSocket не оставлять открытыми после Jest и не проверять только handshake.

### Demo

48. `GET /api/demo/errors/:code`: параметризованно 401/403/404/500, status и Error; неподдерживаемый code.
49. `GET /api/demo/slow?ms=...`: 200 `{ok, ms}`, небольшая задержка; default; timeout клиента на безопасном ms.
50. `GET /api/demo/empty`: 200 `{items: []}`.

### Test utilities и chaos — только изолированно

51. `GET /api/test/flags`: полная форма ChaosFlags.
52. `POST /api/test/flags`: установить безопасный флаг, GET подтверждает, восстановить прежние в `finally`.
53. Поведение chaos delay/error на выбранном endpoint: детерминированные сценарии, если поддерживаются,
    без случайных/flaky ожиданий. Восстановление флагов обязательно.
54. `POST /api/test/reset` и `POST /api/test/seed`: успешный ответ, последующий health/catalog/seed state;
    запускать только при `RUN_DESTRUCTIVE=1`, последовательно и в конце, с reset в `finally`.
55. На production/shared окружении destructive тесты должны явно пропускаться с понятной причиной,
    но не должны молча отключаться при заданном флаге.

## Организация

- `src/client.js`, `src/fixtures.js`, `src/assertions.js`, `src/sse.js`, `src/websocket.js`.
- `tests/catalog.test.js`, `reviews.test.js`, `cart.test.js`, `auth.test.js`, `profile-users.test.js`,
  `orders.test.js`, `admin-products.test.js`, `files.test.js`, `realtime.test.js`, `demo.test.js`,
  `test-utilities.test.js` (guarded destructive).
- Собственные `package.json`, Jest config, `.gitignore`, `.env.example` без секретов, README с командами и ограничениями.
- Не менять файлы родительского restful-api проекта, root package.json и root Jest config.
- Проверить `npm test -- --runInBand`, синтаксис, отсутствие открытых handles и итоговый diff.
- В отчёте отделить ошибки тестов от дефектов API/недоступности/холодного старта, перечислить непроверенные destructive/OTP сценарии.
