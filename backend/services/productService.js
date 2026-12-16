const productRepository = require("../repositories/productRepository");

async function getProducts(queryParams) {
    const { category, search } = queryParams;

    const limit = Math.min(
        Math.max(parseInt(queryParams.limit, 10) || 20, 1),
        100
    );

    const offset = Math.max(
        parseInt(queryParams.offset, 10) || 0,
        0
    );

    let categoryId;

    if (category) {
        categoryId = Number(category);

        if (!Number.isInteger(categoryId) || categoryId <= 0) {
            const error = new Error("Некоректний ID категорії");
            error.statusCode = 400;
            throw error;
        }
    }

    return productRepository.getProducts({
        category: categoryId,
        search,
        limit,
        offset
    });
}

module.exports = {
    getProducts
};