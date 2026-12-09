const express = require("express");
const cors = require("cors");
const pool = require("./db");
require("dotenv").config();

const app = express();

app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5001;

// Допустимі статуси замовлення з PostgreSQL ENUM
const ORDER_STATUSES = [
  "Pending",
  "Processing",
  "Shipped",
  "Delivered",
  "Cancelled",
  "Returned",
];

// Допустимі способи оплати з PostgreSQL ENUM
const PAYMENT_METHODS = [
  "Apple Pay",
  "Credit Card",
  "Cash on Delivery",
];

// =========================================================
// ДОПОМІЖНА ФУНКЦІЯ
// Отримання повної інформації про замовлення
// =========================================================

async function getOrderById(orderId) {
  const result = await pool.query(
    `
    SELECT
      o.order_id,
      o.customer_id,
      o.order_date,
      o.order_status,

      c.first_name || ' ' || c.last_name AS customer_name,

      COALESCE(
        (
          SELECT SUM(
            oi.order_item_quantity * oi.order_item_unit_price
          )
          FROM order_item oi
          WHERE oi.order_id = o.order_id
        ),
        0
      ) AS total_price,

      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'order_item_id', oi.order_item_id,
              'product_item_id', pi.product_item_id,
              'product_name', p.product_name,
              'size', pi.product_item_size,
              'color', pi.product_item_color,
              'quantity', oi.order_item_quantity,
              'unit_price', oi.order_item_unit_price
            )
            ORDER BY oi.order_item_id
          )
          FROM order_item oi
          JOIN product_item pi
            ON oi.product_item_id = pi.product_item_id
          JOIN product p
            ON pi.product_id = p.product_id
          WHERE oi.order_id = o.order_id
        ),
        '[]'::json
      ) AS items,

      (
        SELECT json_build_object(
          'payment_id', pay.payment_id,
          'payment_amount', pay.payment_amount,
          'payment_method', pay.payment_method
        )
        FROM payment pay
        WHERE pay.order_id = o.order_id
      ) AS payment

    FROM "order" o
    JOIN customer c ON o.customer_id = c.customer_id
    WHERE o.order_id = $1
    `,
    [orderId],
  );

  return result.rows[0];
}

// =========================================================
// 1. ПРОСТІ SELECT-ЗАПИТИ
// Каталог товарів із фільтрацією, пошуком та пагінацією
// =========================================================

app.get("/api/products", async (req, res) => {
  try {
    const { category, search } = req.query;

    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || 20, 1),
      100,
    );

    const offset = Math.max(
      parseInt(req.query.offset, 10) || 0,
      0,
    );

    let query = `
      SELECT
        p.product_id,
        p.product_name,
        p.product_description,
        p.product_price,
        c.category_id,
        c.category_name,

        COALESCE(
          json_agg(
            json_build_object(
              'product_item_id', pi.product_item_id,
              'size', pi.product_item_size,
              'color', pi.product_item_color,
              'stock', pi.product_item_stock_quantity
            )
            ORDER BY pi.product_item_id
          ) FILTER (WHERE pi.product_item_id IS NOT NULL),
          '[]'
        ) AS items

      FROM product p
      JOIN category c ON p.category_id = c.category_id
      LEFT JOIN product_item pi ON p.product_id = pi.product_id

      WHERE 1 = 1
    `;

    const params = [];

    if (category) {
      const categoryId = Number(category);

      if (!Number.isInteger(categoryId) || categoryId <= 0) {
        return res.status(400).json({
          error: "Некоректний ID категорії",
        });
      }

      params.push(categoryId);
      query += ` AND c.category_id = $${params.length}`;
    }

    if (search) {
      params.push(`%${search}%`);
      query += ` AND p.product_name ILIKE $${params.length}`;
    }

    query += `
      GROUP BY
        p.product_id,
        c.category_id,
        c.category_name

      ORDER BY p.product_id ASC
    `;

    params.push(limit, offset);

    query += `
      LIMIT $${params.length - 1}
      OFFSET $${params.length}
    `;

    const result = await pool.query(query, params);

    res.json(result.rows);
  } catch (err) {
    console.error("Помилка каталогу:", err.message);

    res.status(500).json({
      error: "Помилка завантаження каталогу",
    });
  }
});

// =========================================================
// Отримання списку замовлень
// =========================================================

