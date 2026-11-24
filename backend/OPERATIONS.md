# Backend: запуск и production hardening

Актуально на 2026-11-24. Документ предназначен для разработчика и DevOps.
Контракты frontend находятся в `API_REFERENCE.md`; здесь описан безопасный
запуск приложения и известные ограничения перед production.

## Проверки при старте

`ConfigModule` валидирует окружение до запуска HTTP-сервера. В любом окружении
обязательны PostgreSQL `DATABASE_URL`, `JWT_ACCESS_SECRET` и
`JWT_REFRESH_SECRET`; числовые лимиты, TTL и boolean-переменные должны иметь
допустимый формат.

При `NODE_ENV=production` приложение не запустится, если:

- `CORS_ORIGIN` не содержит явный comma-separated allowlist;
- отсутствует корректный `REDIS_URL` для общих счётчиков запросов;
- JWT secrets короче 32 символов, совпадают или похожи на placeholder;
- не указан `TRUST_PROXY_HOPS` (`0` без proxy, `1` для одного доверенного Nginx);
- используются стандартные credentials MinIO;
- не настроены внутренний и публичный MinIO endpoint, bucket или публичный HTTPS;
- Swagger явно включён, но для него нет отдельного логина и стойкого пароля.

Пример production-переменных без реальных секретов:

```dotenv
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://platform:<secret>@postgres:5432/platform?schema=public
CORS_ORIGIN=https://app.example.ru,https://dashboard.example.ru
TRUST_PROXY_HOPS=1
REDIS_URL=rediss://:<password>@redis.internal:6379/0
REDIS_RATE_LIMIT_PREFIX=platform-production

JWT_ACCESS_SECRET=<independent-random-secret-at-least-32-chars>
JWT_REFRESH_SECRET=<another-independent-random-secret-at-least-32-chars>
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=7d

MINIO_ENDPOINT=minio.internal
MINIO_PORT=9000
MINIO_USE_SSL=false
MINIO_PUBLIC_ENDPOINT=files.example.ru
MINIO_PUBLIC_PORT=443
MINIO_PUBLIC_USE_SSL=true
MINIO_ACCESS_KEY=<non-default-service-account>
MINIO_SECRET_KEY=<random-secret>
MINIO_BUCKET=platform-uploads
MINIO_REGION=us-east-1

SWAGGER_ENABLED=false
```

Секреты нельзя коммитить в Git или передавать frontend. Их следует хранить в
secret manager/CI secrets. `.env.example` содержит только безопасные примеры.

## Порядок deployment

1. Создать backup PostgreSQL и проверить доступность MinIO.
2. Собрать неизменяемый Docker image из конкретного commit SHA.
3. Выполнить `npx prisma migrate deploy` отдельным release job из checkout
   с установленными dev-зависимостями или из Docker target `build`.
   Runtime-образ `production` содержит приложение и его рабочие зависимости.
4. Запустить backend с production env. Не выполнять `prisma migrate dev`.
5. Дождаться `GET /health/ready = 200`, затем направить трафик.
6. Выполнить smoke-проверки login, refresh, чтения профиля и presigned download.

Demo seeder намеренно завершается ошибкой в production. Реального первого
суперадминистратора создают интерактивной командой:

```bash
npm run superadmin:create
```

Команда не должна попадать в автоматический startup контейнера.

## Probes и логирование

- `GET /health` — liveness процесса, не проверяет БД.
- `GET /health/ready` проверяет `SELECT 1` в PostgreSQL и доступность Redis,
  если задан `REDIS_URL`. При отказе зависимости возвращается `503`.
- каждый HTTP-ответ получает `x-request-id`;
- завершённые запросы логируются JSON-строкой с method, path, status,
  duration, user/tenant и request ID; query и body в лог не записываются;
- непредвиденная `5xx` логируется сервером, но внутренний stack не возвращается
  клиенту.

Reverse proxy должен передавать/генерировать `x-request-id`, ограничивать размер
тела, включать HTTPS и проксировать только ожидаемые host. `TRUST_PROXY_HOPS`
обязан точно совпадать с количеством доверенных proxy; завышать его нельзя,
иначе клиент сможет подменять IP для логов/rate limit.

## CORS, cookies и поддомены

В allowlist перечисляются только frontend origins, без path:

```dotenv
CORS_ORIGIN=https://app.example.ru,https://dashboard.example.ru
```

