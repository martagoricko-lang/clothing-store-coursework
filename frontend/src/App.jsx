import { useState, useEffect } from "react";
import "./App.css";

const API_URL = "http://localhost:5001/api";

function App() {
  const [activeTab, setActiveTab] = useState("catalog");
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [analytics, setAnalytics] = useState({
    topProducts: [],
    customerTiers: [],
  });

  // Фільтри каталогу
  const [selectedCategory, setSelectedCategory] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Кошик та оформлення замовлення
  const [cart, setCart] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Apple Pay");
  const [message, setMessage] = useState(null);

  const fetchCatalog = async () => {
    const params = new URLSearchParams();
    if (selectedCategory) params.append("category", selectedCategory);
    if (searchQuery) params.append("search", searchQuery);
    const res = await fetch(`${API_URL}/products?${params.toString()}`);
    const data = await res.json();
    setProducts(data);
  };

  const fetchMeta = async () => {
    const res = await fetch(`${API_URL}/meta`);
    const data = await res.json();
    setCategories(data.categories || []);
    setCustomers(data.customers || []);
    if (data.customers?.length > 0 && !selectedCustomer) {
      setSelectedCustomer(data.customers[0].customer_id);
    }
  };

  const fetchOrders = async () => {
    const res = await fetch(`${API_URL}/orders`);
    const data = await res.json();
    setOrders(data);
  };

  const fetchAnalytics = async () => {
    const res = await fetch(`${API_URL}/analytics`);
    const data = await res.json();
    setAnalytics(data);
  };

  useEffect(() => {
    fetchMeta();
    fetchOrders();
    fetchAnalytics();
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [selectedCategory, searchQuery]);

  const showNotice = (text, isError = false) => {
    setMessage({ text, isError });
    setTimeout(() => setMessage(null), 5000);
  };

  // Додати в кошик
  const addToCart = (product, item) => {
    setCart((prev) => {
      const existing = prev.find(
        (i) => i.product_item_id === item.product_item_id,
      );
      if (existing) {
        return prev.map((i) =>
          i.product_item_id === item.product_item_id
            ? { ...i, quantity: i.quantity + 1 }
            : i,
        );
      }
      return [
        ...prev,
        {
          product_item_id: item.product_item_id,
          name: product.product_name,
          size: item.size,
          color: item.color,
          price: parseFloat(product.product_price),
          quantity: 1,
        },
      ];
    });
  };

  // Оформити замовлення (Транзакція POST /api/orders)
  const handleCreateOrder = async () => {
    if (cart.length === 0) return showNotice("Кошик порожній!", true);
    try {
      const res = await fetch(`${API_URL}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_id: Number(selectedCustomer),
          payment_method: paymentMethod,
          items: cart.map((c) => ({
            product_item_id: c.product_item_id,
            quantity: c.quantity,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      showNotice(data.message);
      setCart([]);
      fetchCatalog();
      fetchOrders();
      fetchAnalytics();
    } catch (err) {
      showNotice(`Помилка транзакції (ROLLBACK): ${err.message}`, true);
    }
  };

  // Зміна статусу замовлення (PATCH)
  const handleStatusChange = async (orderId, newStatus) => {
    try {
      const res = await fetch(`${API_URL}/orders/${orderId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showNotice(`Статус замовлення #${orderId} оновлено на ${newStatus}`);
      fetchOrders();
    } catch (err) {
      showNotice(err.message, true);
    }
  };

  // Hard Delete скасованого замовлення
  const handleDeleteOrder = async (orderId) => {
    try {
      const res = await fetch(`${API_URL}/orders/${orderId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showNotice(data.message);
      fetchOrders();
    } catch (err) {
      showNotice(err.message, true);
    }
  };

  // Soft Delete клієнта
  const handleSoftDeleteCustomer = async (customerId) => {
    try {
      const res = await fetch(`${API_URL}/customers/${customerId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showNotice(data.message);
      fetchMeta();
      fetchAnalytics();
    } catch (err) {
      showNotice(err.message, true);
    }
  };

  const totalCartSum = cart.reduce(
    (acc, item) => acc + item.price * item.quantity,
    0,
  );

  return (
    <div className="container">
      <header className="header">
        <h1>Інтернет-магазин одягу</h1>
        <nav className="nav">
          <button
            className={activeTab === "catalog" ? "active" : ""}
            onClick={() => setActiveTab("catalog")}
          >
            Каталог та Кошик
          </button>
          <button
            className={activeTab === "orders" ? "active" : ""}
            onClick={() => setActiveTab("orders")}
          >
            Замовлення та Клієнти
          </button>
          <button
            className={activeTab === "analytics" ? "active" : ""}
            onClick={() => setActiveTab("analytics")}
          >
            Аналітика (OLAP)
          </button>
        </nav>
      </header>

      {message && (
        <div
          className={`alert ${message.isError ? "alert-error" : "alert-success"}`}
        >
          {message.text}
        </div>
      )}

      {/* ВКЛАДКА 1: КАТАЛОГ ТА КОШИК */}
      {activeTab === "catalog" && (
        <div className="grid-layout">
          <div>
            <div className="filters">
              <input
                type="text"
                placeholder="Пошук за назвою..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
              >
                <option value="">Усі категорії</option>
                {categories.map((c) => (
                  <option key={c.category_id} value={c.category_id}>
                    {c.category_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="products-grid">
              {products.map((p) => (
                <div key={p.product_id} className="card">
                  <span className="badge">{p.category_name}</span>
                  <h3>{p.product_name}</h3>
                  <p className="desc">{p.product_description}</p>
                  <p className="price">{p.product_price} грн</p>
                  <div className="variants">
                    {p.items.map((item) => (
                      <button
                        key={item.product_item_id}
                        className="variant-btn"
                        onClick={() => addToCart(p, item)}
                      >
                        {item.size} / {item.color} (склад: {item.stock})
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* КОШИК */}
          <aside className="cart-box">
            <h2>Кошик (Транзакція)</h2>
            {cart.length === 0 ? (
              <p>Оберіть розмір товару зліва</p>
            ) : (
              <>
                {cart.map((item) => (
                  <div key={item.product_item_id} className="cart-item">
                    <div>
                      <strong>{item.name}</strong> ({item.size}, {item.color})
                    </div>
                    <div>
                      {item.quantity} × {item.price} грн
                    </div>
                  </div>
                ))}
                <hr />
                <p className="total">Разом: {totalCartSum.toFixed(2)} грн</p>

                <label>Клієнт:</label>
                <select
                  value={selectedCustomer}
                  onChange={(e) => setSelectedCustomer(e.target.value)}
                >
                  {customers.map((c) => (
                    <option key={c.customer_id} value={c.customer_id}>
                      {c.first_name} {c.last_name}
                    </option>
                  ))}
                </select>

                <label>Спосіб оплати:</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                >
                  <option value="Apple Pay">Apple Pay</option>
                  <option value="Credit Card">Credit Card</option>
                  <option value="Cash on Delivery">Cash on Delivery</option>
                </select>

                <button className="primary-btn" onClick={handleCreateOrder}>
                  Оформити замовлення
                </button>
              </>
            )}
          </aside>
        </div>
      )}

      {/* ВКЛАДКА 2: ЗАМОВЛЕННЯ ТА КЛІЄНТИ */}
      {activeTab === "orders" && (
        <div>
          <h2>Управління замовленнями (UPDATE & Hard DELETE)</h2>
          <table className="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Клієнт</th>
                <th>Дата</th>
                <th>Сума</th>
                <th>Оплата</th>
                <th>Статус</th>
                <th>Дії</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.order_id}>
                  <td>#{o.order_id}</td>
                  <td>{o.customer_name}</td>
                  <td>{new Date(o.order_date).toLocaleDateString()}</td>
                  <td>{o.order_price} грн</td>
                  <td>{o.payment_method}</td>
                  <td>
                    <select
                      value={o.order_status}
                      onChange={(e) =>
                        handleStatusChange(o.order_id, e.target.value)
                      }
                    >
                      <option value="Pending">Pending</option>
                      <option value="Processing">Processing</option>
                      <option value="Shipped">Shipped</option>
                      <option value="Delivered">Delivered</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </td>
                  <td>
                    <button
                      className="danger-btn"
                      onClick={() => handleDeleteOrder(o.order_id)}
                    >
                      Видалити (Hard)
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2 style={{ marginTop: "2rem" }}>Активні клієнти (Soft DELETE)</h2>
          <table className="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Ім'я та прізвище</th>
                <th>Email</th>
                <th>Дія</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.customer_id}>
                  <td>{c.customer_id}</td>
                  <td>
                    {c.first_name} {c.last_name}
                  </td>
                  <td>{c.email}</td>
                  <td>
                    <button
                      className="danger-btn"
                      onClick={() => handleSoftDeleteCustomer(c.customer_id)}
                    >
                      Деактивувати (Soft)
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ВКЛАДКА 3: АНАЛІТИКА */}
      {activeTab === "analytics" && (
        <div>
          <h2>Топ товарів по категоріях (CTE + ROW_NUMBER)</h2>
          <table className="table">
            <thead>
              <tr>
                <th>Категорія</th>
                <th>Товар</th>
                <th>Продано одиниць</th>
                <th>Виручка</th>
                <th>Ранг у категорії</th>
              </tr>
            </thead>
            <tbody>
              {analytics.topProducts.map((tp) => (
                <tr key={tp.product_id}>
                  <td>{tp.category_name}</td>
                  <td>{tp.product_name}</td>
                  <td>{tp.units_sold}</td>
                  <td>{tp.total_revenue} грн</td>
                  <td>#{tp.rank_in_category}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2 style={{ marginTop: "2rem" }}>
            Сегментація клієнтів (GROUP BY + HAVING + CASE)
          </h2>
          <table className="table">
            <thead>
              <tr>
                <th>Клієнт</th>
                <th>Замовлень</th>
                <th>Середній чек</th>
                <th>Загальні витрати</th>
                <th>Рівень клієнта</th>
              </tr>
            </thead>
            <tbody>
              {analytics.customerTiers.map((ct) => (
                <tr key={ct.customer_id}>
                  <td>{ct.customer_name}</td>
                  <td>{ct.orders_count}</td>
                  <td>{ct.avg_check} грн</td>
                  <td>{ct.total_spent} грн</td>
                  <td>
                    <strong>{ct.customer_tier}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default App;
