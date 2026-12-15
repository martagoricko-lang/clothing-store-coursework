const cors = require("cors");
require("dotenv").config();

const express = require("express");
const db = require("./config/database");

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

async function getOrderById(orderId, queryDb = db) {
  const result = await queryDb.raw(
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
    WHERE o.order_id = ?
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

    let query = db("product as p")
      .join("category as c", "p.category_id", "c.category_id")
      .leftJoin("product_item as pi", "p.product_id", "pi.product_id")
      .select(
        "p.product_id",
        "p.product_name",
        "p.product_price",
        "p.is_available",
        "c.category_id",
        "c.category_name",
        db.raw(`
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
        `),
      )
      .groupBy(
        "p.product_id",
        "p.product_name",
        "p.product_price",
        "p.is_available",
        "c.category_id",
        "c.category_name",
      )
      .orderBy("p.product_id", "asc");

    if (category) {
      const categoryId = Number(category);

      if (!Number.isInteger(categoryId) || categoryId <= 0) {
        return res.status(400).json({
          error: "Некоректний ID категорії",
        });
      }

      query = query.where("c.category_id", categoryId);
    }

    if (search) {
      query = query.where(
        "p.product_name",
        "ilike",
        `%${search}%`,
      );
    }

    const products = await query
      .limit(limit)
      .offset(offset);

    res.json(products);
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
    const orders = await db({ o: "order" })
      .join({ c: "customer" }, "o.customer_id", "c.customer_id")
      .select(
        "o.order_id",
        "o.customer_id",
        "o.order_date",
        "o.order_status",
        db.raw(`
          c.first_name || ' ' || c.last_name AS customer_name
        `),
        db.raw(`
          COALESCE(
            (
              SELECT SUM(
                oi.order_item_quantity * oi.order_item_unit_price
              )
              FROM order_item oi
              WHERE oi.order_id = o.order_id
            ),
            0
          ) AS total_price
        `),
        db.raw(`
          COALESCE(
            (
              SELECT pay.payment_method::text
              FROM payment pay
              WHERE pay.order_id = o.order_id
            ),
            'Не оплачено'
          ) AS payment_method
        `),
      )
      .orderBy("o.order_id", "desc");

    res.json(orders);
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
    const categories = await db("category")
      .select("*")
      .orderBy("category_id", "asc");

   const customers = await db("customer")
  .select(
    "customer_id",
    "first_name",
    "last_name",
    "email",
  )
  .whereNull("deleted_at")
  .orderBy("customer_id", "asc");


    res.json({
      categories,
      customers,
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
  try {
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

    // Транзакція
    const fullOrder = await db.transaction(async (trx) => {
      // Перевірка існування клієнта
      const customer = await trx("customer")
      .where("customer_id", Number(customer_id))
      .first("customer_id");

      if (!customer) {
        throw new Error("Клієнта не знайдено");
      }

      let totalOrderPrice = 0;
      const preparedItems = [];

      // Перевірка товарів і списання зі складу
      for (const item of items) {
        const product = await trx("product_item as pi")
          .join("product as p", "pi.product_id", "p.product_id")
          .select(
            "pi.product_item_stock_quantity",
            "p.product_price",
            "p.product_name",
            "p.is_available",
          )
          .where("pi.product_item_id", Number(item.product_item_id))
          .forUpdate("pi")
          .first();

        if (!product) {
          throw new Error(
            `Варіант товару ID ${item.product_item_id} не знайдено`,
          );
        }
        if (!product.is_available) {
          throw new Error(
            `Товар "${product.product_name}" наразі недоступний для замовлення`,
          );
        }
        const quantity = Number(item.quantity);
        const availableStock = Number(
          product.product_item_stock_quantity,
        );

        if (availableStock < quantity) {
          throw new Error(
            `Недостатньо товару "${product.product_name}" на складі. Доступно: ${availableStock}`,
          );
        }

        // Розрахунок ціни в копійках
        const unitPriceInCents = Math.round(
          Number(product.product_price) * 100,
        );

        if (
          !Number.isFinite(unitPriceInCents) ||
          unitPriceInCents < 0
        ) {
          throw new Error(
            `Некоректна ціна товару "${product.product_name}"`,
          );
        }

        totalOrderPrice += unitPriceInCents * quantity;

        preparedItems.push({
          product_item_id: Number(item.product_item_id),
          order_item_quantity: quantity,
          order_item_unit_price: (unitPriceInCents / 100).toFixed(2),
        });

        // Зменшення залишку
        await trx("product_item")
          .where("product_item_id", Number(item.product_item_id))
          .decrement("product_item_stock_quantity", quantity);
      }

      const totalPrice = (totalOrderPrice / 100).toFixed(2);

      // Створення замовлення
      const [newOrder] = await trx("order")
        .insert({
          customer_id: Number(customer_id),
          order_status: "Processing",
        })
        .returning("order_id");

      // Додавання товарів до замовлення
      for (const item of preparedItems) {
        await trx("order_item").insert({
          order_id: newOrder.order_id,
          ...item,
        });
      }

      // Створення оплати
 if (payment_method) {
   await trx("payment").insert({
    order_id: newOrder.order_id,
    payment_amount: totalPrice,
    payment_method,
  });
}

const fullOrder = await getOrderById(newOrder.order_id, trx);

return fullOrder;
});

    res.status(201).json({
      message: "Замовлення успішно оформлено!",
      order: fullOrder,
    });
  } catch (err) {
    console.error("Помилка створення замовлення:", err.message);

    res.status(400).json({
      error: err.message,
    });
  }
});


// =========================================================
// 3. ОНОВЛЕННЯ СТАТУСУ ЗАМОВЛЕННЯ
// Транзакція + FOR UPDATE + перевірка стану
// =========================================================

app.patch("/api/orders/:id/status", async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const orderId = Number(id);

    // Перевірка ID замовлення
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        error: "Некоректний ID замовлення",
      });
    }

    // Перевірка нового статусу
    if (!ORDER_STATUSES.includes(status)) {
      return res.status(400).json({
        error: "Некоректний статус замовлення",
      });
    }

    // Транзакція
    const updatedOrder = await db.transaction(async (trx) => {
      // Блокування замовлення на час оновлення
      const current = await trx("order")
        .select("order_status")
        .where("order_id", orderId)
        .forUpdate()
        .first();

      if (!current) {
        throw new Error("Замовлення не знайдено");
      }

      if (current.order_status === "Delivered") {
        throw new Error(
          "Неможливо змінити статус уже доставленого замовлення",
        );
      }

      if (
        current.order_status === "Cancelled" &&
        status !== "Cancelled"
      ) {
        throw new Error(
          "Неможливо змінити статус скасованого замовлення",
        );
      }

      // Повернення товарів на склад при першому скасуванні
      if (
        status === "Cancelled" &&
        current.order_status !== "Cancelled"
      ) {
        const items = await trx("order_item")
          .select("product_item_id", "order_item_quantity")
          .where("order_id", orderId);

        for (const item of items) {
          await trx("product_item")
            .where("product_item_id", item.product_item_id)
            .increment(
              "product_item_stock_quantity",
              item.order_item_quantity,
            );
        }
      }

      // Оновлення статусу
      const [updated] = await trx("order")
        .where("order_id", orderId)
        .update({
          order_status: status,
        })
        .returning("*");

      return updated;
    });

    res.json(updatedOrder);
  } catch (err) {
    console.error("Помилка оновлення замовлення:", err.message);

    if (err.message === "Замовлення не знайдено") {
      return res.status(404).json({
        error: err.message,
      });
    }

    if (
      err.message ===
        "Неможливо змінити статус уже доставленого замовлення" ||
      err.message ===
        "Неможливо змінити статус скасованого замовлення"
    ) {
      return res.status(400).json({
        error: err.message,
      });
    }

    res.status(500).json({
      error: "Помилка оновлення статусу замовлення",
    });
  }
});

