
const db = require("../config/database");
const orderRepository = require("../repositories/orderRepository");

const ORDER_STATUSES = [
    "Pending",
    "Processing",
    "Shipped",
    "Delivered",
    "Cancelled",
    "Returned"
];

const PAYMENT_METHODS = [
    "Apple Pay",
    "Credit Card",
    "Cash on Delivery"
];

async function getOrders() {
    return orderRepository.getOrders();
}

async function createOrder(data) {
    const { customer_id, payment_method, items } = data;

    if (
        !Number.isInteger(Number(customer_id)) ||
        Number(customer_id) <= 0 ||
        !Array.isArray(items) ||
        items.length === 0
    ) {
        throw new Error("Не вказано коректного клієнта або товари в кошику");
    }

    if (payment_method && !PAYMENT_METHODS.includes(payment_method)) {
        throw new Error("Некоректний спосіб оплати");
    }

    const usedProductItems = new Set();

    for (const item of items) {
        if (
            !Number.isInteger(Number(item.product_item_id)) ||
            Number(item.product_item_id) <= 0 ||
            !Number.isInteger(Number(item.quantity)) ||
            Number(item.quantity) <= 0
        ) {
            throw new Error("Некоректний ID товару або його кількість");
        }

        const productItemId = Number(item.product_item_id);

        if (usedProductItems.has(productItemId)) {
            throw new Error(
                "Один і той самий варіант товару не можна додавати двічі"
            );
        }

        usedProductItems.add(productItemId);
    }

    const customerId = Number(customer_id);
    const productItemIds = items.map(item => Number(item.product_item_id));

    return db.transaction(async trx => {
        const customer = await orderRepository.getCustomerById(
            customerId,
            trx
        );

        if (!customer) {
            throw new Error("Клієнта не знайдено");
        }

        const products = await orderRepository.getProductItemsForUpdate(
            productItemIds,
            trx
        );

        const productsById = new Map(
            products.map(product => [
                Number(product.product_item_id),
                product
            ])
        );

        let totalOrderPrice = 0;
        const preparedItems = [];

        for (const item of items) {
            const productItemId = Number(item.product_item_id);
            const product = productsById.get(productItemId);

            if (!product) {
                throw new Error(
                    `Варіант товару ID ${item.product_item_id} не знайдено`
                );
            }

            if (!product.is_available) {
                throw new Error(
                    `Товар "${product.product_name}" наразі недоступний для замовлення`
                );
            }

            const quantity = Number(item.quantity);
            const availableStock = Number(
                product.product_item_stock_quantity
            );

            if (availableStock < quantity) {
                throw new Error(
                    `Недостатньо товару "${product.product_name}" на складі. Доступно: ${availableStock}`
                );
            }

            const unitPriceInCents = Math.round(
                Number(product.product_price) * 100
            );

            if (
                !Number.isFinite(unitPriceInCents) ||
                unitPriceInCents < 0
            ) {
                throw new Error(
                    `Некоректна ціна товару "${product.product_name}"`
                );
            }

            totalOrderPrice += unitPriceInCents * quantity;

            preparedItems.push({
                product_item_id: productItemId,
                order_item_quantity: quantity,
                order_item_unit_price: (unitPriceInCents / 100).toFixed(2)
            });
        }

        const totalPrice = (totalOrderPrice / 100).toFixed(2);

        await orderRepository.decreaseStock(preparedItems, trx);

        const newOrder = await orderRepository.insertOrder(
            customerId,
            trx
        );

        await orderRepository.insertOrderItems(
            newOrder.order_id,
            preparedItems,
            trx
        );

        if (payment_method) {
            await orderRepository.insertPayment(
                newOrder.order_id,
                totalPrice,
                payment_method,
                trx
            );
        }

        return orderRepository.getOrderById(newOrder.order_id, trx);
    });
}

async function updateOrderStatus(orderId, status) {
    if (!Number.isInteger(orderId) || orderId <= 0) {
        const error = new Error("Некоректний ID замовлення");
        error.statusCode = 400;
        throw error;
    }

    if (!ORDER_STATUSES.includes(status)) {
        const error = new Error("Некоректний статус замовлення");
        error.statusCode = 400;
        throw error;
    }

    return db.transaction(async trx => {
        const current = await orderRepository.getOrderForUpdate(
            orderId,
            trx
        );

        if (!current) {
            const error = new Error("Замовлення не знайдено");
            error.statusCode = 404;
            throw error;
        }

        if (current.order_status === "Delivered") {
            const error = new Error(
                "Неможливо змінити статус уже доставленого замовлення"
            );
            error.statusCode = 400;
            throw error;
        }

        if (
            current.order_status === "Cancelled" &&
            status !== "Cancelled"
        ) {
            const error = new Error(
                "Неможливо змінити статус скасованого замовлення"
            );
            error.statusCode = 400;
            throw error;
        }

        if (
            status === "Cancelled" &&
            current.order_status !== "Cancelled"
        ) {
            const items = await orderRepository.getOrderItems(
                orderId,
                trx
            );

            await orderRepository.restoreStock(items, trx);
        }

        return orderRepository.updateOrderStatus(
            orderId,
            status,
            trx
        );
    });
}

async function deleteOrder(orderId) {
    if (!Number.isInteger(orderId) || orderId <= 0) {
        const error = new Error("Некоректний ID замовлення");
        error.statusCode = 400;
        throw error;
    }

    await db.transaction(async trx => {
        const order = await orderRepository.getOrderForDelete(
            orderId,
            trx
        );

        if (!order) {
            const error = new Error("Замовлення не знайдено");
            error.statusCode = 404;
            throw error;
        }

        if (order.order_status !== "Cancelled") {
            const error = new Error(
                "Видалити можна лише замовлення зі статусом Cancelled"
            );
            error.statusCode = 400;
            throw error;
        }

        await orderRepository.deleteOrderRecords(orderId, trx);
    });

   return {
    message: `Замовлення #${orderId} остаточно видалено з БД`
  }; 
}

module.exports = {
    getOrders,
    createOrder,
    updateOrderStatus,
    deleteOrder
};