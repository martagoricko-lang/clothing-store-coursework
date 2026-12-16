const db = require("../config/database");

async function getTopProducts() {
  const result = await db.raw(`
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

  return result.rows;
}

async function getCustomerTiers() {
  const result = await db.raw(`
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

  return result.rows;
}

module.exports = {
  getTopProducts,
  getCustomerTiers,
};