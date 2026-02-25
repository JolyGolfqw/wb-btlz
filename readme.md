# Шаблон для выполнения тестового задания

## Описание
Сервис выполняет две регулярные задачи:
- Получение тарифов WB (endpoint `tariffs/box`) и сохранение в PostgreSQL с разрезом по дням.
- Обновление актуальных тарифов в Google-таблицах (лист `stocks_coefs`).

Проект запускается одной командой `docker compose up` и работает в контейнерах.
Образы Node и Postgres берутся из `public.ecr.aws` mirror, чтобы запуск не зависел от авторизации Docker Hub.

## Архитектура данных
Таблица `tariffs_box_daily` хранит данные за каждый день. В течение дня данные обновляются по ключу `(day_date, warehouse_key)`.
- `day_date` — дата в зоне `APP_TIMEZONE`.
- `warehouse_key` — `warehouseId` (если доступен) или имя склада.
- `coef_value` — значение коэффициента для сортировки в Google-таблице.
- `payload` — полный JSON ответа по складу.

## Подготовка окружения
1) Опционально создать `.env` на основе `example.env` и заполнить значения:
- `WB_API_TOKEN`
- `GOOGLE_SERVICE_ACCOUNT_JSON`
- `GOOGLE_SHEETS_IDS` (список ID таблиц через запятую)

2) В Google Sheets должны существовать таблицы с листом `stocks_coefs`.

### Google Service Account
Поддерживаются два варианта:
- JSON целиком в `GOOGLE_SERVICE_ACCOUNT_JSON`
- Base64 JSON в `GOOGLE_SERVICE_ACCOUNT_JSON`

## Запуск
```bash
docker compose up --build
```

Без `.env` сервис тоже стартует за счет дефолтов в `compose.yaml`, но для реальной работы интеграций нужно передать валидные `WB_API_TOKEN` и Google credentials.

После старта приложение:
- выполняет миграции и сиды;
- запускает планировщик задач;
- поднимает HTTP сервер (по умолчанию `:5000`).

Проверка статуса:
```bash
curl http://localhost:5000/health
```

## Планировщик
- `FETCH_CRON` (по умолчанию `0 * * * *`) — загрузка тарифов WB.
- `SHEETS_CRON` (по умолчанию `10 * * * *`) — обновление Google Sheets.

## Google Sheets
Данные сортируются по возрастанию `coef_value`. Поле коэффициента выбирается по `GOOGLE_SHEETS_COEF_FIELD`.
Если поле не найдено, используется первое поле, содержащее `coef`.

Тестовая таблица:
- https://docs.google.com/spreadsheets/d/1FpnT1__xyJhsDhnTYjdWCeLqYYUQ4m33rxHnONiMo4s/edit?usp=sharing

Для записи из приложения сервис-аккаунту нужно выдать доступ `Editor` к этой таблице.

## Полезные команды
Запуск базы отдельно:
```bash
docker compose up -d --build postgres
```

Выполнить миграции локально:
```bash
npm run knex:dev migrate latest
```

## Примечания
- В репозитории отсутствуют чувствительные данные.
- Для продакшн сборки используется `npm run build`.
