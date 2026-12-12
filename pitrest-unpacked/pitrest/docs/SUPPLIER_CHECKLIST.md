# Supplier information checklist

Request these from the supplier in writing, and keep their answers on file. Each item fills a placeholder on the site. Do not publish anything until it is confirmed against the physical sample.

| # | Item | What to ask for | Where it goes on the site |
|---|------|-----------------|---------------------------|
| 1 | Exact product dimensions | Outside length, width and height, plus the internal usable size, in millimetres and inches. Ask for the sample measured, not the catalogue figure. | Product page "Dimensions"; FAQ "What size is it?" |
| 2 | Weight | Net weight of the bag alone, in grams and ounces | Product page "Weight" |
| 3 | Materials | Outer shell material, insulation layer and inner lining, plus the zip type and any seam tape. Ask for the material name and the supplier's material datasheet. | Product page "Materials"; FAQ "What is it made from?" |
| 4 | Insulation construction | Number and type of insulating layers, described factually. Do not use wording the supplier cannot document. | Features section (only once confirmed) |
| 5 | Food-contact status | Whether the inner lining is intended for contact with food, and any test reports or certificates supporting that. Without documents, the site makes no food-contact claim. | FAQ "Is it food-safe?" |
| 6 | Care instructions | Written cleaning and drying instructions, and whether the bag can be machine washed or only hand washed | Product page "Care"; FAQ "How do I clean it?" |
| 7 | Heat resistance and temperature limits | Any stated maximum or minimum temperature for the materials. Only include if the supplier provides documented figures. | Not shown until documented |
| 8 | Warranty | Any defect warranty the supplier offers, its length and its conditions | Returns page; terms of sale |
| 9 | Unit cost | Cost per unit at your order quantity, and the minimum order quantity | Internal only (used to set the retail price) |
| 10 | Sample approval | Confirmation that the sample you approved matches the production run | Internal only |
| 11 | Individual-order fulfilment | Written confirmation that the supplier ships single orders directly to customers, with packing slips, and under what branding | Internal only; shipping policy |
| 12 | Packaging | Packaging type and whether it is branded, and who supplies it | Internal only |
| 13 | Shipping costs | Cost per order to each country you plan to sell in, including any surcharges, and who pays duties | Shipping policy; checkout (when enabled) |
| 14 | Delivery times | Dispatch time from the supplier, and the typical transit time to each destination, plus the source of those estimates | Shipping policy; FAQ |
| 15 | Tracking | Whether the supplier provides tracking numbers, and how quickly after dispatch | FAQ "How do I track my order?" |
| 16 | Returns and defects | Whether the supplier accepts returns or replacements for defective or damaged goods, the timeframe, and who pays return shipping | Returns page |
| 17 | Damaged-in-transit process | What evidence is needed (photos, packaging), and how replacements are handled | Returns page |
| 18 | Stock | Whether stock is held or made to order, and the typical lead time | Product page (only if true; no stock warnings are shown until real) |
| 19 | Photos and videos | Licence and permission for PitRest to use supplier photos and videos (see the email template in this folder) | Gallery (once licensed) |
| 20 | Product description | Confirmation of the product claims you are allowed to make, in writing | Product description and features |

## Information to request from you (the business owner)

| # | Item | Where it goes |
|---|------|---------------|
| A | Retail price (USD) | `price` in `assets/js/config.js` |
| B | Public contact email | `contactEmail` in `assets/js/config.js` |
| C | Legal business name and registered address | `terms.html`, `privacy.html`, footer |
| D | Social media accounts (links) | `socialLinks` in `assets/js/config.js`, footer |
| E | Countries you will ship to | `shipping.html` |
| F | Return window and refund method | `returns.html` |
| G | Payment provider and hosted checkout URL | `checkoutUrl` and `checkoutEnabled` in `assets/js/config.js` |
| H | Your own product photography (if you take it) | `assets/img/` and `index.html` |

## Verification rules

- Confirm every measurement, weight and material by measuring or testing the sample yourself.
- Keep copies of all supplier documents and certificates.
- If a supplier cannot document a claim, leave it out of the site.
- Do not copy wording from competitor listings, photos or videos.
