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

  const address = server.address();
  baseUrl = "http://127.0.0.1:" + address.port;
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

test("GET /api/products повертає список товарів", async () => {
  const response = await fetch(baseUrl + "/api/products");

  assert.equal(response.status, 200);

  const products = await response.json();

  assert.ok(Array.isArray(products));
  assert.ok(products.length > 0);

  for (const product of products) {
    assert.ok(product.product_id);
    assert.ok(product.product_name);
    assert.ok(product.category_name);
    assert.ok(Array.isArray(product.items));
  }
});

test("GET /api/products повертає 400 для некоректної категорії", async () => {
  const response = await fetch(
    baseUrl + "/api/products?category=abc"
  );

  assert.equal(response.status, 400);

  const result = await response.json();

  assert.equal(result.error, "Некоректний ID категорії");
});
test("GET /api/meta повертає категорії та клієнтів", async () => {
  const response = await fetch(baseUrl + "/api/meta");

  assert.equal(response.status, 200);

  const result = await response.json();

  assert.ok(Array.isArray(result.categories));
  assert.ok(Array.isArray(result.customers));
  assert.ok(result.categories.length > 0);
  assert.ok(result.customers.length > 0);

  for (const category of result.categories) {
    assert.ok(category.category_id);
  }

  for (const customer of result.customers) {
    assert.ok(customer.customer_id);
    assert.ok(customer.first_name);
    assert.ok(customer.last_name);
    assert.ok(customer.email);
  }
});