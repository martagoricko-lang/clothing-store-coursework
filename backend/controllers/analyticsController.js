const analyticsRepository = require("../repositories/analyticsRepository");

async function getAnalytics(req, res) {
  try {
    const topProducts = await analyticsRepository.getTopProducts();
    const customerTiers = await analyticsRepository.getCustomerTiers();

    res.json({
      topProducts,
      customerTiers,
    });
  } catch (err) {
    console.error("Помилка аналітики:", err.message);

    res.status(500).json({
      error: "Помилка отримання аналітичних даних",
    });
  }
}

module.exports = {
  getAnalytics,
};