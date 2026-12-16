const db = require("../config/database");

async function getCategories() {
  return db("category")
    .select("*")
    .orderBy("category_id", "asc");
}

async function getActiveCustomers() {
  return db("customer")
    .select(
      "customer_id",
      "first_name",
      "last_name",
      "email"
    )
    .whereNull("deleted_at")
    .orderBy("customer_id", "asc");
}

module.exports = {
  getCategories,
  getActiveCustomers,
};