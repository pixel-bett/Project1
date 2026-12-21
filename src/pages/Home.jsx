import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import "../App.css";
import "./HomeExtra.css";

const API_BASE = "http://localhost/ember-house-api";

// Looks up every photo in src/assets/images. To add a photo for a dish, save a
// file with the name shown in photo("...") below, and the dish appears by itself.
const imageFiles = import.meta.glob("../assets/images/*.{jpg,jpeg,png,webp}", {
  eager: true,
  import: "default",
});

// photo("a.jpg", "b.jpg") returns the first file that exists, or null.
const photo = (...names) => {
  for (const name of names) {
    const url = imageFiles[`../assets/images/${name}`];
    if (url) return url;
  }
  return null;
};

// Dishes without a photo are hidden until you add one.
const dishes = {
  trending: [
    {
      name: "Ember Signature Steak",
      description: "Fire-grilled steak with smoky house sauce.",
      price: 1500,
      image: photo("steak.jpg", "image2.jpg"),
    },
    {
      name: "Smoky BBQ Chicken",
      description: "Charcoal-grilled chicken with a rich BBQ glaze.",
      price: 950,
      image: photo("bbqchicken.jpg", "image5.jpg"),
    },
    {
      name: "Loaded Ember Fries",
      description: "Crispy fries with cheese and house seasoning.",
      price: 450,
      image: photo("fries.jpg"),
    },
    {
      name: "Flame-Grilled Burger",
      description: "Beef, fresh lettuce and signature burger sauce.",
      price: 850,
      image: photo("burger.jpg", "image4.jpg"),
    },
    {
      name: "Charcoal-Grilled Chicken",
      description: "Tender chicken with herbs and smoky flavours.",
      price: 1100,
      image: photo("charcoalchicken.jpg", "image3.jpg"),
    },
    {
      name: "Ember BBQ Ribs",
      description: "Slow-cooked ribs finished with a sticky BBQ glaze.",
      price: 1350,
      image: photo("ribs.jpg", "image7.jpg"),
    },
  ],

  offers: [
    {
      name: "BBQ Chicken Combo",
      description: "Grilled chicken served with golden fries.",
      oldPrice: 1200,
      price: 950,
      image: photo("bbqchicken.jpg", "image5.jpg"),
    },
    {
      name: "Double Beef Burger",
      description: "Double beef patties, cheese and house sauce.",
      oldPrice: 1400,
      price: 1100,
      image: photo("burger.jpg", "image4.jpg"),
    },
    {
      name: "Loaded Fries",
      description: "Crispy fries topped with cheese and seasoning.",
      oldPrice: 600,
      price: 450,
      image: photo("fries.jpg"),
    },
    {
      name: "Signature Steak",
      description: "Our signature steak at a special price.",
      oldPrice: 1800,
      price: 1500,
      image: photo("steak.jpg", "image2.jpg"),
    },
    {
      name: "Grilled Chicken Feast",
      description: "Charcoal-grilled chicken packed with flavour.",
      oldPrice: 1400,
      price: 1150,
      image: photo("chickenfeast.jpg", "image3.jpg"),
    },
    {
      name: "Ember Pork Ribs",
      description: "Slow-cooked ribs with a smoky BBQ glaze.",
      oldPrice: 1600,
      price: 1300,
      image: photo("ribs.jpg", "image7.jpg"),
    },
  ],

  recommended: [
    {
      name: "Ember Signature",
      description: "Discover the bold flavours of our kitchen.",
      image: photo("image1.jpg"),
    },
    {
      name: "Fire-Grilled Favourite",
      description: "Enjoy the rich taste of open-fire cooking.",
      image: photo("image6.jpg"),
    },
    {
      name: "Chef's Selection",
      description: "A special selection inspired by our kitchen.",
      image: photo("image3.jpg"),
    },
  ],
};

