const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

process.env.NODE_ENV = "test";

const app = require("../app");
const db = require("../config/database");

let server;

test.before(() => {
  server = app.listen(0);
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  await db.destroy();
});

test("GET /api/analytics повертає аналітичні дані", async () => {
  const response = await request(server)
    .get("/api/analytics");

  assert.equal(response.status, 200);

  assert.ok(Array.isArray(response.body.topProducts));
  assert.ok(Array.isArray(response.body.customerTiers));
});

test("GET /api/analytics повертає коректний топ товарів", async () => {
  const response = await request(server)
    .get("/api/analytics");

  assert.equal(response.status, 200);

  for (const product of response.body.topProducts) {
    assert.ok(product.product_id);
    assert.ok(product.product_name);
    assert.ok(product.category_name);
    assert.ok(Number(product.total_revenue) >= 0);
    assert.ok(Number(product.units_sold) >= 0);
    assert.ok(Number(product.rank_in_category) <= 3);
  }
});

test("GET /api/analytics повертає коректні сегменти клієнтів", async () => {
  const response = await request(server)
    .get("/api/analytics");

  assert.equal(response.status, 200);

  const allowedTiers = ["VIP", "Regular", "Occasional"];

  for (const customer of response.body.customerTiers) {
    assert.ok(customer.customer_id);
    assert.ok(customer.customer_name);
    assert.ok(Number(customer.orders_count) >= 1);
    assert.ok(Number(customer.total_spent) >= 0);
    assert.ok(Number(customer.avg_check) >= 0);
    assert.ok(allowedTiers.includes(customer.customer_tier));
  }
});