
const orderService = require("../services/orderService");

async function getOrders(req, res) {
    try {
        const orders = await orderService.getOrders();
        res.json(orders);
    } catch (err) {
        console.error("Помилка отримання замовлень:", err.message);

        res.status(500).json({
            error: "Помилка отримання замовлень"
        });
    }
}

async function createOrder(req, res) {
    try {
        const order = await orderService.createOrder(req.body);

        res.status(201).json({
            message: "Замовлення успішно оформлено!",
            order
        });
    } catch (err) {
        console.error("Помилка створення замовлення:", err.message);

        res.status(400).json({
            error: err.message
        });
    }
}

async function updateOrderStatus(req, res) {
    try {
        const orderId = Number(req.params.id);
        const updatedOrder = await orderService.updateOrderStatus(
            orderId,
            req.body.status
        );

        res.json(updatedOrder);
    } catch (err) {
        console.error("Помилка оновлення замовлення:", err.message);

        res.status(err.statusCode || 500).json({
            error: err.statusCode
                ? err.message
                : "Помилка оновлення статусу замовлення"
        });
    }
}

async function deleteOrder(req, res) {
    try {
        const orderId = Number(req.params.id);
        const result = await orderService.deleteOrder(orderId);

        res.json(result);
    } catch (err) {
        console.error("Помилка видалення замовлення:", err.message);

        res.status(err.statusCode || 500).json({
            error: err.statusCode
                ? err.message
                : "Помилка видалення замовлення"
        });
    }
}

module.exports = {
    getOrders,
    createOrder,
    updateOrderStatus,
    deleteOrder
};