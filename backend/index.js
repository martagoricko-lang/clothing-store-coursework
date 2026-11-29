const express = require("express");
const cors = require("cors");
const pool = require("./db");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

// =========================================================
// 1. ПРОСТІ SELECT-ЗАПИТИ (Каталог з фільтрацією, пошуком, пагінацією)
// =========================================================
app.get("/api/products", async (req, res) => {
  try {
    const { category, search, limit = 20, offset = 0 } = req.query;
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
            ) ORDER BY pi.product_item_id
          ) FILTER (WHERE pi.product_item_id IS NOT NULL), '[]'
        ) AS items
      FROM product p
      JOIN category c ON p.category_id = c.category_id
      LEFT JOIN product_item pi ON p.product_id = pi.product_id
      WHERE 1=1
    `;
    const params = [];

    if (category) {
      params.push(category);
      query += ` AND c.category_id = $${params.length}`;
    }
    if (search) {
      params.push(`%${search}%`);
      query += ` AND p.product_name ILIKE $${params.length}`;
    }

    query += ` GROUP BY p.product_id, c.category_id, c.category_name ORDER BY p.product_id ASC`;
    params.push(limit, offset);
    query += ` LIMIT $${params.length - 1} OFFSET $${params.length}`;

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Помилка завантаження каталогу" });
  }
});

// Отримати всі категорії та активних клієнтів (фільтрація Soft Delete)
app.get("/api/meta", async (req, res) => {
  try {
    const categories = await pool.query(
      "SELECT * FROM category ORDER BY category_id",
    );
    const customers = await pool.query(
      "SELECT customer_id, first_name, last_name, email FROM customer WHERE deleted_at IS NULL ORDER BY customer_id",
    );
    res.json({ categories: categories.rows, customers: customers.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Отримати список усіх замовлень із деталями
app.get("/api/orders", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        o.order_id,
        o.order_date,
        o.order_price,
        o.order_status,
        c.first_name || ' ' || c.last_name AS customer_name,
        COALESCE(pay.payment_method::text, 'Не оплачено') AS payment_method
      FROM "order" o
      JOIN customer c ON o.customer_id = c.customer_id
      LEFT JOIN payment pay ON o.order_id = pay.order_id
      ORDER BY o.order_id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// =========================================================
// 2. КОМПЛЕКСНЕ СТВОРЕННЯ (Транзакція + FOR UPDATE + ROLLBACK)
// =========================================================
app.post("/api/orders", async (req, res) => {
  const client = await pool.connect();
  try {
    const { customer_id, payment_method, items } = req.body;
    // items: [{ product_item_id, quantity }]

    if (!customer_id || !items || items.length === 0) {
      return res
        .status(400)
        .json({ error: "Не вказано клієнта або товари в кошику" });
    }

    await client.query("BEGIN");

    let totalOrderPrice = 0;
    const preparedItems = [];

    for (const item of items) {
      // Песимістичне блокування рядка FOR UPDATE для захисту від race conditions
      const stockRes = await client.query(
        `SELECT pi.product_item_stock_quantity, p.product_price, p.product_name
         FROM product_item pi
         JOIN product p ON pi.product_id = p.product_id
         WHERE pi.product_item_id = $1 FOR UPDATE`,
        [item.product_item_id],
      );

      if (stockRes.rows.length === 0) {
        throw new Error(
          `Варіант товару ID ${item.product_item_id} не знайдено`,
        );
      }

      const { product_item_stock_quantity, product_price, product_name } =
        stockRes.rows[0];

      if (product_item_stock_quantity < item.quantity) {
        throw new Error(
          `Недостатньо товару "${product_name}" на складі (доступно: ${product_item_stock_quantity})`,
        );
      }

      const unitPrice = parseFloat(product_price);
      totalOrderPrice += unitPrice * item.quantity;
      preparedItems.push({ ...item, unitPrice });

      // Списання зі складу
      await client.query(
        "UPDATE product_item SET product_item_stock_quantity = product_item_stock_quantity - $1 WHERE product_item_id = $2",
        [item.quantity, item.product_item_id],
      );
    }

    // Створення замовлення
    const orderRes = await client.query(
      `INSERT INTO "order" (customer_id, order_price, order_status)
       VALUES ($1, $2, 'Processing') RETURNING *`,
      [customer_id, totalOrderPrice],
    );
    const newOrder = orderRes.rows[0];

    // Додавання позицій у чек
    for (const item of preparedItems) {
      await client.query(
        `INSERT INTO order_item (order_id, product_item_id, order_item_quantity, order_item_unit_price)
         VALUES ($1, $2, $3, $4)`,
        [
          newOrder.order_id,
          item.product_item_id,
          item.quantity,
          item.unitPrice,
        ],
      );
    }

    // Створення запису про оплату
    if (payment_method) {
      await client.query(
        `INSERT INTO payment (order_id, payment_amount, payment_method)
         VALUES ($1, $2, $3)`,
        [newOrder.order_id, totalOrderPrice, payment_method],
      );
    }

    await client.query("COMMIT");
    res
      .status(201)
      .json({ message: "Замовлення успішно оформлено!", order: newOrder });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Rollback транзакції:", err.message);
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

// =========================================================
// 3. ОНОВЛЕННЯ СУТНОСТІ (Зміна статусу замовлення з перевіркою стану)
// =========================================================
app.patch("/api/orders/:id/status", async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const current = await pool.query(
      'SELECT order_status FROM "order" WHERE order_id = $1',
      [id],
    );
    if (current.rows.length === 0) {
      return res.status(404).json({ error: "Замовлення не знайдено" });
    }
    if (current.rows[0].order_status === "Delivered") {
      return res
        .status(400)
        .json({
          error: "Неможливо змінити статус уже доставленого замовлення",
        });
    }

    const updated = await pool.query(
      'UPDATE "order" SET order_status = $1 WHERE order_id = $2 RETURNING *',
      [status, id],
    );
    res.json(updated.rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// =========================================================
// 4. ВИДАЛЕННЯ (Hard Delete замовлення та Soft Delete клієнта)
// =========================================================
// Hard delete: фізичне видалення скасованого замовлення (спрацьовує CASCADE)
app.delete("/api/orders/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `DELETE FROM "order" WHERE order_id = $1 AND order_status = 'Cancelled' RETURNING *`,
      [id],
    );
    if (result.rows.length === 0) {
      return res
        .status(400)
        .json({
          error: "Видалити можна лише замовлення зі статусом Cancelled",
        });
    }
    res.json({ message: `Замовлення #${id} остаточно видалено з БД` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Soft delete: м'яке видалення клієнта без втрати історії його покупок
