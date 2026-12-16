const db = require("../config/database");

async function deactivateCustomer(customerId) {
  const [deletedCustomer] = await db("customer")
    .where("customer_id", customerId)
    .whereNull("deleted_at")
    .update({
      deleted_at: db.fn.now(),
    })
    .returning(["customer_id", "first_name", "last_name"]);

  return deletedCustomer;
}

module.exports = {
  deactivateCustomer,
};