app.get("/api/orders", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        o.order_id,
        o.customer_id,
        o.order_date,
        o.order_status,

        c.first_name || ' ' || c.last_name AS customer_name,

        COALESCE(
          (
            SELECT SUM(
              oi.order_item_quantity * oi.order_item_unit_price
            )
            FROM order_item oi
            WHERE oi.order_id = o.order_id
          ),
          0
        ) AS total_price,

        COALESCE(
          (
            SELECT pay.payment_method::text
            FROM payment pay
            WHERE pay.order_id = o.order_id
          ),
          'Не оплачено'
        ) AS payment_method

      FROM "order" o
      JOIN customer c ON o.customer_id = c.customer_id

      ORDER BY o.order_id DESC
    `);

    res.json(result.rows);
  } catch (err) {
    console.error("Помилка отримання замовлень:", err.message);

    res.status(500).json({
      error: "Помилка отримання замовлень",
    });
  }
});

// =========================================================
// Отримання категорій та активних клієнтів
// =========================================================

app.get("/api/meta", async (req, res) => {
  try {
    const categories = await pool.query(`
      SELECT *
      FROM category
      ORDER BY category_id
    `);

    const customers = await pool.query(`
      SELECT
        customer_id,
        first_name,
        last_name,
        email
      FROM customer
      WHERE deleted_at IS NULL
      ORDER BY customer_id
    `);

    res.json({
      categories: categories.rows,
      customers: customers.rows,
    });
  } catch (err) {
    console.error("Помилка отримання довідкових даних:", err.message);

    res.status(500).json({
      error: "Помилка отримання категорій та клієнтів",
    });
  }
});

// =========================================================
// 2. КОМПЛЕКСНЕ СТВОРЕННЯ ЗАМОВЛЕННЯ
// Транзакція + FOR UPDATE + ROLLBACK
// =========================================================

app.post("/api/orders", async (req, res) => {
  let client;
  let transactionStarted = false;

  try {
    client = await pool.connect();

    const { customer_id, payment_method, items } = req.body;

    // Перевірка клієнта та кошика
    if (
      !Number.isInteger(Number(customer_id)) ||
      Number(customer_id) <= 0 ||
      !Array.isArray(items) ||
      items.length === 0
    ) {
      return res.status(400).json({
        error: "Не вказано коректного клієнта або товари в кошику",
      });
    }

    // Перевірка способу оплати
    if (
      payment_method &&
      !PAYMENT_METHODS.includes(payment_method)
    ) {
      return res.status(400).json({
        error: "Некоректний спосіб оплати",
      });
    }

    // Перевірка товарів
    const usedProductItems = new Set();

    for (const item of items) {
      if (
        !Number.isInteger(Number(item.product_item_id)) ||
        Number(item.product_item_id) <= 0 ||
        !Number.isInteger(Number(item.quantity)) ||
        Number(item.quantity) <= 0
      ) {
        return res.status(400).json({
          error: "Некоректний ID товару або його кількість",
        });
      }

      if (usedProductItems.has(Number(item.product_item_id))) {
        return res.status(400).json({
          error: "Один і той самий варіант товару не можна додавати двічі",
        });
      }

      usedProductItems.add(Number(item.product_item_id));
    }

    await client.query("BEGIN");
    transactionStarted = true;

    // Перевірка існування та активності клієнта
    const customerResult = await client.query(
      `
      SELECT customer_id
      FROM customer
      WHERE customer_id = $1
        AND deleted_at IS NULL
      `,
      [customer_id],
    );

    if (customerResult.rows.length === 0) {
      throw new Error("Активного клієнта не знайдено");
    }

    let totalOrderPrice = 0;
    const preparedItems = [];

    // Перевірка товарів та списання зі складу
    for (const item of items) {
      const stockResult = await client.query(
        `
        SELECT
          pi.product_item_stock_quantity,
          p.product_price,
          p.product_name

        FROM product_item pi
        JOIN product p ON pi.product_id = p.product_id

        WHERE pi.product_item_id = $1

        FOR UPDATE OF pi
        `,
        [item.product_item_id],
      );

      if (stockResult.rows.length === 0) {
        throw new Error(
          `Варіант товару ID ${item.product_item_id} не знайдено`,
        );
      }

      const {
        product_item_stock_quantity,
        product_price,
        product_name,
      } = stockResult.rows[0];

      if (Number(product_item_stock_quantity) < item.quantity) {
        throw new Error(
          `Недостатньо товару "${product_name}" на складі. Доступно: ${product_item_stock_quantity}`,
        );
      }

      // Розрахунок вартості в копійках для уникнення похибок
      const unitPriceInCents = Math.round(
        Number(product_price) * 100,
      );

      if (!Number.isFinite(unitPriceInCents) || unitPriceInCents < 0) {
        throw new Error(
          `Некоректна ціна товару "${product_name}"`,
        );
      }

      totalOrderPrice += unitPriceInCents * item.quantity;

      preparedItems.push({
        product_item_id: Number(item.product_item_id),
        quantity: Number(item.quantity),
        unitPrice: (unitPriceInCents / 100).toFixed(2),
      });

      // Списання кількості товару зі складу
      await client.query(
        `
        UPDATE product_item
        SET product_item_stock_quantity =
          product_item_stock_quantity - $1
        WHERE product_item_id = $2
        `,
        [item.quantity, item.product_item_id],
      );
    }

    const totalPrice = (totalOrderPrice / 100).toFixed(2);

    // Створення замовлення
    // order_price більше не використовується
    const orderResult = await client.query(
      `
      INSERT INTO "order" (
        customer_id,
        order_status
      )
      VALUES ($1, 'Processing')
      RETURNING *
      `,
      [customer_id],
    );

    const newOrder = orderResult.rows[0];

    // Додавання товарів до замовлення
    for (const item of preparedItems) {
      await client.query(
        `
        INSERT INTO order_item (
          order_id,
          product_item_id,
          order_item_quantity,
          order_item_unit_price
        )
        VALUES ($1, $2, $3, $4)
        `,
        [
          newOrder.order_id,
          item.product_item_id,
          item.quantity,
          item.unitPrice,
        ],
      );
    }

    // Створення оплати, якщо спосіб оплати вказаний
    if (payment_method) {
      await client.query(
        `
        INSERT INTO payment (
          order_id,
          payment_amount,
          payment_method
        )
        VALUES ($1, $2, $3)
        `,
        [
          newOrder.order_id,
          totalPrice,
          payment_method,
        ],
      );
    }

    await client.query("COMMIT");
    transactionStarted = false;

    // Отримання повної інформації про створене замовлення
    const fullOrder = await getOrderById(newOrder.order_id);

    res.status(201).json({
      message: "Замовлення успішно оформлено!",
      order: fullOrder,
    });
  } catch (err) {
    if (client && transactionStarted) {
      await client.query("ROLLBACK");
    }

    console.error("Помилка створення замовлення:", err.message);

    res.status(400).json({
      error: err.message,
    });
  } finally {
    if (client) {
      client.release();
    }
  }
});

// =========================================================
// 3. ОНОВЛЕННЯ СТАТУСУ ЗАМОВЛЕННЯ
// Транзакція + FOR UPDATE + перевірка стану
// =========================================================

app.patch("/api/orders/:id/status", async (req, res) => {
  let client;
  let transactionStarted = false;

  try {
    const { id } = req.params;
    const { status } = req.body;

    const orderId = Number(id);

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        error: "Некоректний ID замовлення",
      });
    }

    if (!ORDER_STATUSES.includes(status)) {
      return res.status(400).json({
        error: "Некоректний статус замовлення",
      });
    }

    client = await pool.connect();

    await client.query("BEGIN");
    transactionStarted = true;

    // Блокування замовлення на час оновлення
    const current = await client.query(
      `
      SELECT order_status
      FROM "order"
      WHERE order_id = $1
      FOR UPDATE
      `,
      [orderId],
    );

    if (current.rows.length === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        error: "Замовлення не знайдено",
      });
    }

    if (current.rows[0].order_status === "Delivered") {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        error: "Неможливо змінити статус уже доставленого замовлення",
      });
    }

    const updated = await client.query(
      `
      UPDATE "order"
      SET order_status = $1
      WHERE order_id = $2
      RETURNING *
      `,
      [status, orderId],
    );

    await client.query("COMMIT");
    transactionStarted = false;

    res.json(updated.rows[0]);
  } catch (err) {
    if (client && transactionStarted) {
      await client.query("ROLLBACK");
    }

    console.error("Помилка оновлення замовлення:", err.message);

    res.status(400).json({
      error: err.message,
    });
  } finally {
    if (client) {
      client.release();
    }
  }
});

// =========================================================
// 4. ВИДАЛЕННЯ ЗАМОВЛЕННЯ
// Hard Delete скасованого замовлення
// =========================================================

app.delete("/api/orders/:id", async (req, res) => {
  try {
    const orderId = Number(req.params.id);

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        error: "Некоректний ID замовлення",
      });
    }

    const result = await pool.query(
      `
      DELETE FROM "order"
      WHERE order_id = $1
        AND order_status = 'Cancelled'
      RETURNING *
      `,
      [orderId],
    );

    if (result.rows.length === 0) {
      return res.status(400).json({
        error: "Видалити можна лише замовлення зі статусом Cancelled",
      });
    }

    res.json({
      message: `Замовлення #${orderId} остаточно видалено з БД`,
    });
  } catch (err) {
    console.error("Помилка видалення замовлення:", err.message);

    res.status(500).json({
      error: "Помилка видалення замовлення",
    });
  }
});

