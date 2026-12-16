
const customerService = require("../services/customerService");

async function deleteCustomer(req, res) {
  try {
    const customerId = Number(req.params.id);

    const deletedCustomer =
      await customerService.deactivateCustomer(customerId);

    res.json({
      message: `Клієнта ID ${customerId} деактивовано (SoftDelete)`,
      customer: deletedCustomer,
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({
        error: err.message,
      });
    }

    console.error("Помилка видалення клієнта:", err.message);

    res.status(500).json({
      error: "Помилка деактивації клієнта",
    });
  }
}

module.exports = {
  deleteCustomer,
};
