# Naliv Carry (Courier Web App)

## Локальный запуск

```bash
npm install
npm run dev
```

## Продакшн-сборка

```bash
npm run build
```

После сборки публиковать нужно **только содержимое папки `dist/`**.

## Важно для деплоя

Если на проде видны ошибки:

- `Failed to load module script ... MIME type of ""`
- `manifest.webmanifest ... Syntax error`

это почти всегда означает, что сервер отдаёт исходники (`index.html` c `/src/main.tsx`) вместо собранных файлов из `dist`.

Проверка:

- неправильно: `https://<domain>/src/main.tsx` открывается в браузере
- правильно: `https://<domain>/assets/index-<hash>.js` отдаётся как JavaScript

## Nginx (пример)

```nginx
server {
  listen 80;
  server_name carry.naliv.kz;

  root /var/www/naliv-carry/dist;
  index index.html;

  include /etc/nginx/mime.types;
  default_type application/octet-stream;

  location / {
    try_files $uri $uri/ /index.html;
  }

  location = /manifest.webmanifest {
    add_header Content-Type application/manifest+json;
  }
}
```

После изменения конфига:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

## Роутинг

Если нельзя настроить SPA fallback (`try_files ... /index.html`), используйте hash-роутинг:

```env
VITE_ROUTER_MODE=hash
```

## Переменные окружения

Файл `.env` **не хранится в git** (см. `.gitignore`); шаблон — `.env.example`.
Скопируйте его в `.env` (или `.env.local`) для локальной разработки.

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `VITE_API_URL` | `/api` | Базовый URL naliv-backend. Все запросы (axios и SSE) идут на `${VITE_API_URL}/courier/...`. |
| `VITE_ROUTER_MODE` | `browser` | `browser` — History API (нужен SPA fallback), `hash` — `/#/route`. |

`.dockerignore` исключает `.env*`, поэтому Docker-образ собирается с дефолтами (`/api`, `browser`).
Для ручной сборки `dist/` под прод (`npm run build`) значения лежат в `.env.production`
(`VITE_API_URL=https://njt25.naliv.kz/api`, `VITE_ROUTER_MODE=hash`) — секретов там нет.
Локальный `.env` / `.env.local` перекрывает их и в git не попадает.

Переменные `VITE_KEYCLOAK_*` и `VITE_WEBRTC_*` больше не используются и удалены.

## Realtime-обновления заказов (SSE)

`GET {VITE_API_URL}/courier/events?city=<city_id>` — поток `text/event-stream`.

- Подключение делает `src/api/courierEvents.ts` через `fetch` + `ReadableStream` с заголовком
  `Authorization: Bearer <courier_token>` (тот же токен, что у axios). `EventSource` не используется,
  токен в URL не передаётся.
- `city_id` — город из профиля курьера (`GET /courier/profile` → `city.city_id`), иначе
  `selectedCityId` из `/courier/cities` (`selectCourierCityId` в `courierStore`). Без города подписка
  идёт только на свои заказы.
- События:
  - `ready` `{channel, at}` — поток открыт; приложение перечитывает «мои доставки» (догоняет пропущенное);
  - `my_order` `{order_id, status, at}` — изменился заказ курьера → перечитываются «мои доставки»
    и открытая карточка этого заказа;
  - `available_changed` `{order_id, status, at}` — мог измениться список доступных заказов города →
    перечитывается список доступных (debounce 1 с), если он сейчас показан (`ordersStore.mode === 'available'`);
  - строки, начинающиеся с `:`, — heartbeat раз в 25 с. Если 60 с нет ни данных, ни heartbeat,
    соединение считается мёртвым и переоткрывается.
- Переподключение — экспоненциальный backoff 1 с → 30 с; при 401/403/404 попытки прекращаются до смены
  города/восстановления сети. Поток закрывается при выходе из аккаунта и переоткрывается при смене города.
- Состояние подключения — `sessionStore.realtimeState` (видно в профиле).
- **Резервный поллинг** (только пока SSE не подключён и вкладка видима): «мои доставки» — раз в 30 с,
  доступные заказы — раз в 20 с, пока показан список доступных.

Логика живёт в `src/hooks/useCourierRealtime.ts`, монтируется один раз в `AppRouter` для
авторизованного курьера.

## Отслеживание геопозиции

`src/hooks/useCourierLocationTracking.ts` (монтируется там же):

- работает, пока у курьера есть активная смена (`shiftsStore.activeShift`) или заказы в доставке
  (`ordersStore.orders` со статусом `on_the_way`);
- `navigator.geolocation.watchPosition({enableHighAccuracy: true, maximumAge: 10000, timeout: 20000})`;
- `POST /courier/location {lat, lon}` — не чаще раза в 20 с и только если курьер сместился больше чем
  на 25 м от последней отправленной точки или прошло 60 с (стоя на месте — раз в минуту);
- пока вкладка скрыта, watch снимается и возобновляется на `visibilitychange`; офлайн — отправка пропускается;
- при запрете доступа к геолокации показывается одно уведомление, автоотправка останавливается до нажатия
  «Сохранить мою геолокацию» на экране «Карта» (кнопка ручной отправки работает как раньше);
- при закрытии смены, отсутствии доставок или выходе из аккаунта watch снимается.

**Важно:** в Telegram Mini App (и в браузере) геопозиция отправляется только пока приложение открыто.
Фоновое отслеживание делает приложение Traccar.

## Офлайн-очередь действий с заказами

`src/utils/offlineQueue.ts` + `src/hooks/useSyncQueue.ts`. Сервер идемпотентен, поэтому повтор
безопасен:

| Ответ сервера | Что делает очередь |
| --- | --- |
| Сетевая ошибка, таймаут, `5xx`, `408`, `429` | Элемент остаётся, повтор при появлении сети, возврате в приложение и раз в 30 с. Порядок сохраняется: следующие элементы ждут. |
| `200` / `success: true`, в том числе `already_taken`, `already_delivered`, `already_canceled` | Успех: элемент удаляется. |
| Прочие `4xx`, включая `409` («Заказ уже назначен другому курьеру», заказ не оплачен/отменён/доставлен) | Окончательный отказ: элемент удаляется, курьеру показывается сообщение сервера, «мои доставки» перечитываются. |

`ordersStore` трактует ответы `already_*` как обычный успех (тот же патч статуса); на экране заказа
показывается сообщение сервера («Заказ уже у вас» / «Заказ уже доставлен»).

Дополнительно service worker (`src/sw.ts`) повторяет `POST /courier/orders/:id/(take|deliver)` через
Workbox Background Sync — благодаря идемпотентности сервера двойной повтор безопасен.
