import { useEffect, useMemo, useState } from "react";
import "./MenuManagement.css";

const API = "http://localhost/ember-house-api";

const emptyForm = {
  name: "",
  category_id: "",
  price: "",
  description: "",
  is_available: true,
  image: null,
};

const emptyCategoryForm = {
  name: "",
  description: "",
  sort_order: "0",
  is_active: true,
};

function formatPrice(price) {
  return `KSh ${Number(price).toLocaleString("en-KE")}`;
}

function formatCsvHeader(key) {
  return String(key)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function downloadCsv(filename, rows) {
  if (!Array.isArray(rows) || rows.length === 0) return;

  const keys = Object.keys(rows[0]);
  const headers = keys.map(formatCsvHeader);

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
    headers.map(escapeCell).join(","),
    ...rows.map((row) => keys.map((col) => escapeCell(row[col])).join(",")),
  ];

  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getImageUrl(imagePath) {
  if (!imagePath) return "";

  if (imagePath.startsWith("http://") || imagePath.startsWith("https://")) {
    return imagePath;
  }

  return `${API}/${imagePath.replace(/^\/+/, "")}`;
}

function errorMessage(err) {
  if (err instanceof TypeError) {
    return "Could not contact the server. Check Apache and try again.";
  }

  return err.message || "Something went wrong.";
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API}/${path}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
    ...options,
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error("The server sent an unexpected reply.");
  }

  if (!response.ok || data.success !== true) {
    throw new Error(data.message || "Something went wrong.");
  }

  return data;
}

function postForm(path, fields) {
  const body = new FormData();

  Object.entries(fields).forEach(([key, value]) => {
    if (value === null || value === undefined) return;

    body.append(
      key,
      typeof File !== "undefined" && value instanceof File
        ? value
        : String(value),
    );
  });

  return apiRequest(path, {
    method: "POST",
    body,
  });
}

