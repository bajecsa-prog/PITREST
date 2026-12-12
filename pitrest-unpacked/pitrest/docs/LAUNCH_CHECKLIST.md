# PITREST launch checklist

Status: the storefront is built and tested in a browser. Browsing, the cart and the mobile menu work. Checkout and purchasing are disabled. The site must not accept customer orders until every "Blocking" item below is done.

Priority key: **Blocking** = must be done before any customer can buy. **Required** = must be done before public launch. **Recommended** = improves quality or trust.

## A. Information you must provide (owner)

| Status | Priority | Item | Edit this |
|---|---|---|---|
| [ ] | Blocking | Retail price in USD | `price` in `assets/js/config.js` |
| [ ] | Required | Public contact email | `contactEmail` in `assets/js/config.js` |
| [ ] | Required | Legal business name and registered address | `terms.html`, `privacy.html`, footer in `index.html` |
| [ ] | Required | Countries you ship to | `shipping.html` |
| [ ] | Required | Return window, return-shipping payer and refund method | `returns.html`, FAQ in `index.html` |
| [ ] | Recommended | Social media account links | `socialLinks` in `assets/js/config.js` |

## B. Supplier information (see `docs/SUPPLIER_CHECKLIST.md`)

| Status | Priority | Item | Edit this |
|---|---|---|---|
| [ ] | Blocking | Verified outside and internal dimensions, measured on the sample | Product "Specifications" and FAQ "What size is it?" in `index.html` |
| [ ] | Blocking | Verified net weight | Product "Specifications" in `index.html` |
| [ ] | Blocking | Verified outer, insulation and lining materials | Product "Specifications" and FAQ "What is it made from?" in `index.html` |
| [ ] | Blocking | Written care instructions | Product "Specifications" and FAQ "How do I clean it?" in `index.html` |
| [ ] | Blocking | Confirmed sample approval and production match | Internal record |
| [ ] | Blocking | Written confirmation of single-order fulfilment | Internal record; `shipping.html` |
| [ ] | Blocking | Shipping costs and delivery times | `shipping.html`; FAQ in `index.html` |
| [ ] | Blocking | Return and defect arrangements agreed with supplier | `returns.html` |
| [ ] | Required | Food-contact documents (only if you want to make that claim) | FAQ "Is it food-safe?" in `index.html` |
| [ ] | Required | Tracking process | FAQ "How do I track my order?" in `index.html` |
| [ ] | Required | Written usage permission for supplier photos and videos | `assets/img/`, gallery in `index.html` |

## C. Content and presentation

| Status | Priority | Item | Edit this |
|---|---|---|---|
| [ ] | Required | Replace the photo-needed placeholders with real product photography (main, four gallery angles, lifestyle) | `assets/img/placeholder-main.svg`, `placeholder-front/opening/lining/zip.svg`, `placeholder-lifestyle.svg` (keep alt text accurate) |
| [ ] | Required | Add the opening, lining, zip, dimensions and carry photos once taken from the verified sample | Gallery in `index.html` (replace the "pending" tile) |
| [ ] | Required | Replace "To be completed" labels, then delete the `tbc` class text | `index.html`, policy pages |
| [ ] | Required | Set the canonical URL and `og:image` to the live domain | `index.html` `<head>` |
| [ ] | Required | Add an `offers` block (price, currency USD, availability) to the Product structured data | `index.html` JSON-LD, once price is set |
| [ ] | Recommended | Add the sitemap and a `Sitemap:` line | `robots.txt`, new `sitemap.xml` |

## D. Legal pages

| Status | Priority | Item | Edit this |
|---|---|---|---|
| [ ] | Blocking | Privacy policy written and reviewed | `privacy.html` (currently a placeholder list) |
| [ ] | Blocking | Terms of sale written and reviewed | `terms.html` (currently a placeholder list) |
| [ ] | Blocking | Shipping policy written | `shipping.html` |
| [ ] | Blocking | Returns and refunds policy written | `returns.html` |
| [ ] | Required | Tax and VAT handling confirmed for each country sold to | Terms and checkout set-up |

## E. Payments and checkout (eligible account holder)

| Status | Priority | Item | Edit this |
|---|---|---|---|
| [ ] | Blocking | Payment provider account created with required identity checks completed | External |
| [ ] | Blocking | Hosted checkout or payment link created | `checkoutUrl` in `assets/js/config.js` |
| [ ] | Blocking | Full test order completed in the provider's test mode | External |
| [ ] | Blocking | Checkout enabled only after the test order succeeds | `checkoutEnabled: true` in `assets/js/config.js` |
| [ ] | Blocking | Order confirmation and tracking emails configured | Provider settings |
| [ ] | Required | Confirm the checkout button sends customers to the right URL with the right product | Test on Android and desktop |

Until `checkoutEnabled` is true and `checkoutUrl` is set, the CHECKOUT button is disabled and reads "Checkout not yet available."

## F. Trademark, domain and brand

| Status | Priority | Item | Edit this |
|---|---|---|---|
| [ ] | Required | Trademark check for PITREST in target markets | External |
| [ ] | Required | Domain registered | External |
| [ ] | Required | Final domain set in the Pages settings and in `index.html` | `index.html`, GitHub Pages settings |

## G. Testing before launch

| Status | Priority | Item |
|---|---|---|
| [ ] | Blocking | Test on at least one real Android phone (Chrome): menu, cart, quantity, all links, scrolling |
| [ ] | Blocking | Test on a real iPhone (Safari) |
| [ ] | Blocking | Test on desktop Chrome, Firefox and Safari |
| [ ] | Required | Check every policy link and every "To be completed" item is either filled in or removed |
| [ ] | Required | Check the site over slow mobile data, and that images load without layout jumps |
| [ ] | Required | Check the site with reduced-motion turned on |
| [ ] | Required | Run an accessibility check (for example, Lighthouse) and fix serious issues |

## Files you will edit

| File | What to change |
|---|---|
| `assets/js/config.js` | Price, contact email, social links, checkout URL and enable switch |
| `index.html` | Specifications, FAQ answers, gallery, footer business details, canonical and og:image |
| `shipping.html` | Shipping policy content |
| `returns.html` | Returns and refunds content |
| `privacy.html` | Privacy policy content |
| `terms.html` | Terms of sale content |
| `robots.txt` | Sitemap line, once the domain is known |
| `assets/img/` | Replace illustrations with licensed or original photography |
| `docs/SUPPLIER_CHECKLIST.md` | Record of supplier information received |
| `docs/SUPPLIER_EMAIL_TEMPLATE.md` | Template for requesting photos and permission |
