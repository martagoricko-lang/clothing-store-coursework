const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const app = require("../app");
const db = require("../config/database");

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);

  await new Promise((resolve) => {
    server.once("listening", resolve);
  });

  baseUrl = "http://127.0.0.1:" + server.address().port;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  await db.destroy();
});

test("POST /api/orders відхиляє недоступний товар", async () => {
  const product = await db("product")
    .where("product_id", 1)
    .first("is_available");

  assert.ok(product);

  try {
    await db("product")
      .where("product_id", 1)
      .update({ is_available: false });

    const response = await fetch(baseUrl + "/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_id: 3,
        items: [{ product_item_id: 1, quantity: 1 }],
      }),
    });

    assert.equal(response.status, 400);

    const result = await response.json();

    assert.match(result.error, /недоступний для замовлення/i);
  } finally {
    await db("product")
      .where("product_id", 1)
      .update({ is_available: product.is_available });
  }
});

test("POST /api/orders відхиляє недостатню кількість товару", async () => {
  const response = await fetch(baseUrl + "/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customer_id: 3,
      items: [{ product_item_id: 1, quantity: 999999 }],
    }),
  });

  assert.equal(response.status, 400);

  const result = await response.json();

  assert.match(result.error, /Недостатньо товару/i);
});
test("POST /api/orders успішно оформлює замовлення", async () => {
  const productItemId = 1;
  const customerId = 3;
  const quantity = 2;

  const initialProduct = await db("product_item as pi")
    .join("product as p", "pi.product_id", "p.product_id")
    .where("pi.product_item_id", productItemId)
    .first(
      "pi.product_item_stock_quantity",
      "p.product_price"
    );

  assert.ok(initialProduct);

  const initialStock = Number(
    initialProduct.product_item_stock_quantity
  );

  const expectedTotal = Number(initialProduct.product_price) * quantity;

  let createdOrderId = null;

  try {
    const response = await fetch(baseUrl + "/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_id: customerId,
        payment_method: "Credit Card",
        items: [
          {
            product_item_id: productItemId,
            quantity,
          },
        ],
      }),
    });

    const result = await response.json();

    assert.equal(response.status, 201);
    assert.ok(result.order);
    
    createdOrderId = result.order.order_id;

    assert.ok(createdOrderId);

    const order = await db("order")
      .where("order_id", createdOrderId)
      .first();

    assert.ok(order);
    assert.equal(Number(order.customer_id), customerId);
    assert.equal(order.order_status, "Processing");
    const orderItems = await db("order_item")
      .where("order_id", createdOrderId);

    assert.equal(orderItems.length, 1);
    assert.equal(
      Number(orderItems[0].order_item_quantity),
      quantity
    );
    const actualTotal = orderItems.reduce(
  (sum, item) =>
    sum + Number(item.order_item_quantity) *
      Number(item.order_item_unit_price),
  0
);

