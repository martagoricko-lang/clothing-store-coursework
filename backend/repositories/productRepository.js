const db = require("../config/database");

async function getProducts({ category, search, limit, offset }) {
    let query = db("product as p")
        .join("category as c", "p.category_id", "c.category_id")
        .leftJoin("product_item as pi", "p.product_id", "pi.product_id")
        .select(
            "p.product_id",
            "p.product_name",
            "p.product_price",
            "p.is_available",
            "c.category_id",
            "c.category_name",
            db.raw(`
                COALESCE(
                    json_agg(
                        json_build_object(
                            'product_item_id', pi.product_item_id,
                            'size', pi.product_item_size,
                            'color', pi.product_item_color,
                            'stock', pi.product_item_stock_quantity
                        )
                        ORDER BY pi.product_item_id
                    ) FILTER (WHERE pi.product_item_id IS NOT NULL),
                    '[]'
                ) AS items
            `)
        )
        .groupBy(
            "p.product_id",
            "p.product_name",
            "p.product_price",
            "p.is_available",
            "c.category_id",
            "c.category_name"
        )
        .orderBy("p.product_id", "asc");

    if (category) {
        query = query.where("c.category_id", category);
    }

    if (search) {
        query = query.where(
            "p.product_name",
            "ilike",
            `%${search}%`
        );
    }

    return query.limit(limit).offset(offset);
}

module.exports = {
    getProducts
};