app.delete("/api/customers/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      "UPDATE customer SET deleted_at = NOW() WHERE customer_id = $1 AND deleted_at IS NULL RETURNING *",
      [id],
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Активного клієнта не знайдено" });
    }
    res.json({ message: `Клієнта ID ${id} деактивовано (Soft Delete)` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// =========================================================
// 5. СКЛАДНІ АНАЛІТИЧНІ ЗАПИТИ (CTE + Віконні функції + HAVING)
// =========================================================
app.get("/api/analytics", async (req, res) => {
  try {
    // Запит 1: Топ-товари за виручкою у кожній категорії (CTE + ROW_NUMBER)
    const topProducts = await pool.query(`
      WITH ProductSales AS (
        SELECT 
          p.product_id,
          p.product_name,
          c.category_name,
          COALESCE(SUM(oi.order_item_quantity * oi.order_item_unit_price), 0) AS total_revenue,
          COALESCE(SUM(oi.order_item_quantity), 0) AS units_sold,
          ROW_NUMBER() OVER (
            PARTITION BY c.category_id 
            ORDER BY COALESCE(SUM(oi.order_item_quantity * oi.order_item_unit_price), 0) DESC
          ) AS rank_in_category
        FROM product p
        JOIN category c ON p.category_id = c.category_id
        LEFT JOIN product_item pi ON p.product_id = pi.product_id
        LEFT JOIN order_item oi ON pi.product_item_id = oi.product_item_id
        GROUP BY p.product_id, p.product_name, c.category_id, c.category_name
      )
      SELECT * FROM ProductSales WHERE rank_in_category <= 3
    `);

    // Запит 2: Сегментація клієнтів за сумою витрат (GROUP BY + HAVING + CASE)
    const customerTiers = await pool.query(`
      SELECT 
        c.customer_id,
        c.first_name || ' ' || c.last_name AS customer_name,
        COUNT(DISTINCT o.order_id) AS orders_count,
        COALESCE(SUM(o.order_price), 0) AS total_spent,
        ROUND(COALESCE(AVG(o.order_price), 0), 2) AS avg_check,
        CASE 
          WHEN COALESCE(SUM(o.order_price), 0) >= 2000 THEN 'VIP'
          WHEN COALESCE(SUM(o.order_price), 0) >= 1000 THEN 'Regular'
          ELSE 'Occasional'
        END AS customer_tier
      FROM customer c
      LEFT JOIN "order" o ON c.customer_id = o.customer_id AND o.order_status != 'Cancelled'
      WHERE c.deleted_at IS NULL
      GROUP BY c.customer_id, c.first_name, c.last_name
      HAVING COUNT(o.order_id) >= 0
      ORDER BY total_spent DESC
    `);

    res.json({
      topProducts: topProducts.rows,
      customerTiers: customerTiers.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5001;
app.listen(PORT, () => {
  console.log(`Сервер запущено на http://localhost:${PORT}`);
});
