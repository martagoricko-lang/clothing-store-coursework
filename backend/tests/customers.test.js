const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

process.env.NODE_ENV = "test";

const app = require("../app");
const db = require("../config/database");

let server;
let customerId;

test.before(async () => {
  server = app.listen(0);

  const [customer] = await db("customer")
    .insert({
      first_name: "Test",
      last_name: "Customer",
      email: `test-${Date.now()}@example.com`,
      phone: "0000000000",
    })
    .returning("customer_id");

  customerId = customer.customer_id;
});

test.after(async () => {
  if (customerId) {
    await db("customer")
      .where("customer_id", customerId)
      .del();
  }

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  await db.destroy();
});

test("DELETE /api/customers/:id деактивує клієнта", async () => {
  const response = await request(server)
    .delete(`/api/customers/${customerId}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.customer.customer_id, customerId);

  const customer = await db("customer")
    .where("customer_id", customerId)
    .first();

  assert.ok(customer.deleted_at);
});

test("DELETE /api/customers/:id повертає 400 для некоректного ID", async () => {
  const response = await request(server)
    .delete("/api/customers/abc");

  assert.equal(response.status, 400);
});

test("DELETE /api/customers/:id повертає 404 для вже деактивованого клієнта", async () => {
  const response = await request(server)
    .delete(`/api/customers/${customerId}`);

  assert.equal(response.status, 404);
});