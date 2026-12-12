/*
  PITREST store configuration.

  Edit this file to update product details. Anything marked TBC must be
  confirmed before launch. Leave values as null or '' until they are verified.
  Nothing here is published to customers until the site is deployed.
*/
window.PITREST_CONFIG = {
  brand: 'PITREST',
  productName: 'PitRest Insulated BBQ Resting Bag',
  sku: 'PR-BAG-001',
  thumbnail: 'assets/img/placeholder-front.svg',

  // TBC: unit price as a number, e.g. 49.00. While null, the site shows
  // "Price to be confirmed" and add-to-cart stays disabled.
  price: null,
  currency: 'USD',          // Store currency (set to USD)
  currencySymbol: '$',
  maxQuantity: 10,

  // Keep false until a real payment provider is configured and tested by
  // an eligible account holder. When false, Checkout shows a clear notice
  // and does not take payment.
  checkoutEnabled: false,
  checkoutUrl: '',          // hosted checkout or payment link from the provider

  contactEmail: '',         // TBC: public contact address
  socialLinks: []           // e.g. [{ label: 'Instagram', url: 'https://...' }]
};
