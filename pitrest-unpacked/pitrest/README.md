# PITREST: store website

A static, mobile-first website for PITREST, selling the PitRest Insulated BBQ Resting Bag. It uses plain HTML, CSS and JavaScript, with no build step, so it runs directly on GitHub Pages.

## Structure

```
index.html            Main store page (all 12 sections)
shipping.html         Shipping policy (placeholder, to be completed)
returns.html          Returns and refunds (placeholder, to be completed)
privacy.html          Privacy policy (placeholder, to be completed)
terms.html            Terms of sale (placeholder, to be completed)
assets/css/styles.css Styles
assets/js/config.js   Product, price, checkout and contact settings: edit this
assets/js/main.js     Navigation, cart, quantity, dialogs, gallery
assets/img/           Photo-needed placeholders and icons (replace with real photos)
docs/LAUNCH_CHECKLIST.md  Business checklist before accepting payments
.nojekyll             Tells GitHub Pages to serve files as-is
```

## Editing product details

Open `assets/js/config.js`. Everything that depends on business information lives there:

| Setting | Purpose |
| --- | --- |
| `price`, `currency`, `currencySymbol` | Leave `null` until the price is confirmed. Add-to-cart stays disabled while the price is unset. |
| `maxQuantity` | Largest quantity a customer can select per order. |
| `checkoutEnabled`, `checkoutUrl` | Turn on only after a payment provider is configured and tested. |
| `contactEmail` | Public contact address shown in the Contact section and footer. |
| `socialLinks` | Footer social links. |

Text and specifications on the page are in `index.html`. Items still awaiting verified information are marked with the amber "To be completed" label. Search for `tbc` to find them all.

## How the store behaves today

- **Cart:** Add-to-cart, quantity selection, line removal and subtotal all work. The cart is saved in the browser's local storage.
- **Checkout:** The button opens a notice explaining that payments are not connected yet. It does not take payment and does not pretend to. Once `checkoutEnabled` is true and `checkoutUrl` is set, the button sends the customer to that URL. The URL must be a hosted checkout or payment link. The cart contents are not passed to it automatically.
- **Price:** Shows "Price to be confirmed" until `price` is set.
- **Reviews, ratings, stock levels and countdowns:** None are shown. Add them only when they are real.

## Adding a payment integration later

1. Create a payment provider account (done by an eligible account holder, with identity checks as required).
2. Create a hosted checkout or payment link for the product.
3. Set `checkoutUrl` and `checkoutEnabled: true` in `config.js`.
4. For an automated cart-to-checkout flow (passing line items and quantities), replace the redirect in `checkout()` in `main.js` with the provider's documented method. Check the provider's security requirements first.
5. Test a complete order in the provider's test mode, then live, before enabling it for customers.

## Running locally

Any static file server works. From the project folder:

```
python3 -m http.server 8080
```

Then open http://localhost:8080.

## Deploying to GitHub Pages

1. Create a repository and push this folder to it.
2. In the repository, go to **Settings > Pages**.
3. Choose the branch and folder (usually `main` and `/ (root)`) and save.
4. Once the site is live, update the `og:image` URL and add a canonical URL in `index.html`, and add a sitemap if you want one.

## Images

The images in `assets/img/` are clearly labelled placeholders that say "PHOTO NEEDED". They are not product photographs. Replace them with real photography of your sample. Keep the file names or update the `src` attributes, and update the alt text to match. Do not use photos or copy from other businesses unless you have written permission.

## Performance and accessibility notes

- Images use explicit width and height to avoid layout shift. The hero image is marked as high priority. Other images load lazily.
- Motion is limited to short transitions, and is turned off when the device requests reduced motion.
- Touch targets are at least 48px, and the input font size is 16px to prevent zoom on iOS.
- Skip link, focus styles, `aria-expanded` on the menu, and dialog-based cart and notice are all included.
