# Інтернет-магазин одягу



## Опис проєкту



Цей проєкт — серверна частина інформаційної системи інтернет-магазину одягу. Застосунок забезпечує взаємодію з базою даних PostgreSQL через REST API.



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

├── backend/

│   ├── config/

│   ├── migrations/

│   ├── routes/

│   ├── tests/

│   ├── app.js

│   ├── index.js

│   ├── knexfile.js

│   ├── package.json

│   └── Dockerfile

├── database/

│   ├── schema.sql

│   └── README.md

├── frontend/

├── docker-compose.yml

├── .gitignore

└── README.md





## Вимоги



Для локального запуску потрібні:



- Node.js і npm;

- PostgreSQL;

- Docker Desktop (для запуску через Docker).



## Налаштування



1\. Клонувати репозиторій:



git clone https://github.com/martagoricko-lang/clothing-store-coursework.git

cd clothing-store-coursework





2\. Перейти до папки backend:



cd backend





3\. Встановити залежності:



npm install





4\. Створити файл .env у папці backend:



DB\_HOST=localhost

DB\_PORT=5432

DB\_USER=postgres

DB\_PASSWORD=your\_password

DB\_NAME=Clothing\_store\_db

DB\_TEST\_NAME=clothing\_store\_db\_test

PORT=5001





Замість your\_password потрібно вказати пароль користувача PostgreSQL.



5\. Переконатися, що основна база даних створена та містить структуру з database/schema.sql.



## Міграції



Для застосування міграцій:



npx knex migrate:latest --env development





Для перегляду стану міграцій:



npx knex migrate:status --env development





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





Docker Compose запускає PostgreSQL і backend.



- PostgreSQL доступний на порту 5433 хост-машини.

- REST API доступний на порту 5001.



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

&#x20; "customer\_id": 1,

&#x20; "payment\_method": "Credit Card",

&#x20; "items": \[

&#x20;   {

&#x20;     "product\_item\_id": 1,

&#x20;     "quantity": 2

&#x20;   }

&#x20; ]

}





## Тестування



Для запуску автоматизованих тестів із папки backend:



npm test





Тести перевіряють роботу каталогу товарів, довідкових даних, замовлень, покупців та аналітики.



Для тестування використовується окрема база даних, назва якої задається через DB\_TEST\_NAME.



## База даних



Основні сутності:



- Category — категорії товарів;

- Product — товари;

- ProductItem — варіанти товарів (розмір, колір, залишок);

- Customer — покупці;

- Order — замовлення;

- OrderItem — позиції замовлення;

- Payment — оплати.



Структура бази даних зберігається у файлі database/schema.sql.



## Автори



Командний курсовий проєкт:



- Тетяна

- Анна

- Марта