// =========================================================
// 4. ВИДАЛЕННЯ ЗАМОВЛЕННЯ
// Hard Delete скасованого замовлення
// =========================================================


app.delete("/api/orders/:id", async (req, res) => {
  try {
    const orderId = Number(req.params.id);

    // Перевірка ID замовлення
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({
        error: "Некоректний ID замовлення",
      });
    }

    // Транзакція видалення
    await db.transaction(async (trx) => {
      // Перевірка існування та блокування замовлення
      const order = await trx("order")
        .select("order_id", "order_status")
        .where("order_id", orderId)
        .forUpdate()
        .first();

      if (!order) {
        throw new Error("Замовлення не знайдено");
      }

      if (order.order_status !== "Cancelled") {
        throw new Error(
          "Видалити можна лише замовлення зі статусом Cancelled",
        );
      }

      // Видалення пов'язаних оплат
      await trx("payment")
        .where("order_id", orderId)
        .del();

      // Видалення товарних позицій замовлення
      await trx("order_item")
        .where("order_id", orderId)
        .del();

      // Видалення самого замовлення
      await trx("order")
        .where("order_id", orderId)
        .del();
    });

    res.json({
      message: `Замовлення #${orderId} остаточно видалено з БД`,
    });
  } catch (err) {
    console.error("Помилка видалення замовлення:", err.message);

    if (err.message === "Замовлення не знайдено") {
      return res.status(404).json({
        error: err.message,
      });
    }

    if (
      err.message ===
      "Видалити можна лише замовлення зі статусом Cancelled"
    ) {
      return res.status(400).json({
        error: err.message,
      });
    }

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

    const [deletedCustomer] = await db("customer")
      .where("customer_id", customerId)
      .whereNull("deleted_at")
      .update({
        deleted_at: db.fn.now(),
      })
      .returning(["customer_id", "first_name", "last_name"]);

    if (!deletedCustomer) {
      return res.status(404).json({
        error: "Активного клієнта не знайдено",
      });
    }

    res.json({
      message: `Клієнта ID ${customerId} деактивовано (Soft Delete)`,
      customer: deletedCustomer,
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

    const topProducts = await db.raw(`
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

    const customerTiers = await db.raw(`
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

module.exports = app;