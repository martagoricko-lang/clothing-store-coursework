const metaRepository = require("../repositories/metaRepository");

async function getMeta(req, res) {
  try {
    const categories = await metaRepository.getCategories();
    const customers = await metaRepository.getActiveCustomers();

    res.json({
      categories,
      customers,
    });
  } catch (err) {
    console.error("Помилка отримання довідкових даних:", err.message);

    res.status(500).json({
      error: "Помилка отримання категорій та клієнтів",
    });
  }
}

module.exports = {
  getMeta,
};