// The full menu, shown under category tabs. A category with no photos yet
// is hidden automatically.
const fullMenu = {
  Starters: [
    {
      name: "Smoked Chicken Wings",
      description: "Slow-smoked wings tossed in house glaze.",
      price: 650,
      image: photo("wings.jpg", "image5.jpg"),
    },
    {
      name: "Fire-Roasted Corn",
      description: "Sweet corn charred over coals with herb butter.",
      price: 400,
      image: photo("corn.jpg"),
    },
    {
      name: "Grilled Halloumi and Vegetables",
      description: "Golden halloumi with seasonal vegetables off the fire.",
      price: 550,
      image: photo("halloumi.jpg"),
    },
  ],
  Mains: [
    {
      name: "Ember Signature Steak",
      description: "Fire-grilled steak with smoky house sauce.",
      price: 1500,
      image: photo("steak.jpg", "image2.jpg"),
    },
    {
      name: "Ember Mixed Grill Platter",
      description: "Skewers, wings, chops and grilled vegetables to share.",
      price: 2200,
      image: photo("mixedgrill.jpg", "image3.jpg"),
    },
    {
      name: "Nyama Choma Platter",
      description: "Charcoal-grilled meat served with kachumbari.",
      price: 1800,
      image: photo("nyamachoma.jpg", "image6.jpg"),
    },
    {
      name: "Wood-Fired Whole Tilapia",
      description: "Whole fish cooked over hardwood with lemon and herbs.",
      price: 1200,
      image: photo("tilapia.jpg"),
    },
    {
      name: "Flame-Grilled Burger",
      description: "Beef, fresh lettuce and signature burger sauce.",
      price: 850,
      image: photo("burger.jpg", "image4.jpg"),
    },
  ],
  Sides: [
    {
      name: "Loaded Ember Fries",
      description: "Crispy fries with cheese and house seasoning.",
      price: 450,
      image: photo("fries.jpg"),
    },
    {
      name: "Ugali and Sukuma Wiki",
      description: "A farm-table classic, simply done well.",
      price: 300,
      image: photo("ugali.jpg"),
    },
    {
      name: "Grilled Seasonal Vegetables",
      description: "Whatever is fresh, finished on the fire.",
      price: 350,
      image: photo("vegetables.jpg"),
    },
  ],
  Desserts: [
    {
      name: "Charred Pineapple with Honey",
      description: "Caramelised over coals with a drizzle of honey.",
      price: 400,
      image: photo("pineapple.jpg"),
    },
    {
      name: "Smoked Chocolate Brownie",
      description: "Rich, warm and just a little smoky.",
      price: 500,
      image: photo("brownie.jpg"),
    },
    {
      name: "Passion Fruit Cheesecake",
      description: "Creamy cheesecake with a tangy passion fruit top.",
      price: 550,
      image: photo("cheesecake.jpg"),
    },
  ],
  Drinks: [
    {
      name: "Fresh Passion Juice",
      description: "Pressed to order, lightly sweet.",
      price: 250,
      image: photo("passionjuice.jpg"),
    },
    {
      name: "Ginger, Lemon and Honey Dawa",
      description: "A warm, soothing house favourite.",
      price: 300,
      image: photo("dawa.jpg"),
    },
    {
      name: "Iced Hibiscus Tea",
      description: "Cool, tangy and refreshing.",
      price: 280,
      image: photo("hibiscus.jpg"),
    },
  ],
};

// Only keep dishes that have a photo.
const withPhotos = (items) => items.filter((dish) => dish.image);

const reviews = [
  {
    text: "The smoke on the ribs is unreal. We came for one dinner and ended up booking again.",
    name: "Amina",
  },
  {
    text: "You can taste the fire in everything. The tilapia was the best I have had.",
    name: "Brian",
  },
  {
    text: "Warm service, a lovely atmosphere, and the pineapple dessert was a surprise favourite.",
    name: "Wanjiru",
  },
];

const formatPrice = (price) => `KSh ${price.toLocaleString("en-KE")}`;

function DishCard({ dish }) {
  const savings = dish.oldPrice ? dish.oldPrice - dish.price : 0;

  return (
    <article className="food-card">
      <img src={dish.image} alt={dish.name} loading="lazy" />

      <div className="food-card-content">
        <h3>{dish.name}</h3>
        <p>{dish.description}</p>

        {dish.oldPrice && <del>{formatPrice(dish.oldPrice)}</del>}

        {dish.price && (
          <strong>
            {formatPrice(dish.price)}
            {savings > 0 && ` — Save ${formatPrice(savings)}`}
          </strong>
        )}
      </div>
    </article>
  );
}

