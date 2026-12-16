
const customerRepository = require("../repositories/customerRepository");

async function deactivateCustomer(customerId) {
  if (!Number.isInteger(customerId) || customerId <= 0) {
    const error = new Error("Некоректний ID клієнта");
    error.status = 400;
    throw error;
  }

  const deletedCustomer =
    await customerRepository.deactivateCustomer(customerId);

  if (!deletedCustomer) {
    const error = new Error("Активного клієнта не знайдено");
    error.status = 404;
    throw error;
  }

  return deletedCustomer;
}

module.exports = {
  deactivateCustomer,
};