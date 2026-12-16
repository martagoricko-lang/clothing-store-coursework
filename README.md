# Курсова робота — Інтернет-магазин одягу

# Інтернет-магазин одягу

## Опис проєкту

Цей проєкт — частина інформаційної системи інтернет-магазину одягу. Застосунок забезпечує взаємодію з базою даних PostgreSQL через REST API.

Основна мета — реалізувати роботу з каталогом товарів, покупцями, замовленнями, оплатами та аналітичними даними.

## Використані технології

- Node.js — середовище виконання JavaScript.
- Express — створення REST API.
- PostgreSQL — реляційна база даних.
- Knex.js — побудова SQL-запитів і керування міграціями.
- Docker та Docker Compose — запуск застосунку й бази даних у контейнерах.
- Supertest і Node.js Test Runner — автоматизоване тестування API.

## Структура проєкту

clothing-store-coursework/
│
├── backend/
│   ├── config/
│   │   └── database.js
│   ├── controllers/
│   │   ├── analyticsController.js
│   │   ├── customerController.js
│   │   ├── metaController.js
│   │   ├── orderController.js
│   │   └── productController.js
│   ├── migrations/
│   ├── repositories/
│   │   ├── analyticsRepository.js
│   │   ├── customerRepository.js
│   │   ├── metaRepository.js
│   │   ├── orderRepository.js
│   │   └── productRepository.js
│   ├── routes/
│   │   ├── analyticsRoutes.js
│   │   ├── customerRoutes.js
│   │   ├── metaRoutes.js
│   │   ├── orderRoutes.js
│   │   └── productRoutes.js
│   ├── services/
│   │   ├── customerService.js
│   │   ├── orderService.js
│   │   └── productService.js
│   ├── tests/
│   ├── app.js
│   └── ...
│
├── frontend/
├── README.md
└── ...

Маршрути API реалізовані в backend/app.js.

## Вимоги

Для локального запуску потрібні:

- Node.js;
- npm;
- PostgreSQL.

Для запуску через Docker додатково потрібен Docker Desktop із Docker Compose.

## Налаштування

1. Клонувати репозиторій:

git clone https://github.com/martagoricko-lang/clothing-store-coursework.git
cd clothing-store-coursework


2. Перейти до папки backend:

cd backend


3. Встановити залежності:

npm install


4. Створити файл .env у папці backend:

DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=your_password
DB_NAME=Clothing_store_db
DB_TEST_NAME=clothing_store_db_test
PORT=5001


Замість your_password потрібно вказати пароль користувача PostgreSQL.

5. Створити основну базу даних і тестову базу даних PostgreSQL. Основна база повинна містити структуру з database/schema.sql, а тестова — бути підготовлена з необхідними для тестів даними.

## Міграції

Міграції використовуються для керування змінами структури бази даних.

Для застосування міграцій:

npx knex migrate:latest --env development


Для перегляду стану міграцій:

npx knex migrate:status --env development


Файли міграцій зберігаються в backend/migrations.

## Запуск сервера

Із папки backend:

npm start


Сервер буде доступний за адресою:

http://localhost:5001


Для запуску в режимі розробки:

npm run dev


## Запуск через Docker

Із кореневої папки проєкту:

docker compose --env-file ./backend/.env up --build


Docker Compose запускає PostgreSQL і backend. Під час запуску backend автоматично застосовує міграції.

- PostgreSQL доступний на порту 5433 хост-машини.
- REST API доступний на порту 5001.

Для запуску контейнерів у фоновому режимі:

docker compose --env-file ./backend/.env up -d --build


Для зупинки контейнерів:

docker compose --env-file ./backend/.env down


## API

Основні маршрути:

| Метод | Маршрут | Призначення |
|---|---|---|
| GET | /api/products | Отримання каталогу товарів |
| GET | /api/orders | Отримання замовлень |
| GET | /api/meta | Отримання довідкових даних |
| POST | /api/orders | Створення замовлення |
| PATCH | /api/orders/:id/status | Зміна статусу замовлення |
| DELETE | /api/orders/:id | Видалення скасованого замовлення |
| DELETE | /api/customers/:id | М'яке видалення покупця |
| GET | /api/analytics | Отримання аналітичних даних |

### Приклад створення замовлення

Запит POST /api/orders:

{
  "customer_id": 1,
  "payment_method": "Credit Card",
  "items": [
    {
      "product_item_id": 1,
      "quantity": 2
    }
  ]
}


Під час оформлення замовлення перевіряється наявність товару та його кількість на складі. Операція виконується в межах транзакції, а залишок товару зменшується.

У разі скасування замовлення кількість товару повертається на склад.

## Тестування

Для запуску автоматизованих тестів із папки backend:

npm test


Тести перевіряють роботу:

- каталогу товарів;
- довідкових даних;
- замовлень;
- покупців;
- аналітики.

Для тестування використовується окрема база даних, назва якої задається через DB_TEST_NAME. Тестова база повинна бути підготовлена перед запуском тестів.

## База даних

Основні сутності:

- Category — категорії товарів;
- Product — товари;
- ProductItem — варіанти товарів (розмір, колір, залишок);
- Customer — покупці;
- Order — замовлення;
- OrderItem — позиції замовлення;
- Payment — оплати;
- Review - відкуки покупців.

Структура бази даних зберігається у файлі database/schema.sql.

## Автори

Командний курсовий проєкт:

- Тетяна
- Анна
- Марта