assert.equal(actualTotal, expectedTotal);

    const payment = await db("payment")
      .where("order_id", createdOrderId)
      .first();

    assert.ok(payment);
    assert.equal(payment.payment_method, "Credit Card");
    assert.equal(Number(payment.payment_amount), expectedTotal);

    const updatedProduct = await db("product_item")
      .where("product_item_id", productItemId)
      .first("product_item_stock_quantity");

    assert.equal(
      Number(updatedProduct.product_item_stock_quantity),
      initialStock - quantity
    );
  } finally {
    if (createdOrderId !== null) {
      await db("payment")
        .where("order_id", createdOrderId)
        .del();

      await db("order_item")
        .where("order_id", createdOrderId)
        .del();

      await db("order")
        .where("order_id", createdOrderId)
        .del();
    }

    await db("product_item")
      .where("product_item_id", productItemId)
      .update({
        product_item_stock_quantity: initialStock,
      });
  }
});
test("GET /api/orders повертає список замовлень", async () => {
  const response = await fetch(baseUrl + "/api/orders");

  assert.equal(response.status, 200);

  const orders = await response.json();

  assert.ok(Array.isArray(orders));
  assert.ok(orders.length > 0);

  for (const order of orders) {
    assert.ok(order.order_id);
    assert.ok(order.customer_id);
    assert.ok(order.order_date);
    assert.ok(order.order_status);
    assert.ok(order.customer_name);
    assert.ok(Number.isFinite(Number(order.total_price)));
    assert.ok(order.payment_method);
  }

  for (let i = 1; i < orders.length; i++) {
    assert.ok(
      Number(orders[i - 1].order_id) >= Number(orders[i].order_id),
      "Замовлення повинні бути відсортовані від нових до старих"
    );
  }
});
test("PATCH /api/orders/:id/status успішно змінює статус", async () => {
  const orderId = 1;

  const originalOrder = await db("order")
    .where("order_id", orderId)
    .first("order_status");

  try {
    const response = await fetch(
      baseUrl + `/api/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "Shipped" }),
      }
    );

    assert.equal(response.status, 200);

    const updatedOrder = await response.json();

    assert.equal(updatedOrder.order_id, orderId);
    assert.equal(updatedOrder.order_status, "Shipped");

    const savedOrder = await db("order")
      .where("order_id", orderId)
      .first();

    assert.equal(savedOrder.order_status, "Shipped");
  } finally {
    await db("order")
      .where("order_id", orderId)
      .update({ order_status: originalOrder.order_status });
  }
});

test("PATCH /api/orders/:id/status відхиляє некоректний ID", async () => {
  const response = await fetch(
    baseUrl + "/api/orders/abc/status",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "Shipped" }),
    }
  );

  assert.equal(response.status, 400);

  const result = await response.json();
  assert.equal(result.error, "Некоректний ID замовлення");
});

test("PATCH /api/orders/:id/status відхиляє некоректний статус", async () => {
  const response = await fetch(
    baseUrl + "/api/orders/1/status",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "Unknown" }),
    }
  );

  assert.equal(response.status, 400);

  const result = await response.json();
  assert.equal(result.error, "Некоректний статус замовлення");
});

test("PATCH /api/orders/:id/status повертає 404 для неіснуючого замовлення", async () => {
  const response = await fetch(
    baseUrl + "/api/orders/999999/status",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "Shipped" }),
    }
  );

  assert.equal(response.status, 404);

  const result = await response.json();
  assert.equal(result.error, "Замовлення не знайдено");
});

test("PATCH /api/orders/:id/status забороняє змінювати доставлене замовлення", async () => {
  const orderId = 2;

  const response = await fetch(
    baseUrl + `/api/orders/${orderId}/status`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "Pending" }),
    }
  );

  assert.equal(response.status, 400);

  const result = await response.json();

  assert.equal(
    result.error,
    "Неможливо змінити статус уже доставленого замовлення"
  );

  const order = await db("order")
    .where("order_id", orderId)
    .first();

  assert.equal(order.order_status, "Delivered");
});
test("DELETE /api/orders відхиляє некоректний ID", async () => {
  const response = await fetch(baseUrl + "/api/orders/abc", {
    method: "DELETE",
  });

  assert.equal(response.status, 400);

  const result = await response.json();
  assert.equal(result.error, "Некоректний ID замовлення");
});

test("DELETE /api/orders повертає 404 для неіснуючого замовлення", async () => {
  const response = await fetch(baseUrl + "/api/orders/999999", {
    method: "DELETE",
  });

  assert.equal(response.status, 404);

  const result = await response.json();
  assert.equal(result.error, "Замовлення не знайдено");
});

test("DELETE /api/orders забороняє видаляти нескасоване замовлення", async () => {
  const orderId = 1;

  const response = await fetch(baseUrl + `/api/orders/${orderId}`, {
    method: "DELETE",
  });

  assert.equal(response.status, 400);

  const result = await response.json();

  assert.equal(
    result.error,
    "Видалити можна лише замовлення зі статусом Cancelled"
  );

  const order = await db("order")
    .where("order_id", orderId)
    .first();

  assert.ok(order);
  assert.equal(order.order_status, "Processing");
});

test("DELETE /api/orders видаляє скасоване замовлення та пов'язані записи", async () => {
  let orderId;

  try {
    // Створюємо тимчасове скасоване замовлення.
    const [newOrder] = await db("order")
      .insert({
        customer_id: 3,
        order_status: "Cancelled",
      })
      .returning("order_id");

    orderId = newOrder.order_id;

    // Додаємо товарну позицію.
    await db("order_item").insert({
      order_id: orderId,
      product_item_id: 1,
      order_item_quantity: 1,
      order_item_unit_price: 100,
    });

    // Додаємо оплату.
    await db("payment").insert({
      order_id: orderId,
      payment_amount: 100,
      payment_method: "Credit Card",
    });

    const response = await fetch(
      baseUrl + `/api/orders/${orderId}`,
      { method: "DELETE" }
    );

    assert.equal(response.status, 200);

    const result = await response.json();

    assert.equal(
      result.message,
      `Замовлення #${orderId} остаточно видалено з БД`
    );

    // Перевіряємо, що замовлення та пов'язаних записів більше немає.
    const order = await db("order")
      .where("order_id", orderId)
      .first();

    const items = await db("order_item")
      .where("order_id", orderId);

    const payments = await db("payment")
      .where("order_id", orderId);

    assert.equal(order, undefined);
    assert.equal(items.length, 0);
    assert.equal(payments.length, 0);
  } finally {
    // Додаткове очищення, якщо тест завершився помилкою.
    if (orderId !== undefined) {
      await db("payment").where("order_id", orderId).del();
      await db("order_item").where("order_id", orderId).del();
      await db("order").where("order_id", orderId).del();
    }
  }
});
test("PATCH /api/orders/:id/status повертає товар на склад лише один раз", async () => {
  let orderId;
  let initialStock;

  try {
    // Запам'ятовуємо початкову кількість товару.
    const productItem = await db("product_item")
      .where("product_item_id", 1)
      .first("product_item_stock_quantity");

    assert.ok(productItem);
    initialStock = Number(productItem.product_item_stock_quantity);

    // Створюємо тимчасове замовлення.
    const [newOrder] = await db("order")
      .insert({
        customer_id: 3,
        order_status: "Processing",
      })
      .returning("order_id");

    orderId = newOrder.order_id;

    // Додаємо до нього два товари.
    await db("order_item").insert({
      order_id: orderId,
      product_item_id: 1,
      order_item_quantity: 2,
      order_item_unit_price: 100,
    });

    // Імітуємо списання товару під час оформлення замовлення.
    await db("product_item")
      .where("product_item_id", 1)
      .decrement("product_item_stock_quantity", 2);

    // Перше скасування.
    const firstResponse = await fetch(
      baseUrl + `/api/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "Cancelled" }),
      }
    );

    assert.equal(firstResponse.status, 200);

    let stock = await db("product_item")
      .where("product_item_id", 1)
      .first("product_item_stock_quantity");

    assert.equal(
      Number(stock.product_item_stock_quantity),
      initialStock
    );

    // Повторне скасування не повинно повертати товар знову.
    const secondResponse = await fetch(
      baseUrl + `/api/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "Cancelled" }),
      }
    );

    assert.equal(secondResponse.status, 200);

    stock = await db("product_item")
      .where("product_item_id", 1)
      .first("product_item_stock_quantity");

    assert.equal(
      Number(stock.product_item_stock_quantity),
      initialStock
    );

    // Видалення скасованого замовлення не повинно змінити залишок.
    const deleteResponse = await fetch(
      baseUrl + `/api/orders/${orderId}`,
      { method: "DELETE" }
    );

    assert.equal(deleteResponse.status, 200);

    stock = await db("product_item")
      .where("product_item_id", 1)
      .first("product_item_stock_quantity");

    assert.equal(
      Number(stock.product_item_stock_quantity),
      initialStock
    );

    // Замовлення після видалення більше не існує.
    const deletedOrder = await db("order")
      .where("order_id", orderId)
      .first();

    assert.equal(deletedOrder, undefined);
  } finally {
    // Очищення тимчасових записів і відновлення залишку.
    if (orderId !== undefined) {
      await db("payment").where("order_id", orderId).del();
      await db("order_item").where("order_id", orderId).del();
      await db("order").where("order_id", orderId).del();
    }

    if (initialStock !== undefined) {
      await db("product_item")
        .where("product_item_id", 1)
        .update({
          product_item_stock_quantity: initialStock,
        });
    }
  }
});