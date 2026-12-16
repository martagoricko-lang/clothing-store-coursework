
const db = require("../config/database");

// Отримання повної інформації про замовлення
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
        [orderId]
    );

    return result.rows[0];
}

// Отримання списку замовлень
async function getOrders() {
    return db({ o: "order" })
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
            `)
        )
        .orderBy("o.order_id", "desc");
}

// Перевірка клієнта
async function getCustomerById(customerId, trx) {
    return trx("customer")
        .where("customer_id", customerId)
        .first("customer_id");
}

// ОДИН SELECT для всіх варіантів товарів із блокуванням рядків
async function getProductItemsForUpdate(productItemIds, trx) {
    return trx("product_item as pi")
        .join("product as p", "pi.product_id", "p.product_id")
        .select(
            "pi.product_item_id",
            "pi.product_item_stock_quantity",
            "p.product_price",
            "p.product_name",
            "p.is_available"
        )
        .whereIn("pi.product_item_id", productItemIds)
        .forUpdate("pi");
}

// ОДИН UPDATE для зменшення залишків усіх товарів

async function decreaseStock(items, trx) {
    if (items.length === 0) return;

    const values = items.map(() => "(?::integer, ?::integer)").join(", ");
    const bindings = items.flatMap(item => [
        Number(item.product_item_id),
        Number(item.order_item_quantity)
    ]);

    await trx.raw(
        `
        UPDATE product_item AS pi
        SET product_item_stock_quantity =
            pi.product_item_stock_quantity - v.quantity
        FROM (VALUES ${values}) AS v(product_item_id, quantity)
        WHERE pi.product_item_id = v.product_item_id
        `,
        bindings
    );
}

// Створення замовлення
async function insertOrder(customerId, trx) {
    const [newOrder] = await trx("order")
        .insert({
            customer_id: customerId,
            order_status: "Processing"
        })
        .returning("order_id");

    return newOrder;
}

// ОДИН INSERT для всіх позицій замовлення
async function insertOrderItems(orderId, items, trx) {
    if (items.length === 0) return;

    const rows = items.map(item => ({
        order_id: orderId,
        ...item
    }));

    await trx("order_item").insert(rows);
}

// Створення оплати
async function insertPayment(orderId, amount, method, trx) {
    await trx("payment").insert({
        order_id: orderId,
        payment_amount: amount,
        payment_method: method
    });
}

// Отримання замовлення для блокування
async function getOrderForUpdate(orderId, trx) {
    return trx("order")
        .select("order_status")
        .where("order_id", orderId)
        .forUpdate()
        .first();
}

// Отримання позицій замовлення
async function getOrderItems(orderId, trx) {
    return trx("order_item")
        .select("product_item_id", "order_item_quantity")
        .where("order_id", orderId);
}

// ОДИН UPDATE для повернення всіх товарів на склад

async function restoreStock(items, trx) {
    if (items.length === 0) return;

    const values = items.map(() => "(?::integer, ?::integer)").join(", ");
    const bindings = items.flatMap(item => [
        Number(item.product_item_id),
        Number(item.order_item_quantity)
    ]);

    await trx.raw(
        `
        UPDATE product_item AS pi
        SET product_item_stock_quantity =
            pi.product_item_stock_quantity + v.quantity
        FROM (VALUES ${values}) AS v(product_item_id, quantity)
        WHERE pi.product_item_id = v.product_item_id
        `,
        bindings
    );
}


// Оновлення статусу
async function updateOrderStatus(orderId, status, trx) {
    const [updated] = await trx("order")
        .where("order_id", orderId)
        .update({ order_status: status })
        .returning("*");

    return updated;
}

// Перевірка замовлення перед видаленням
async function getOrderForDelete(orderId, trx) {
    return trx("order")
        .select("order_id", "order_status")
        .where("order_id", orderId)
        .forUpdate()
        .first();
}

// Видалення пов'язаних записів
async function deleteOrderRecords(orderId, trx) {
    await trx("payment").where("order_id", orderId).del();
    await trx("order_item").where("order_id", orderId).del();
    await trx("order").where("order_id", orderId).del();
}

module.exports = {
    getOrderById,
    getOrders,
    getCustomerById,
    getProductItemsForUpdate,
    decreaseStock,
    insertOrder,
    insertOrderItems,
    insertPayment,
    getOrderForUpdate,
    getOrderItems,
    restoreStock,
    updateOrderStatus,
    getOrderForDelete,
    deleteOrderRecords
};