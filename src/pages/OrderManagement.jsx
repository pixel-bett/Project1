import { useEffect, useState } from "react";
import "./OrderManagement.css";

const API = "http://localhost/ember-house-api";

const ORDER_TYPES = [
  { value: "dine_in", label: "Dine-in" },
  { value: "takeaway", label: "Takeaway" },
  { value: "delivery", label: "Delivery" },
];

const ORDER_STATUSES = [
  "pending",
  "preparing",
  "ready",
  "completed",
  "cancelled",
];

const PAYMENT_STATUSES = ["unpaid", "paid", "refunded"];

const formatMoney = (amount) =>
  `KSh ${Number(amount || 0).toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatDate = (date) => {
  if (!date) return "—";

  const parsed = new Date(date.replace(" ", "T"));

  if (Number.isNaN(parsed.getTime())) return date;

  return parsed.toLocaleString("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
  });
};

const getCategoryKey = (dish) =>
  dish.category_id !== null && dish.category_id !== undefined
    ? String(dish.category_id)
    : "uncategorized";

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API}/${path}`, {
    credentials: "include",
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok || !data.success) {
    throw new Error(data.message || "The request failed.");
  }

  return data;
}

function OrderManagement() {
  const [orders, setOrders] = useState([]);
  const [menuItems, setMenuItems] = useState([]);

  const [activeTab, setActiveTab] = useState("create");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [updatingPaymentId, setUpdatingPaymentId] = useState(null);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");

  const [orderType, setOrderType] = useState("dine_in");
  const [tableNumber, setTableNumber] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");

  const [paymentMethod, setPaymentMethod] = useState("");
  const [notes, setNotes] = useState("");

  const [selectedQuantity, setSelectedQuantity] = useState(1);
  const [activeCategory, setActiveCategory] = useState("all");
  const [dishSearch, setDishSearch] = useState("");

  const [cartItems, setCartItems] = useState([]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Receipt modal state
  const [receiptOrder, setReceiptOrder] = useState(null);
  const [receiptMode, setReceiptMode] = useState("customer");

  function openReceipt(order, mode = "customer") {
    setReceiptOrder(order);
    setReceiptMode(mode);
  }

  function closeReceipt() {
    setReceiptOrder(null);
  }

  function handlePrintReceipt() {
    window.print();
  }

  async function loadData() {
    setError("");

    try {
      const [ordersData, menuData] = await Promise.all([
        apiRequest("admin-orders.php"),
        apiRequest("menu-items.php"),
      ]);

      setOrders(Array.isArray(ordersData.orders) ? ordersData.orders : []);

      const availableItems = Array.isArray(menuData.menu_items)
        ? menuData.menu_items.filter(
            (item) =>
              item.is_available === true || Number(item.is_available) === 1,
          )
        : [];

      setMenuItems(availableItems);
    } catch (err) {
      setError(err.message || "Could not load order information.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    Promise.resolve().then(() => {
      loadData();
    });
  }, []);

  useEffect(() => {
    if (!receiptOrder) return;

    function onKeyDown(event) {
      if (event.key === "Escape") {
        closeReceipt();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [receiptOrder]);

  const categories = [
    ...new Map(
      menuItems.map((dish) => [
        getCategoryKey(dish),
        {
          key: getCategoryKey(dish),
          name: dish.category || "Uncategorized",
        },
      ]),
    ).values(),
  ];

  const visibleMenuItems = menuItems.filter((dish) => {
    const matchesCategory =
      activeCategory === "all" || getCategoryKey(dish) === activeCategory;

    const searchText = dishSearch.trim().toLowerCase();

    const matchesSearch =
      !searchText ||
      String(dish.name || "").toLowerCase().includes(searchText) ||
      String(dish.description || "").toLowerCase().includes(searchText);

    return matchesCategory && matchesSearch;
  });

  function addDish(dishId) {
    setError("");
    setSuccess("");

    const dish = menuItems.find((item) => String(item.id) === String(dishId));

    if (!dish) {
      setError("This dish could not be found. Please refresh the menu.");
      return;
    }

    const quantity = Number(selectedQuantity);

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      setError("Quantity must be between 1 and 50.");
      return;
    }

    setCartItems((currentItems) => {
      const existing = currentItems.find(
        (item) => Number(item.menu_item_id) === Number(dish.id),
      );

      if (existing) {
        return currentItems.map((item) =>
          Number(item.menu_item_id) === Number(dish.id)
            ? {
                ...item,
                quantity: Math.min(50, item.quantity + quantity),
              }
            : item,
        );
      }

      return [
        ...currentItems,
        {
          menu_item_id: Number(dish.id),
          name: dish.name,
          price: Number(dish.price),
          quantity,
        },
      ];
    });

    setSelectedQuantity(1);
    setSuccess(`${dish.name} added to the order.`);
  }

  function changeQuantity(menuItemId, value) {
    const quantity = Number(value);

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      return;
    }

    setCartItems((currentItems) =>
      currentItems.map((item) =>
        item.menu_item_id === menuItemId ? { ...item, quantity } : item,
      ),
    );
  }

  function removeDish(menuItemId) {
    setCartItems((currentItems) =>
      currentItems.filter((item) => item.menu_item_id !== menuItemId),
    );
  }

  const subtotal = cartItems.reduce(
    (total, item) => total + item.price * item.quantity,
    0,
  );

  const cartCount = cartItems.reduce(
    (total, item) => total + item.quantity,
    0,
  );

  async function handleCreateOrder(event) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (cartItems.length === 0) {
      setError("Add at least one dish to the order.");
      return;
    }

    if (orderType === "delivery" && !deliveryAddress.trim()) {
      setError("Enter the delivery address.");
      return;
    }

    setSaving(true);

    try {
      const payload = {
        source: "admin",
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        customer_email: customerEmail.trim(),
        order_type: orderType,
        table_number: orderType === "dine_in" ? tableNumber.trim() : "",
        delivery_address:
          orderType === "delivery" ? deliveryAddress.trim() : "",
        payment_method: paymentMethod,
        notes: notes.trim(),
        items: cartItems.map((item) => ({
          menu_item_id: item.menu_item_id,
          quantity: item.quantity,
        })),
      };

      const result = await apiRequest("create-order.php", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setSuccess(`Order #${result.order.id} was created successfully.`);

      setCustomerName("");
      setCustomerPhone("");
      setCustomerEmail("");
      setOrderType("dine_in");
      setTableNumber("");
      setDeliveryAddress("");
      setPaymentMethod("");
      setNotes("");
      setSelectedQuantity(1);
      setActiveCategory("all");
      setDishSearch("");
      setCartItems([]);

      await loadData();
    } catch (err) {
      setError(err.message || "Could not create the order.");
    } finally {
      setSaving(false);
    }
  }

  async function updateOrderStatus(orderId, newStatus) {
    setError("");
    setSuccess("");
    setUpdatingOrderId(orderId);

    try {
      await apiRequest("admin-update-order.php", {
        method: "POST",
        body: JSON.stringify({
          order_id: orderId,
          order_status: newStatus,
        }),
      });

      setSuccess(`Order #${orderId} status updated.`);
      await loadData();
    } catch (err) {
      setError(err.message || "Could not update the order.");
    } finally {
      setUpdatingOrderId(null);
    }
  }

  async function updatePaymentStatus(orderId, newPaymentStatus) {
    setError("");
    setSuccess("");
    setUpdatingPaymentId(orderId);

    try {
      await apiRequest("admin-update-order.php", {
        method: "POST",
        body: JSON.stringify({
          order_id: orderId,
          payment_status: newPaymentStatus,
        }),
      });

      setSuccess(`Order #${orderId} payment marked as ${newPaymentStatus}.`);
      await loadData();
    } catch (err) {
      setError(err.message || "Could not update the payment status.");
    } finally {
      setUpdatingPaymentId(null);
    }
  }

  const filteredOrders = orders.filter((order) => {
    const searchText = search.trim().toLowerCase();

    const matchesSearch =
      !searchText ||
      String(order.id).includes(searchText) ||
      String(order.customer_name || "")
        .toLowerCase()
        .includes(searchText) ||
      String(order.customer_phone || "").includes(searchText);

    const matchesStatus =
      statusFilter === "all" || order.order_status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const pendingCount = orders.filter(
    (order) => order.order_status === "pending",
  ).length;

  const preparingCount = orders.filter(
    (order) => order.order_status === "preparing",
  ).length;

  const completedCount = orders.filter(
    (order) => order.order_status === "completed",
  ).length;

  function handleExportOrders() {
    if (!Array.isArray(filteredOrders) || filteredOrders.length === 0) return;

    const dateStamp = new Date().toISOString().slice(0, 10);
    const rows = filteredOrders.map((order) => ({
      order_id: order.id,
      customer_name: order.customer_name ?? "",
      customer_phone: order.customer_phone ?? "",
      order_type: order.order_type ?? "",
      order_status: order.order_status ?? "pending",
      payment_status: order.payment_status ?? "unpaid",
      total_amount_ksh: Number(order.total_amount || 0),
      created_at: order.created_at ?? "",
    }));

    const headers = Object.keys(rows[0]);
    const formatHeader = (key) =>
      key.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());

    const escapeCell = (value) => {
      let str = value === null || value === undefined ? "" : String(value);
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }
      const escaped = str.replace(/"/g, '""');
      return /[",\n\r]/.test(escaped) ? `"${escaped}"` : escaped;
    };

    const lines = [
      "sep=,",
      headers.map(formatHeader).map(escapeCell).join(","),
      ...rows.map((row) => headers.map((col) => escapeCell(row[col])).join(",")),
    ];

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ember-house-orders-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setSuccess(`Exported ${rows.length} orders to CSV.`);
  }

  const receiptItems = Array.isArray(receiptOrder?.items)
    ? receiptOrder.items
    : [];
  const receiptSubtotal = receiptItems.reduce(
    (sum, item) =>
      sum +
      Number(
        item.subtotal ?? Number(item.price || 0) * Number(item.quantity || 1),
      ),
    0,
  );
  const receiptTotal = Number(receiptOrder?.total_amount ?? receiptSubtotal);
  const receiptDeliveryFee = Math.max(0, receiptTotal - receiptSubtotal);

  return (
    <div className="order-management">
      <div className="order-page-heading">
        <div>
          <span className="order-eyebrow">EMBER HOUSE / ADMINISTRATION</span>
          <h2>Order Management</h2>
          <p>Create customer orders and monitor their progress.</p>
        </div>

        <div className="order-heading-actions">
          <button
            type="button"
            className="order-export-button"
            onClick={handleExportOrders}
            disabled={loading || filteredOrders.length === 0}
          >
            Export CSV
          </button>
          <button
            type="button"
            className="order-refresh-button"
            onClick={loadData}
            disabled={
              loading ||
              updatingOrderId !== null ||
              updatingPaymentId !== null
            }
          >
            {loading ? "Refreshing..." : "Refresh orders"}
          </button>
        </div>
      </div>

      {error && <div className="order-alert order-alert-error">{error}</div>}

      {success && (
        <div className="order-alert order-alert-success">{success}</div>
      )}

      <div className="order-stat-grid">
        <div className="order-stat-card">
          <span>Total orders</span>
          <strong>{orders.length}</strong>
        </div>

        <div className="order-stat-card">
          <span>Pending</span>
          <strong>{pendingCount}</strong>
        </div>

        <div className="order-stat-card">
          <span>Preparing</span>
          <strong>{preparingCount}</strong>
        </div>

        <div className="order-stat-card">
          <span>Completed</span>
          <strong>{completedCount}</strong>
        </div>
      </div>

      <div className="order-tabs" role="tablist" aria-label="Order sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "create"}
          className={activeTab === "create" ? "order-tab active" : "order-tab"}
          onClick={() => setActiveTab("create")}
        >
          Create order
          {cartCount > 0 && <span className="order-tab-count">{cartCount}</span>}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "orders"}
          className={activeTab === "orders" ? "order-tab active" : "order-tab"}
          onClick={() => setActiveTab("orders")}
        >
          All orders
          <span className="order-tab-count">{orders.length}</span>
        </button>
      </div>

      {activeTab === "create" && (
        <div className="order-tab-panel">
          <section className="order-panel">
            <div className="order-panel-heading">
              <div>
                <h3>Create an order</h3>
                <p>Enter the customer&apos;s details and add dishes.</p>
              </div>
            </div>

            <form onSubmit={handleCreateOrder}>
              <div className="order-form-grid">
                <label>
                  Customer name *
                  <input
                    type="text"
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                    maxLength={100}
                    required
                    placeholder="Customer's full name"
                  />
                </label>

                <label>
                  Phone number *
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(event) => setCustomerPhone(event.target.value)}
                    maxLength={30}
                    required
                    placeholder="Customer's phone number"
                  />
                </label>

                <label>
                  Email address
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(event) => setCustomerEmail(event.target.value)}
                    maxLength={255}
                    placeholder="Optional"
                  />
                </label>

                <label>
                  Order type *
                  <select
                    value={orderType}
                    onChange={(event) => setOrderType(event.target.value)}
                  >
                    {ORDER_TYPES.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                </label>

                {orderType === "dine_in" && (
                  <label>
                    Table number
                    <input
                      type="text"
                      value={tableNumber}
                      onChange={(event) => setTableNumber(event.target.value)}
                      maxLength={20}
                      placeholder="e.g. Table 4"
                    />
                  </label>
                )}

                {orderType === "delivery" && (
                  <label className="order-full-width">
                    Delivery address *
                    <textarea
                      value={deliveryAddress}
                      onChange={(event) =>
                        setDeliveryAddress(event.target.value)
                      }
                      maxLength={2000}
                      required
                      rows={3}
                      placeholder="Enter the complete delivery address"
                    />
                  </label>
                )}

                <label>
                  Payment method
                  <select
                    value={paymentMethod}
                    onChange={(event) => setPaymentMethod(event.target.value)}
                  >
                    <option value="">Not specified</option>
                    <option value="Cash">Cash</option>
                    <option value="M-Pesa">M-Pesa</option>
                    <option value="Card">Card</option>
                  </select>
                </label>

                <label className="order-full-width">
                  Order notes
                  <textarea
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    maxLength={2000}
                    rows={2}
                    placeholder="Special instructions (optional)"
                  />
                </label>
              </div>

              <div className="order-add-dish">
                <div className="order-dish-heading">
                  <div>
                    <h4>Add dishes</h4>
                    <p>Browse the menu by category or search for a dish.</p>
                  </div>

                  <label className="order-quantity-control">
                    Quantity to add
                    <input
                      type="number"
                      min="1"
                      max="50"
                      value={selectedQuantity}
                      onChange={(event) =>
                        setSelectedQuantity(event.target.value)
                      }
                    />
                  </label>
                </div>

                <input
                  className="order-dish-search"
                  type="search"
                  value={dishSearch}
                  onChange={(event) => setDishSearch(event.target.value)}
                  placeholder="Search dishes by name or description..."
                  aria-label="Search available dishes"
                />

                <div
                  className="order-category-tabs"
                  aria-label="Dish categories"
                >
                  <button
                    type="button"
                    className={
                      activeCategory === "all"
                        ? "order-category-tab active"
                        : "order-category-tab"
                    }
                    onClick={() => setActiveCategory("all")}
                    aria-pressed={activeCategory === "all"}
                  >
                    All dishes
                    <span>{menuItems.length}</span>
                  </button>

                  {categories.map((category) => {
                    const count = menuItems.filter(
                      (dish) => getCategoryKey(dish) === category.key,
                    ).length;

                    return (
                      <button
                        type="button"
                        key={category.key}
                        className={
                          activeCategory === category.key
                            ? "order-category-tab active"
                            : "order-category-tab"
                        }
                        onClick={() => setActiveCategory(category.key)}
                        aria-pressed={activeCategory === category.key}
                      >
                        {category.name}
                        <span>{count}</span>
                      </button>
                    );
                  })}
                </div>

                {loading ? (
                  <p className="order-muted">Loading available dishes...</p>
                ) : menuItems.length === 0 ? (
                  <p className="order-muted">
                    No available dishes were found in the menu.
                  </p>
                ) : visibleMenuItems.length === 0 ? (
                  <p className="order-empty-dishes">
                    No dishes found. Try another category or search term.
                  </p>
                ) : (
                  <div className="order-dish-grid">
                    {visibleMenuItems.map((dish) => (
                      <article className="order-dish-card" key={dish.id}>
                        <div className="order-dish-card-top">
                          <span className="order-dish-category">
                            {dish.category || "Uncategorized"}
                          </span>
                          <span className="order-dish-available">
                            Available
                          </span>
                        </div>

                        <h5>{dish.name}</h5>

                        {dish.description && <p>{dish.description}</p>}

                        <div className="order-dish-card-bottom">
                          <strong>{formatMoney(dish.price)}</strong>

                          <button
                            type="button"
                            onClick={() => addDish(dish.id)}
                          >
                            <span>+</span> Add
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              <div className="order-cart">
                <h4>Order items</h4>

                {cartItems.length === 0 ? (
                  <p className="order-empty-cart">No dishes added yet.</p>
                ) : (
                  <div className="order-cart-list">
                    {cartItems.map((item) => (
                      <div className="order-cart-row" key={item.menu_item_id}>
                        <div className="order-cart-name">
                          <strong>{item.name}</strong>
                          <span>{formatMoney(item.price)} each</span>
                        </div>

                        <input
                          type="number"
                          min="1"
                          max="50"
                          value={item.quantity}
                          onChange={(event) =>
                            changeQuantity(item.menu_item_id, event.target.value)
                          }
                          aria-label={`Quantity for ${item.name}`}
                        />

                        <strong>
                          {formatMoney(item.price * item.quantity)}
                        </strong>

                        <button
                          type="button"
                          className="order-remove-button"
                          onClick={() => removeDish(item.menu_item_id)}
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="order-total-area">
                  <div>
                    <span>Subtotal</span>
                    <strong>{formatMoney(subtotal)}</strong>
                  </div>

                  <div>
                    <span>Delivery fee</span>
                    <strong>{formatMoney(0)}</strong>
                  </div>

                  <div className="order-grand-total">
                    <span>Total</span>
                    <strong>{formatMoney(subtotal)}</strong>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="order-submit-button"
                disabled={saving || cartItems.length === 0}
              >
                {saving ? "Creating order..." : "Create order"}
              </button>
            </form>
          </section>
        </div>
      )}

      {activeTab === "orders" && (
        <div className="order-tab-panel">
          <section className="order-panel">
            <div className="order-panel-heading">
              <div>
                <h3>All orders</h3>
                <p>Review orders and update their preparation status.</p>
              </div>
            </div>

            <div className="order-filter-row">
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search order number, customer or phone"
              />

              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="all">All statuses</option>
                {ORDER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status.charAt(0).toUpperCase() + status.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            {loading ? (
              <p className="order-loading">Loading orders...</p>
            ) : filteredOrders.length === 0 ? (
              <div className="order-empty-state">
                <p className="order-empty-list">No orders match your search.</p>
                {(search || statusFilter !== "all") && (
                  <button
                    type="button"
                    className="order-export-button"
                    onClick={() => {
                      setSearch("");
                      setStatusFilter("all");
                    }}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <div className="order-list">
                {filteredOrders.map((order) => (
                  <article
                    className={`order-record order-record--${order.order_status || "pending"}`}
                    key={order.id}
                  >
                    <div className="order-record-top">
                      <div>
                        <span className="order-number">ORDER #{order.id}</span>
                        <h4>{order.customer_name}</h4>
                        <p>{order.customer_phone}</p>
                      </div>

                      <div className="order-record-total">
                        <strong>{formatMoney(order.total_amount)}</strong>
                        <span>{formatDate(order.created_at)}</span>
                        <div className="order-record-receipt-actions">
                          <button
                            type="button"
                            className="order-receipt-button"
                            onClick={() => openReceipt(order, "customer")}
                          >
                            Receipt
                          </button>
                          <button
                            type="button"
                            className="order-receipt-button"
                            onClick={() => openReceipt(order, "kitchen")}
                          >
                            Kitchen ticket
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="order-record-details">
                      <span>
                        Type:{" "}
                        {ORDER_TYPES.find(
                          (type) => type.value === order.order_type,
                        )?.label || order.order_type}
                      </span>

                      <span>
                        Source: {order.source === "admin" ? "Admin" : "Online"}
                      </span>

                      <span
                        className={`order-payment-pill order-payment-pill--${order.payment_status || "unpaid"}`}
                      >
                        Payment: {order.payment_status || "unpaid"}
                      </span>
                    </div>

                    {order.order_type === "dine_in" && order.table_number && (
                      <p className="order-location">
                        Table: {order.table_number}
                      </p>
                    )}

                    {order.order_type === "delivery" &&
                      order.delivery_address && (
                        <p className="order-location">
                          Delivery: {order.delivery_address}
                        </p>
                      )}

                    <div className="order-record-items">
                      <strong>Items</strong>

                      {(order.items || []).map((item) => (
                        <div key={item.id}>
                          <span>
                            {item.quantity} × {item.item_name}
                          </span>
                          <span>{formatMoney(item.subtotal)}</span>
                        </div>
                      ))}
                    </div>

                    {order.notes && (
                      <p className="order-record-notes">Notes: {order.notes}</p>
                    )}

                    <div className="order-status-controls">
                      <div className="order-status-control">
                        <label htmlFor={`order-status-${order.id}`}>
                          Order status
                        </label>

                        <select
                          id={`order-status-${order.id}`}
                          value={order.order_status}
                          disabled={
                            updatingOrderId === order.id ||
                            updatingPaymentId === order.id
                          }
                          onChange={(event) =>
                            updateOrderStatus(order.id, event.target.value)
                          }
                        >
                          {ORDER_STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {status.charAt(0).toUpperCase() + status.slice(1)}
                            </option>
                          ))}
                        </select>

                        {updatingOrderId === order.id && (
                          <span className="order-updating">Updating...</span>
                        )}
                      </div>

                      <div className="order-status-control">
                        <label htmlFor={`payment-status-${order.id}`}>
                          Payment status
                        </label>

                        <select
                          id={`payment-status-${order.id}`}
                          value={order.payment_status || "unpaid"}
                          disabled={
                            updatingOrderId === order.id ||
                            updatingPaymentId === order.id
                          }
                          onChange={(event) =>
                            updatePaymentStatus(order.id, event.target.value)
                          }
                        >
                          {PAYMENT_STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {status.charAt(0).toUpperCase() + status.slice(1)}
                            </option>
                          ))}
                        </select>

                        {updatingPaymentId === order.id && (
                          <span className="order-updating">Updating...</span>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {receiptOrder && (
        <div
          className="order-receipt-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-receipt-title"
          onClick={closeReceipt}
        >
          <div
            className={`order-receipt-modal order-receipt-modal--${receiptMode}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="order-receipt-toolbar no-print">
              <div
                className="order-receipt-modes"
                role="tablist"
                aria-label="Receipt format"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={receiptMode === "customer"}
                  className={
                    receiptMode === "customer"
                      ? "order-receipt-mode active"
                      : "order-receipt-mode"
                  }
                  onClick={() => setReceiptMode("customer")}
                >
                  Customer receipt
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={receiptMode === "kitchen"}
                  className={
                    receiptMode === "kitchen"
                      ? "order-receipt-mode active"
                      : "order-receipt-mode"
                  }
                  onClick={() => setReceiptMode("kitchen")}
                >
                  Kitchen ticket
                </button>
              </div>

              <div className="order-receipt-actions">
                <button
                  type="button"
                  className="order-submit-button"
                  onClick={handlePrintReceipt}
                >
                  Print
                </button>
                <button
                  type="button"
                  className="order-export-button"
                  onClick={closeReceipt}
                >
                  Close
                </button>
              </div>
            </div>

            <div className="order-receipt-sheet">
              <div className="order-receipt-header">
                <span className="order-receipt-tag">
                  {receiptMode === "kitchen"
                    ? "KITCHEN PREP TICKET"
                    : "CUSTOMER RECEIPT"}
                </span>
                <h3 id="order-receipt-title">EMBER HOUSE</h3>
                <p>
                  Order #{receiptOrder.id}
                  {receiptOrder.created_at
                    ? ` · ${formatDate(receiptOrder.created_at)}`
                    : ""}
                </p>
              </div>

              <div className="order-receipt-meta">
                <div>
                  <span>Guest</span>
                  <strong>{receiptOrder.customer_name || "Walk-in Guest"}</strong>
                </div>
                <div>
                  <span>Service</span>
                  <strong>
                    {ORDER_TYPES.find(
                      (type) => type.value === receiptOrder.order_type,
                    )?.label ||
                      receiptOrder.order_type ||
                      "Dine-in"}
                    {receiptOrder.order_type === "dine_in" &&
                    receiptOrder.table_number
                      ? ` · ${receiptOrder.table_number}`
                      : ""}
                  </strong>
                </div>
                <div>
                  <span>Status</span>
                  <strong>{receiptOrder.order_status || "pending"}</strong>
                </div>
                {receiptMode === "customer" && (
                  <div>
                    <span>Payment</span>
                    <strong>
                      {receiptOrder.payment_status || "unpaid"}
                      {receiptOrder.payment_method
                        ? ` (${receiptOrder.payment_method})`
                        : ""}
                    </strong>
                  </div>
                )}
              </div>

              {receiptOrder.order_type === "delivery" &&
                receiptOrder.delivery_address && (
                  <div className="order-receipt-notes">
                    <strong>Delivery Address:</strong>{" "}
                    {receiptOrder.delivery_address}
                  </div>
                )}

              <div className="order-receipt-items">
                <div className="order-receipt-items-head">
                  <span>Item</span>
                  <span>Qty</span>
                  {receiptMode === "customer" && <span>Total</span>}
                </div>

                {receiptItems.map((item, index) => {
                  const qty = Number(item.quantity || 1);
                  const lineTotal =
                    item.subtotal !== undefined
                      ? Number(item.subtotal)
                      : Number(item.price || 0) * qty;

                  return (
                    <div
                      key={item.id || `${item.item_name}-${index}`}
                      className="order-receipt-item-row"
                    >
                      <div>
                        <strong>{item.item_name || item.name || "Dish"}</strong>
                        {item.notes && <small>Note: {item.notes}</small>}
                      </div>
                      <span>×{qty}</span>
                      {receiptMode === "customer" && (
                        <strong>{formatMoney(lineTotal)}</strong>
                      )}
                    </div>
                  );
                })}
              </div>

              {receiptOrder.notes && (
                <div className="order-receipt-notes">
                  <strong>Order Notes:</strong> {receiptOrder.notes}
                </div>
              )}

              {receiptMode === "customer" ? (
                <div className="order-receipt-totals">
                  <div>
                    <span>Subtotal</span>
                    <span>{formatMoney(receiptSubtotal)}</span>
                  </div>
                  {receiptDeliveryFee > 0 && (
                    <div>
                      <span>Delivery fee</span>
                      <span>{formatMoney(receiptDeliveryFee)}</span>
                    </div>
                  )}
                  <div className="order-receipt-grand">
                    <span>Total</span>
                    <strong>{formatMoney(receiptTotal)}</strong>
                  </div>
                </div>
              ) : (
                <div className="order-receipt-kitchen-footer">
                  Fire immediately · Confirm plating before handoff
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default OrderManagement;