function DishSection({ title, subtitle, items, className = "" }) {
  const visible = withPhotos(items);
  if (visible.length === 0) return null;

  return (
    <section className={`recommended-section ${className}`}>
      <p className="section-eyebrow">{subtitle}</p>
      <h2>{title}</h2>

      <div className="recommended-dishes">
        {visible.map((dish) => (
          <DishCard key={dish.name} dish={dish} />
        ))}
      </div>
    </section>
  );
}

function Home() {
  const [activeSection, setActiveSection] = useState(null);
  const [menuTab, setMenuTab] = useState("Mains");
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function checkAdminSession() {
      try {
        const response = await fetch(`${API_BASE}/admin-auth.php`, {
          method: "GET",
          credentials: "include",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });

        if (!response.ok) {
          setIsAdmin(false);
          return;
        }

        const data = await response.json();
        setIsAdmin(Boolean(data?.success === true && data?.admin));
      } catch (err) {
        if (err?.name !== "AbortError") {
          setIsAdmin(false);
        }
      }
    }

    checkAdminSession();

    return () => controller.abort();
  }, []);

  const sections = [
    { id: "trending", label: "Trending on Today's Menu" },
    { id: "offers", label: "Special Offers of the Day" },
    { id: "recommended", label: "Recommended for You" },
  ];

  const sectionContent = {
    trending: {
      title: "Popular Dishes Right Now",
      subtitle: "Fresh from the grill",
      items: dishes.trending,
    },
    offers: {
      title: "Todays Popular Dishes",
      subtitle: "More flavour, better value",
      items: dishes.offers,
      className: "offers-section",
    },
    recommended: {
      title: "Find Something New to Try",
      subtitle: "Handpicked for you",
      description: "Discover the signature flavours of Ember House.",
      items: dishes.recommended,
    },
  };

  return (
    <main className="home-page">
      <section className="hero-section">
        <p className="section-eyebrow">Fire. Flavour. Tradition.</p>
        <h1>Ember House</h1>
        <p>
          Cooked over real fire. No smoke, no shortcuts. Every dish passes
          through hardwood coals before it reaches your table.
        </p>
        <div className="eh2-actions">
          <Link to="/Reservation" className="eh2-btn">
            Book a table
          </Link>
          <a href="#menu" className="eh2-btn ghost">
            See the menu
          </a>
          {isAdmin && (
            <Link to="/AdminDashboard" className="eh2-btn ghost">
              Admin Portal
            </Link>
          )}
        </div>
      </section>

      <section className="eh2-stats" aria-label="Ember House at a glance">
        <div className="eh2-stat">
          <strong>15+ years</strong>
          Of wood-fire experience
        </div>
        <div className="eh2-stat">
          <strong>12 hours</strong>
          Of slow smoke on select cuts
        </div>
        <div className="eh2-stat">
          <strong>100%</strong>
          Hardwood coals, no shortcuts
        </div>
        <div className="eh2-stat">
          <strong>Mon to Sat</strong>
          Open 7 AM to 10 PM
        </div>
      </section>

      <section className="story-section">
        <p className="section-eyebrow">Our Story</p>
        <h2>Passion Meets the Flame</h2>
        <p>
          Our head chef, Maradori Ostuken, has spent over 15 years mastering
          wood-fire cooking across Kenya and Africa. At Ember House, we bring
          together carefully sourced ingredients, bold flavours and the art of
          cooking over real fire.
        </p>
        <p>
          We believe good food starts with good ingredients. Wherever we can, we
          choose fresh, seasonal produce and let the fire do the talking, so
          every plate tastes honest, simple and full of character.
        </p>
        <p>
          Come hungry, come curious, and stay for the glow of the hearth.
          Whether it is a quiet dinner for two or a long table with family and
          friends, there is a seat waiting for you.
        </p>
        <h3>No shortcuts. Just fire.</h3>
      </section>

      <section className="features-section">
        <h2>What Makes Us Different?</h2>

        <div className="features-grid">
          <article className="feature-card">
            <span aria-hidden="true">🔥</span>
            <h3>12-Hour Smoke</h3>
            <p>
              Selected cuts are slowly smoked for deep flavour, patience and
              tenderness.
            </p>
          </article>

          <article className="feature-card">
            <span aria-hidden="true">🥩</span>
            <h3>Quality Ingredients</h3>
            <p>
              We work with trusted suppliers to bring fresh, carefully selected
              ingredients to your table.
            </p>
          </article>

          <article className="feature-card">
            <span aria-hidden="true">🍯</span>
            <h3>House-Made Flavours</h3>
            <p>
              Our sauces and sides bring a distinctive Ember House touch to
              every meal.
            </p>
          </article>

          <article className="feature-card">
            <span aria-hidden="true">🌿</span>
            <h3>Fresh and Seasonal</h3>
            <p>
              Our menu follows the seasons, so vegetables, fruit and herbs taste
              the way they should.
            </p>
          </article>

          <article className="feature-card">
            <span aria-hidden="true">🪵</span>
            <h3>Real Hardwood</h3>
            <p>
              Hardwood coals give every dish its signature aroma and a gentle
              char you cannot fake.
            </p>
          </article>

          <article className="feature-card">
            <span aria-hidden="true">🍽️</span>
            <h3>Made to Share</h3>
            <p>
              Platters and sides are made for the middle of the table, so
              everyone tries a little of everything.
            </p>
          </article>
        </div>
      </section>

      <section className="menu-preview">
        <p className="section-eyebrow">Straight from the grill</p>
        <h2>Explore Our Flavours</h2>

        <div className="image-container">
          <div className="track">
            {[1, 2, 3, 4, 5, 6, 7]
              .map((n) => photo(`image${n}.jpg`))
              .filter(Boolean)
              .map((image, index) => (
                <img
                  key={image}
                  src={image}
                  alt={`Ember House dish ${index + 1}`}
                  loading="lazy"
                />
              ))}
          </div>
        </div>
      </section>

      <section className="eh2-section" id="menu">
        <p className="section-eyebrow">The full menu</p>
        <h2>Starters to Sweet Endings</h2>
        <p>Pick a category to see what is cooking.</p>

        <div className="eh2-tabs" role="group" aria-label="Menu categories">
          {Object.keys(fullMenu)
            .filter((category) => withPhotos(fullMenu[category]).length > 0)
            .map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={menuTab === category}
                onClick={() => setMenuTab(category)}
              >
                {category}
              </button>
            ))}
        </div>

        <DishSection
          title={menuTab}
          subtitle="Ember House menu"
          items={fullMenu[menuTab]}
        />
      </section>

      <section className="daily-menu">
        <p className="section-eyebrow">Tonight's board specials</p>
        <h2>Find Your Next Favourite</h2>
        <p>Explore today's trending dishes, deals and chef picks.</p>

        <div className="tnn-container">
          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              className={`tnn-button ${
                activeSection === section.id ? "active" : ""
              }`}
              aria-pressed={activeSection === section.id}
              onClick={() =>
                setActiveSection((current) =>
                  current === section.id ? null : section.id,
                )
              }
            >
              {section.label}
            </button>
          ))}
        </div>
      </section>

      {activeSection && (
        <>
          <DishSection {...sectionContent[activeSection]} />
        </>
      )}

      <section className="eh2-section">
        <p className="section-eyebrow">Kind words</p>
        <h2>What Guests Say</h2>
        <div className="eh2-quotes">
          {reviews.map((review) => (
            <figure className="eh2-quote" key={review.name}>
              <p>"{review.text}"</p>
              <span>{review.name}</span>
            </figure>
          ))}
        </div>
      </section>

      <section className="eh2-section">
        <p className="section-eyebrow">Plan your visit</p>
        <h2>Come Sit by the Fire</h2>
        <div className="eh2-visit">
          <div>
            <h3>Opening hours</h3>
            <p>Monday to Saturday</p>
            <p>7:00 AM to 10:00 PM. Closed on Sundays.</p>
            <p>We hold your table for 15 minutes.</p>
          </div>
          <div>
            <h3>Find us</h3>
            <p>Moi Avenue, Kenya</p>
            <p>
              Call: <a href="tel:+254123456789">+254 123456789</a>
            </p>
            <p>hello@emberhouse.com</p>
          </div>
          <div>
            <h3>Large groups</h3>
            <p>Parties of 9 or more, please call us to book.</p>
            <p>Birthdays and anniversaries are always welcome.</p>
          </div>
        </div>
        <div className="eh2-actions">
          <Link to="/Reservation" className="eh2-btn">
            Reserve your table
          </Link>
        </div>
      </section>
    </main>
  );
}

export default Home;