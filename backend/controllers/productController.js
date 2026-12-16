const productService = require("../services/productService");

async function getProducts(req, res) {
    try {
        const products = await productService.getProducts(req.query);
        res.json(products);
    } catch (err) {
        if (err.statusCode === 400) {
            return res.status(400).json({
                error: err.message
            });
        }

        console.error("Помилка каталогу:", err.message);

        res.status(500).json({
            error: "Помилка завантаження каталогу"
        });
    }
}

module.exports = {
    getProducts
};