// =========================================================
// Soft Delete клієнта
// М'яке видалення без втрати історії покупок
// =========================================================

app.delete("/api/customers/:id", async (req, res) => {
  try {
    const customerId = Number(req.params.id);

    if (!Number.isInteger(customerId) || customerId <= 0) {
      return res.status(400).json({
        error: "Некоректний ID клієнта",
      });
    }

    const result = await pool.query(
      `
      UPDATE customer
      SET deleted_at = NOW()
      WHERE customer_id = $1
        AND deleted_at IS NULL
      RETURNING *
      `,
      [customerId],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: "Активного клієнта не знайдено",
      });
    }

    res.json({
      message: `Клієнта ID ${customerId} деактивовано (Soft Delete)`,
    });
  } catch (err) {
    console.error("Помилка видалення клієнта:", err.message);

    res.status(500).json({
      error: "Помилка деактивації клієнта",
    });
  }
});

// =========================================================
// 5. СКЛАДНІ АНАЛІТИЧНІ ЗАПИТИ
// CTE + JOIN + GROUP BY + HAVING + CASE + ROW_NUMBER
// =========================================================

app.get("/api/analytics", async (req, res) => {
  try {
    // -----------------------------------------------------
    // Запит 1. Топ-3 товарів за виручкою у кожній категорії
    // -----------------------------------------------------

    const topProducts = await pool.query(`
      WITH ProductSales AS (
        SELECT
          p.product_id,
          p.product_name,
          c.category_name,

          COALESCE(
            SUM(
              oi.order_item_quantity *
              oi.order_item_unit_price
            ),
            0
          ) AS total_revenue,

          COALESCE(
            SUM(oi.order_item_quantity),
            0
          ) AS units_sold,

          ROW_NUMBER() OVER (
            PARTITION BY c.category_id
            ORDER BY
              COALESCE(
                SUM(
                  oi.order_item_quantity *
                  oi.order_item_unit_price
                ),
                0
              ) DESC,
              p.product_id
          ) AS rank_in_category

        FROM product p
        JOIN category c
          ON p.category_id = c.category_id

        LEFT JOIN product_item pi
          ON p.product_id = pi.product_id

        LEFT JOIN (
          SELECT
            oi.product_item_id,
            oi.order_item_quantity,
            oi.order_item_unit_price

          FROM order_item oi
          JOIN "order" o
            ON oi.order_id = o.order_id

          WHERE o.order_status NOT IN (
            'Cancelled',
            'Returned'
          )
        ) oi
          ON pi.product_item_id = oi.product_item_id

        GROUP BY
          p.product_id,
          p.product_name,
          c.category_id,
          c.category_name
      )

      SELECT *
      FROM ProductSales
      WHERE rank_in_category <= 3
      ORDER BY category_name, rank_in_category
    `);

    // -----------------------------------------------------
    // Запит 2. Сегментація клієнтів за сумою витрат
    // -----------------------------------------------------

    const customerTiers = await pool.query(`
      WITH OrderTotals AS (
        SELECT
          o.order_id,
          o.customer_id,

          SUM(
            oi.order_item_quantity *
            oi.order_item_unit_price
          ) AS total_price

        FROM "order" o

        JOIN order_item oi
          ON o.order_id = oi.order_id

        WHERE o.order_status NOT IN (
          'Cancelled',
          'Returned'
        )

        GROUP BY
          o.order_id,
          o.customer_id
      )

      SELECT
        c.customer_id,

        c.first_name || ' ' || c.last_name AS customer_name,

        COUNT(ot.order_id) AS orders_count,

        COALESCE(
          SUM(ot.total_price),
          0
        ) AS total_spent,

        ROUND(
          COALESCE(AVG(ot.total_price), 0),
          2
        ) AS avg_check,

        CASE
          WHEN COALESCE(SUM(ot.total_price), 0) >= 2000
            THEN 'VIP'

          WHEN COALESCE(SUM(ot.total_price), 0) >= 1000
            THEN 'Regular'

          ELSE 'Occasional'
        END AS customer_tier

      FROM customer c

      LEFT JOIN OrderTotals ot
        ON c.customer_id = ot.customer_id

      WHERE c.deleted_at IS NULL

      GROUP BY
        c.customer_id,
        c.first_name,
        c.last_name

      HAVING COUNT(ot.order_id) >= 1

      ORDER BY total_spent DESC
    `);

    res.json({
      topProducts: topProducts.rows,
      customerTiers: customerTiers.rows,
    });
  } catch (err) {
    console.error("Помилка аналітики:", err.message);

    res.status(500).json({
      error: "Помилка отримання аналітичних даних",
    });
  }
});

// =========================================================
// ЗАПУСК СЕРВЕРА
// =========================================================

app.listen(PORT, () => {
  console.log(`Сервер запущено на http://localhost:${PORT}`);
});
