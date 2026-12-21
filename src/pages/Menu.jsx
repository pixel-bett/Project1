import { useEffect, useState } from "react";
import "./Menu.css";

const API = import.meta.env.VITE_API_URL;

function formatPrice(price) {
  return `KSh ${Number(price).toLocaleString("en-KE")}`;
}

function Menu() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadMenu() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(`${API}/public-menu.php`, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });

        const data = await response.json();

        if (
          !response.ok ||
          data.success !== true ||
          !Array.isArray(data.categories)
        ) {
          throw new Error(data.message || "Could not load the menu.");
        }

        setCategories(data.categories);
      } catch (err) {
        if (err.name === "AbortError") return;

        setError(
          err instanceof TypeError
            ? "Could not contact the server. Please try again shortly."
            : err.message,
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadMenu();

    return () => controller.abort();
  }, []);

  return (
    <main className="menu-page">
      <header className="menu-page-hero">
        <p className="menu-page-eyebrow">EMBER HOUSE</p>
        <h1>Our Menu</h1>
        <p>Wood-fired dishes, cooked over open coals.</p>
      </header>

      <div className="menu-page-content">

        {/* Loading skeleton placeholders */}
        {loading && (
          <div
            className="menu-page-grid menu-page-skeleton-grid"
            role="status"
            aria-label="Loading menu items"
          >
            {Array.from({ length: 6 }, (_, index) => (
              <article
                className="menu-page-card menu-page-skeleton-card"
                key={index}
                aria-hidden="true"
              >
                <div className="menu-page-skeleton-image"></div>

                <div className="menu-page-card-body">
                  <div className="menu-page-card-top">
                    <div className="menu-page-skeleton-line skeleton-title"></div>
                    <div className="menu-page-skeleton-line skeleton-price"></div>
                  </div>

                  <div className="menu-page-skeleton-line skeleton-description"></div>
                  <div className="menu-page-skeleton-line skeleton-description-short"></div>
                </div>
              </article>
            ))}
            <span className="menu-page-sr-only">
              Loading the menu...
            </span>
          </div>
        )}

        {/* Error message */}
        {error && (
          <p role="alert" className="menu-page-message menu-page-error">
            {error}
          </p>
        )}

        {/* Empty menu message */}
        {!loading && !error && categories.length === 0 && (
          <p className="menu-page-message">
            Our menu is being updated. Please check back soon.
          </p>
        )}

        {/* Actual menu items */}
        {!loading &&
          !error &&
          categories.map((category) => (
            <section className="menu-page-category" key={category.id}>
              <h2>{category.name}</h2>

              {category.description && (
                <p className="menu-page-category-desc">
                  {category.description}
                </p>
              )}

              <div className="menu-page-grid">
                {category.items.map((item) => (
                  <article className="menu-page-card" key={item.id}>
                    {item.image_url && (
                      <img
                        className="menu-page-image"
                        src={`${API}/${item.image_url}`}
                        alt={item.name}
                      />
                    )}

                    <div className="menu-page-card-body">
                      <div className="menu-page-card-top">
                        <h3>{item.name}</h3>

                        <span className="menu-page-price">
                          {formatPrice(item.price)}
                        </span>
                      </div>

                      {item.description && (
                        <p>{item.description}</p>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
      </div>
    </main>
  );
}

export default Menu;