Это не означает, что проект ждёт выбора домена для разработки: localhost уже
разрешён в development. Fail-closed правило применяется только при
`NODE_ENV=production`.

Refresh cookie — `HttpOnly`, `SameSite=Strict`, а в production также `Secure`.
Поддомены одного registrable domain (`app.example.ru` и
`dashboard.example.ru`) являются same-site, но frontend всё равно обязан
отправлять запросы с credentials. Если API когда-либо переедет на другой site,
cookie/CORS/CSRF-модель нужно пересмотреть до deployment.

## Swagger и API-контракт

В development Swagger доступен на `/docs`, OpenAPI JSON — на `/docs-json`.
В production Swagger выключен по умолчанию. При осознанном включении нужны
`SWAGGER_USERNAME` и случайный `SWAGGER_PASSWORD` длиной от 32 символов;
оба URL защищаются HTTP Basic Auth.

Канонический описательный контракт — `API_REFERENCE.md`, быстрый индекс —
`API_ROUTE_MATRIX.md`. Unit-тест сравнивает оба файла с OpenAPI и блокирует CI,
если новый controller route не задокументирован.

## Rate limit

Базовый предел составляет 100 запросов в минуту на IP и маршрут. Для входа
и загрузок действуют более строгие значения из `API_REFERENCE.md`. Все экземпляры
одной среды должны использовать один Redis и один префикс. Для другой среды
используйте другой префикс. В локальном Compose Redis доступен внутри сети
контейнеров. Для production настройте отдельный защищённый endpoint.

При отказе Redis лимитируемые маршруты отвечают `503`, а клиент Redis
переподключается автоматически. Readiness также вернёт `503`, пока зависимость
недоступна. Liveness продолжает проверять HTTP-процесс. При разработке с
пустым `REDIS_URL` применяется встроенное хранилище Nest.

В Redis записываются только краткоживущие счётчики запросов. Кэширование данных
и распределение фоновых задач рассматриваются отдельно после замеров.

Авторизация, права и tenant isolation никогда не должны зависеть только от
кэша. Redis outage не должен выдавать доступ к данным.

## PostgreSQL backup и восстановление

Перед первым production deployment необходимо автоматизировать ежедневный
backup и регулярную проверку восстановления. Базовый пример:

```bash
pg_dump --format=custom --no-owner --file=platform.dump "$DATABASE_URL"
createdb platform_restore_test
pg_restore --clean --if-exists --no-owner --dbname=platform_restore_test platform.dump
```

Команды и credentials адаптируются под провайдера. Backup хранится шифрованно,
вне основного сервера, с retention и мониторингом неуспешных запусков. Наличие
файла backup без тестового restore не считается проверенной стратегией.

## MinIO и workers

Bucket приватный. Backend выдаёт короткоживущие presigned URL только после
проверки роли, tenant и ownership. Upload проверяется по размеру, расширению,
MIME и magic bytes. Удаление объекта выполняет cleanup worker после grace
period и повторной проверки ссылок в БД.

Backend обращается к MinIO по S3 API. Если у MinIO настроен регион,
задайте то же значение в `MINIO_REGION`. Для миграции SDK переносить файлы
не требуется, поскольку bucket и пути объектов сохраняются.

Для MinIO нужны отдельные backup/versioning/lifecycle правила инфраструктуры.
PostgreSQL backup не содержит сами бинарные объекты. Восстановление согласованной
системы требует и БД, и object storage.

Material-release и file-cleanup workers допускают повторный запуск операций.
До нескольких replicas нужно отдельно проверить блокировки/claim-механику и
наблюдаемость очереди; Redis locks рассматриваются на следующем этапе.

## Release checklist

Перед production обязательны:

- зелёные lint, build, unit, migrations+seed в test и E2E;
- `npm audit --omit=dev` без принятого необработанного high/critical риска;
- production secrets, HTTPS, CORS allowlist и точный trust proxy;
- PostgreSQL и MinIO backup с тестовым восстановлением;
- проверка общего rate limit с двух экземпляров и сценария отказа Redis;
- мониторинг `health/ready`, 5xx, latency, места в БД/MinIO и ошибок workers;
- проверка dependency updates и security advisories;
- sanitizing Markdown на frontend даже при серверной блокировке raw HTML;
- отдельное решение по tenant discovery для публичной регистрации.

Желательные усиления перед публичным интернетом: MFA для admin/superadmin,
централизованный аудит входов, malware scanning загружаемых файлов и
периодическая reconciliation-задача PostgreSQL ↔ MinIO.