function MenuForm({
  form,
  currentImage,
  categories,
  categoriesError,
  isEditing,
  saving,
  formError,
  onChange,
  onSubmit,
  onCancel,
}) {
  const [previewUrl, setPreviewUrl] = useState("");

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const displayedImage = previewUrl || getImageUrl(currentImage);

  return (
    <form className="menu-form" onSubmit={onSubmit}>
      <h3 className="menu-form-title">
        {isEditing ? "Edit dish" : "Add a new dish"}
      </h3>

      <div className="menu-form-grid">
        <div className="menu-field menu-field-wide">
          <label htmlFor="menu-name">Dish name</label>
          <input
            id="menu-name"
            type="text"
            className="menu-input"
            maxLength={150}
            value={form.name}
            onChange={(event) => onChange("name", event.target.value)}
            disabled={saving}
          />
        </div>

        <div className="menu-field">
          <label htmlFor="menu-category">Category</label>
          <select
            id="menu-category"
            className="menu-input"
            value={form.category_id}
            onChange={(event) => onChange("category_id", event.target.value)}
            disabled={saving}
          >
            <option value="">Choose a category</option>
            {categories.map((category) => (
              <option
                key={category.id}
                value={category.id}
                disabled={
                  !category.is_active &&
                  Number(form.category_id) !== Number(category.id)
                }
              >
                {category.name}
                {!category.is_active ? " (Inactive)" : ""}
              </option>
            ))}
          </select>

          {categoriesError && (
            <small role="alert" className="menu-field-error">
              {categoriesError}
            </small>
          )}
        </div>

        <div className="menu-field">
          <label htmlFor="menu-price">Price (KSh)</label>
          <input
            id="menu-price"
            type="number"
            min="0"
            step="0.01"
            className="menu-input"
            value={form.price}
            onChange={(event) => onChange("price", event.target.value)}
            disabled={saving}
          />
        </div>

        <div className="menu-field menu-field-wide">
          <label htmlFor="menu-description">Description</label>
          <textarea
            id="menu-description"
            rows={3}
            className="menu-input"
            value={form.description}
            onChange={(event) => onChange("description", event.target.value)}
            disabled={saving}
          />
        </div>

        <div className="menu-field menu-field-wide">
          <label htmlFor="menu-image">
            {isEditing
              ? "Change dish photograph"
              : "Dish photograph (optional)"}
          </label>

          {displayedImage ? (
            <div style={{ marginBottom: "12px" }}>
              <img
                src={displayedImage}
                alt={`${form.name || "Dish"} photograph`}
                style={{
                  display: "block",
                  width: "100%",
                  maxWidth: "280px",
                  height: "180px",
                  objectFit: "cover",
                  borderRadius: "8px",
                  marginBottom: "8px",
                }}
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />

              <small>
                {form.image
                  ? "Preview of your replacement photograph"
                  : "Current dish photograph"}
              </small>
            </div>
          ) : (
            <p>
              <small>No photograph uploaded for this dish yet.</small>
            </p>
          )}

          <input
            id="menu-image"
            type="file"
            className="menu-input"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              const file = event.target.files?.[0] || null;
              onChange("image", file);
              setPreviewUrl(file ? URL.createObjectURL(file) : "");
            }}
            disabled={saving}
          />

          <small>JPG, PNG or WebP. Maximum size: 5 MB.</small>

          {form.image && (
            <small style={{ display: "block", marginTop: "6px" }}>
              Selected: {form.image.name}
            </small>
          )}

          {isEditing && (
            <small style={{ display: "block", marginTop: "6px" }}>
              Leave this empty to keep the current photograph.
            </small>
          )}
        </div>
      </div>

      <label className="menu-check" htmlFor="menu-available">
        <input
          id="menu-available"
          type="checkbox"
          checked={form.is_available}
          onChange={(event) => onChange("is_available", event.target.checked)}
          disabled={saving}
        />
        Show on customer menu
      </label>

      {formError && (
        <p role="alert" className="admin-update-error">
          {formError}
        </p>
      )}

      <div className="menu-form-actions">
        <button
          type="submit"
          className="admin-primary-button"
          disabled={saving}
        >
          {saving ? "Saving..." : isEditing ? "Save changes" : "Save dish"}
        </button>

        <button
          type="button"
          className="admin-primary-button menu-btn-secondary"
          onClick={onCancel}
          disabled={saving}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function MenuTable({
  items,
  busy,
  togglingId,
  deletingId,
  onEdit,
  onToggle,
  onDelete,
}) {
  return (
    <div className="admin-reservations-table-wrap">
      <table className="admin-reservations-table menu-table">
        <thead>
          <tr>
            <th>Dish</th>
            <th>Category</th>
            <th>Price</th>
            <th>Customer menu</th>
            <th>Actions</th>
          </tr>
        </thead>

        <tbody>
          {items.map((item) => (
            <tr
              key={item.id}
              className={
                item.is_available ? "menu-row-visible" : "menu-row-hidden"
              }
            >
              <td>
                <div className="menu-dish-name">{item.name}</div>
                <div className="menu-dish-desc">
                  {item.description || "—"}
                </div>
              </td>

              <td>
                <span className="menu-category">{item.category || "—"}</span>
              </td>

              <td className="menu-price">{formatPrice(item.price)}</td>

              <td>
                <span
                  className={`admin-reservation-status ${
                    item.is_available ? "status-confirmed" : "status-cancelled"
                  }`}
                >
                  {item.is_available ? "Visible" : "Hidden"}
                </span>
              </td>

              <td>
                <div className="menu-actions">
                  <button
                    type="button"
                    className="admin-primary-button menu-btn-small"
                    disabled={busy}
                    onClick={() => onEdit(item)}
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    className="admin-primary-button menu-btn-small menu-btn-secondary"
                    disabled={busy}
                    onClick={() => onToggle(item)}
                  >
                    {togglingId === item.id
                      ? "Saving..."
                      : item.is_available
                        ? "Hide"
                        : "Show"}
                  </button>

                  <button
                    type="button"
                    className="admin-primary-button menu-btn-small menu-btn-danger"
                    disabled={busy}
                    onClick={() => onDelete(item)}
                  >
                    {deletingId === item.id ? "Deleting..." : "Delete"}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CategoryManagement({
  categories,
  filteredCategories,
  search,
  onSearchChange,
  onClearSearch,
  loading,
  saving,
  togglingId,
  deletingId,
  form,
  editingId,
  showForm,
  formError,
  onFormChange,
  onAdd,
  onEdit,
  onCancel,
  onSubmit,
  onToggle,
  onDelete,
}) {
  const busy = saving || togglingId !== null || deletingId !== null;

  return (
    <section className="menu-category-panel">
      <div className="admin-panel-heading" style={{ marginBottom: "16px" }}>
        <div>
          <h3>Category Management</h3>
          <p>Create and organise the sections of your restaurant menu.</p>
        </div>

        <button
          type="button"
          className="admin-primary-button"
          onClick={onAdd}
          disabled={busy}
        >
          {showForm ? "Close form" : "Add category"}
        </button>
      </div>

      {showForm && (
        <form className="menu-form" onSubmit={onSubmit}>
          <h4 className="menu-form-title">
            {editingId !== null ? "Edit category" : "Add a category"}
          </h4>

          <div className="menu-form-grid">
            <div className="menu-field">
              <label htmlFor="category-name">Category name</label>
              <input
                id="category-name"
                type="text"
                className="menu-input"
                maxLength={100}
                value={form.name}
                onChange={(event) => onFormChange("name", event.target.value)}
                disabled={saving}
                required
              />
            </div>

            <div className="menu-field">
              <label htmlFor="category-order">Display order</label>
              <input
                id="category-order"
                type="number"
                min="0"
                step="1"
                className="menu-input"
                value={form.sort_order}
                onChange={(event) =>
                  onFormChange("sort_order", event.target.value)
                }
                disabled={saving}
              />
              <small>Lower numbers appear first.</small>
            </div>

            <div className="menu-field menu-field-wide">
              <label htmlFor="category-description">Description</label>
              <textarea
                id="category-description"
                rows={3}
                className="menu-input"
                value={form.description}
                onChange={(event) =>
                  onFormChange("description", event.target.value)
                }
                disabled={saving}
              />
            </div>
          </div>

          <label className="menu-check" htmlFor="category-active">
            <input
              id="category-active"
              type="checkbox"
              checked={form.is_active}
              onChange={(event) =>
                onFormChange("is_active", event.target.checked)
              }
              disabled={saving}
            />
            Active category
          </label>

          {formError && (
            <p className="admin-update-error" role="alert">
              {formError}
            </p>
          )}

          <div className="menu-form-actions">
            <button
              type="submit"
              className="admin-primary-button"
              disabled={saving}
            >
              {saving
                ? "Saving..."
                : editingId !== null
                  ? "Save category"
                  : "Create category"}
            </button>

            <button
              type="button"
              className="admin-primary-button menu-btn-secondary"
              onClick={onCancel}
              disabled={saving}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {categories.length > 0 && (
        <div className="menu-filter-bar menu-filter-bar--categories">
          <input
            type="search"
            className="menu-input menu-filter-input"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search categories by name or description..."
            aria-label="Search categories"
          />
        </div>
      )}

      {loading ? (
        <p>Loading categories...</p>
      ) : categories.length === 0 ? (
        <p>No categories found. Create your first category.</p>
      ) : filteredCategories.length === 0 ? (
        <div className="menu-empty-state">
          <p>No categories match your search.</p>
          {search.trim() && (
            <button
              type="button"
              className="admin-secondary-button"
              onClick={onClearSearch}
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="admin-reservations-table-wrap">
          <table className="admin-reservations-table menu-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Description</th>
                <th>Order</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredCategories.map((category) => (
                <tr key={category.id}>
                  <td>
                    <div className="menu-dish-name">{category.name}</div>
                  </td>
                  <td>{category.description || "—"}</td>
                  <td>{category.sort_order}</td>
                  <td>
                    <span
                      className={`admin-reservation-status ${
                        category.is_active
                          ? "status-confirmed"
                          : "status-cancelled"
                      }`}
                    >
                      {category.is_active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>
                    <div className="menu-actions">
                      <button
                        type="button"
                        className="admin-primary-button menu-btn-small"
                        disabled={busy}
                        onClick={() => onEdit(category)}
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        className="admin-primary-button menu-btn-small menu-btn-secondary"
                        disabled={busy}
                        onClick={() => onToggle(category)}
                      >
                        {togglingId === category.id
                          ? "Saving..."
                          : category.is_active
                            ? "Deactivate"
                            : "Activate"}
                      </button>

                      <button
                        type="button"
                        className="admin-primary-button menu-btn-small menu-btn-danger"
                        disabled={busy}
                        onClick={() => onDelete(category)}
                      >
                        {deletingId === category.id
                          ? "Deleting..."
                          : "Delete"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function MenuManagement() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  const [togglingId, setTogglingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");

  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoriesError, setCategoriesError] = useState("");
  const [categoryRefresh, setCategoryRefresh] = useState(0);
  const [categorySearch, setCategorySearch] = useState("");

  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState(null);
  const [categoryForm, setCategoryForm] = useState(emptyCategoryForm);
  const [categorySaving, setCategorySaving] = useState(false);
  const [categoryFormError, setCategoryFormError] = useState("");
  const [categoryTogglingId, setCategoryTogglingId] = useState(null);
  const [categoryDeletingId, setCategoryDeletingId] = useState(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [currentImage, setCurrentImage] = useState("");

  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  // Dish filters
  const [itemSearch, setItemSearch] = useState("");
  const [itemCategoryFilter, setItemCategoryFilter] = useState("all");
  const [itemAvailabilityFilter, setItemAvailabilityFilter] = useState("all");

  const categoryBusy =
    categorySaving ||
    categoryTogglingId !== null ||
    categoryDeletingId !== null;

  const busy =
    togglingId !== null ||
    deletingId !== null ||
    saving ||
    categoryBusy;

  const visibleCount = items.filter((item) => item.is_available).length;

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((category) =>
      [category.name, category.description].join(" ").toLowerCase().includes(q),
    );
  }, [categories, categorySearch]);

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return items.filter((item) => {
      const matchesAvailability =
        itemAvailabilityFilter === "all" ||
        (itemAvailabilityFilter === "visible" && Boolean(item.is_available)) ||
        (itemAvailabilityFilter === "hidden" && !item.is_available);

      const matchesCategory =
        itemCategoryFilter === "all" ||
        String(item.category_id ?? "") === itemCategoryFilter;

      const matchesSearch =
        !q ||
        [item.name, item.description, item.category]
          .join(" ")
          .toLowerCase()
          .includes(q);

      return matchesAvailability && matchesCategory && matchesSearch;
    });
  }, [items, itemSearch, itemCategoryFilter, itemAvailabilityFilter]);

  const hasItemFilters =
    Boolean(itemSearch.trim()) ||
    itemCategoryFilter !== "all" ||
    itemAvailabilityFilter !== "all";

  useEffect(() => {
    const controller = new AbortController();

    async function loadMenuItems() {
      setLoading(true);
      setError("");

      try {
        const data = await apiRequest("menu-items.php", {
          signal: controller.signal,
        });

        if (!Array.isArray(data.menu_items)) {
          throw new Error("The server returned an invalid menu list.");
        }

        setItems(data.menu_items);
      } catch (err) {
        if (err.name === "AbortError") return;
        setError(errorMessage(err));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadMenuItems();
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadCategories() {
      setCategoriesLoading(true);
      setCategoriesError("");

      try {
        const data = await apiRequest("menu-categories.php", {
          signal: controller.signal,
        });

        if (!Array.isArray(data.categories)) {
          throw new Error("The server returned an invalid category list.");
        }

        const normalisedCategories = data.categories.map((category) => ({
          ...category,
          id: Number(category.id),
          sort_order: Number(category.sort_order),
          is_active:
            category.is_active === true ||
            category.is_active === 1 ||
            category.is_active === "1",
        }));

        setCategories(normalisedCategories);
      } catch (err) {
        if (err.name === "AbortError") return;
        setCategoriesError(errorMessage(err));
      } finally {
        if (!controller.signal.aborted) {
          setCategoriesLoading(false);
        }
      }
    }

    loadCategories();
    return () => controller.abort();
  }, [categoryRefresh]);

  function clearMessages() {
    setMessage("");
    setActionError("");
  }

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function updateCategoryForm(field, value) {
    setCategoryForm((current) => ({ ...current, [field]: value }));
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setCurrentImage("");
    setForm(emptyForm);
    setFormError("");
  }

  function openAddForm() {
    clearMessages();
    setEditingId(null);
    setCurrentImage("");
    setForm(emptyForm);
    setFormError("");
    setShowForm(true);
  }

  function openEditForm(item) {
    clearMessages();
    setEditingId(item.id);
    setCurrentImage(item.image_url || "");
    setForm({
      name: item.name || "",
      category_id: String(item.category_id ?? ""),
      price: String(item.price ?? ""),
      description: item.description || "",
      is_available: Boolean(item.is_available),
      image: null,
    });
    setFormError("");
    setShowForm(true);
  }

  async function toggleAvailability(item) {
    const newValue = item.is_available ? "0" : "1";

    setTogglingId(item.id);
    clearMessages();

    try {
      const data = await postForm("toggle-menu-item.php", {
        id: item.id,
        is_available: newValue,
      });

      setItems((currentItems) =>
        currentItems.map((current) =>
          current.id === item.id
            ? { ...current, is_available: newValue === "1" }
            : current,
        ),
      );

      setMessage(`${item.name}: ${data.message}`);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setTogglingId(null);
    }
  }

  async function deleteItem(item) {
    const confirmed = window.confirm(
      `Delete "${item.name}" permanently? This cannot be undone.`,
    );
    if (!confirmed) return;

    setDeletingId(item.id);
    clearMessages();

    try {
      const data = await postForm("delete-menu-item.php", { id: item.id });
      if (editingId === item.id) closeForm();
      setItems((currentItems) =>
        currentItems.filter((current) => current.id !== item.id),
      );
      setMessage(`${item.name}: ${data.message}`);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSave(event) {
    event.preventDefault();
    setFormError("");
    clearMessages();

    if (form.name.trim() === "") {
      setFormError("Please enter the dish name.");
      return;
    }

    if (form.category_id === "") {
      setFormError("Please choose a category.");
      return;
    }

    if (
      form.price === "" ||
      !Number.isFinite(Number(form.price)) ||
      Number(form.price) < 0
    ) {
      setFormError("Please enter a valid price.");
      return;
    }

    if (form.image) {
      const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
      if (!allowedTypes.includes(form.image.type)) {
        setFormError("Please choose a JPG, PNG or WebP image.");
        return;
      }
      if (form.image.size > 5 * 1024 * 1024) {
        setFormError("The image must not exceed 5 MB.");
        return;
      }
    }

    setSaving(true);

    try {
      const fields = {
        name: form.name.trim(),
        category_id: form.category_id,
        price: form.price,
        description: form.description.trim(),
        is_available: form.is_available ? "1" : "0",
      };

      if (editingId !== null) fields.id = editingId;
      if (form.image) fields.image = form.image;

      const endpoint =
        editingId !== null ? "update-menu-item.php" : "add-menu-item.php";

      const data = await postForm(endpoint, fields);

      setMessage(`${fields.name}: ${data.message}`);
      closeForm();
      setRefresh((value) => value + 1);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function closeCategoryForm() {
    setShowCategoryForm(false);
    setEditingCategoryId(null);
    setCategoryForm(emptyCategoryForm);
    setCategoryFormError("");
  }

  function openAddCategoryForm() {
    clearMessages();
    setEditingCategoryId(null);
    setCategoryForm(emptyCategoryForm);
    setCategoryFormError("");
    setShowCategoryForm((current) => !current);
  }

  function openEditCategoryForm(category) {
    clearMessages();
    setEditingCategoryId(category.id);
    setCategoryForm({
      name: category.name || "",
      description: category.description || "",
      sort_order: String(category.sort_order ?? 0),
      is_active: Boolean(category.is_active),
    });
    setCategoryFormError("");
    setShowCategoryForm(true);
  }

  async function handleSaveCategory(event) {
    event.preventDefault();
    setCategoryFormError("");
    clearMessages();

    if (!categoryForm.name.trim()) {
      setCategoryFormError("Please enter a category name.");
      return;
    }

    const order = Number(categoryForm.sort_order);
    if (
      categoryForm.sort_order === "" ||
      !Number.isInteger(order) ||
      order < 0
    ) {
      setCategoryFormError(
        "Display order must be a whole number of zero or greater.",
      );
      return;
    }

    setCategorySaving(true);

    try {
      const fields = {
        name: categoryForm.name.trim(),
        description: categoryForm.description.trim(),
        sort_order: String(order),
        is_active: categoryForm.is_active ? "1" : "0",
      };

      let endpoint = "add-menu-category.php";
      if (editingCategoryId !== null) {
        endpoint = "update-menu-category.php";
        fields.id = editingCategoryId;
      }

      const data = await postForm(endpoint, fields);

      setMessage(data.message || "Category saved successfully.");
      closeCategoryForm();
      setCategoryRefresh((value) => value + 1);
    } catch (err) {
      setCategoryFormError(errorMessage(err));
    } finally {
      setCategorySaving(false);
    }
  }

  async function toggleCategory(category) {
    const newValue = category.is_active ? "0" : "1";

    setCategoryTogglingId(category.id);
    clearMessages();

    try {
      const data = await postForm("toggle-menu-category.php", {
        id: category.id,
        is_active: newValue,
      });

      setMessage(`${category.name}: ${data.message}`);
      setCategoryRefresh((value) => value + 1);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setCategoryTogglingId(null);
    }
  }

  async function deleteCategory(category) {
    const confirmed = window.confirm(
      `Delete the category "${category.name}" permanently? Categories containing dishes cannot be deleted.`,
    );
    if (!confirmed) return;

    setCategoryDeletingId(category.id);
    clearMessages();

    try {
      const data = await postForm("delete-menu-category.php", {
        id: category.id,
      });
      if (editingCategoryId === category.id) closeCategoryForm();
      setMessage(data.message || "Category deleted successfully.");
      setCategoryRefresh((value) => value + 1);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setCategoryDeletingId(null);
    }
  }

  function handleExportCsv() {
    if (filteredItems.length === 0) return;

    const dateStamp = new Date().toISOString().slice(0, 10);
    const rows = filteredItems.map((item) => ({
      id: item.id,
      name: item.name ?? "",
      category: item.category ?? "",
      price_ksh: Number(item.price || 0),
      visibility: item.is_available ? "visible" : "hidden",
      description: item.description ?? "",
    }));

    downloadCsv(`ember-house-menu-${dateStamp}.csv`, rows);
    setMessage(`Exported ${rows.length} menu items to CSV.`);
  }

  return (
    <section className="admin-panel menu-panel">
      <div className="admin-panel-heading">
        <div>
          <h2>Menu Management</h2>
          <p>Manage your menu categories and dishes.</p>
        </div>

        <div className="menu-toolbar">
          <button
            type="button"
            className="admin-secondary-button"
            onClick={handleExportCsv}
            disabled={loading || filteredItems.length === 0}
          >
            Export CSV
          </button>

          <button
            type="button"
            className="admin-primary-button"
            onClick={() => (showForm ? closeForm() : openAddForm())}
            disabled={busy}
          >
            {showForm ? "Close form" : "Add menu item"}
          </button>

          <button
            type="button"
            className="admin-primary-button menu-btn-secondary"
            onClick={() => {
              setRefresh((value) => value + 1);
              setCategoryRefresh((value) => value + 1);
            }}
            disabled={loading || categoriesLoading || busy}
          >
            {loading || categoriesLoading ? "Loading..." : "Refresh"}
          </button>
        </div>
      </div>

      {message && (
        <p className="admin-update-message" role="status">
          {message}
        </p>
      )}

      {actionError && (
        <p className="admin-update-error" role="alert">
          {actionError}
        </p>
      )}

      <CategoryManagement
        categories={categories}
        filteredCategories={filteredCategories}
        search={categorySearch}
        onSearchChange={setCategorySearch}
        onClearSearch={() => setCategorySearch("")}
        loading={categoriesLoading}
        saving={categorySaving}
        togglingId={categoryTogglingId}
        deletingId={categoryDeletingId}
        form={categoryForm}
        editingId={editingCategoryId}
        showForm={showCategoryForm}
        formError={categoryFormError}
        onFormChange={updateCategoryForm}
        onAdd={openAddCategoryForm}
        onEdit={openEditCategoryForm}
        onCancel={closeCategoryForm}
        onSubmit={handleSaveCategory}
        onToggle={toggleCategory}
        onDelete={deleteCategory}
      />

      <div className="menu-summary">
        <div className="menu-summary-card">
          <span>Total dishes</span>
          <strong>{items.length}</strong>
        </div>

        <div className="menu-summary-card">
          <span>Visible dishes</span>
          <strong>{visibleCount}</strong>
        </div>

        <div className="menu-summary-card">
          <span>Hidden dishes</span>
          <strong>{items.length - visibleCount}</strong>
        </div>
      </div>

      {showForm && (
        <MenuForm
          form={form}
          currentImage={currentImage}
          categories={categories}
          categoriesError={categoriesError}
          isEditing={editingId !== null}
          saving={saving}
          formError={formError}
          onChange={updateForm}
          onSubmit={handleSave}
          onCancel={closeForm}
        />
      )}

      {items.length > 0 && (
        <div className="menu-filter-bar">
          <input
            type="search"
            className="menu-input menu-filter-input"
            value={itemSearch}
            onChange={(event) => setItemSearch(event.target.value)}
            placeholder="Search dishes by name or description..."
            aria-label="Search menu items"
          />

          <select
            className="menu-input menu-filter-select"
            value={itemCategoryFilter}
            onChange={(event) => setItemCategoryFilter(event.target.value)}
            aria-label="Filter menu items by category"
          >
            <option value="all">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={String(category.id)}>
                {category.name}
              </option>
            ))}
          </select>

          <select
            className="menu-input menu-filter-select"
            value={itemAvailabilityFilter}
            onChange={(event) => setItemAvailabilityFilter(event.target.value)}
            aria-label="Filter menu items by visibility"
          >
            <option value="all">All visibility</option>
            <option value="visible">Visible only</option>
            <option value="hidden">Hidden only</option>
          </select>
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <p className="admin-reservation-result-count">
          Showing {filteredItems.length} of {items.length} dishes
        </p>
      )}

      {error && (
        <p className="admin-update-error" role="alert">
          {error}
        </p>
      )}

      {loading && items.length === 0 ? (
        <p>Loading menu items...</p>
      ) : items.length === 0 ? (
        <p>No menu items found. Add your first dish.</p>
      ) : filteredItems.length === 0 ? (
        <div className="menu-empty-state">
          <p>No dishes match your current filters.</p>
          {hasItemFilters && (
            <button
              type="button"
              className="admin-secondary-button"
              onClick={() => {
                setItemSearch("");
                setItemCategoryFilter("all");
                setItemAvailabilityFilter("all");
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <MenuTable
          items={filteredItems}
          busy={busy}
          togglingId={togglingId}
          deletingId={deletingId}
          onEdit={openEditForm}
          onToggle={toggleAvailability}
          onDelete={deleteItem}
        />
      )}
    </section>
  );
}

export default MenuManagement;