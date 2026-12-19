// Validates the shipping address PayPal returns for an approved order.
// Pure functions: no network, no storage, never logs address data.
const SUPPORTED_COUNTRIES = new Set(["US"]);
const US_STATES = new Set(("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI").split(" "));

function clean(value, max) {
  if (typeof value !== "string") return "";
  // Strip control characters and collapse whitespace.
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function fromPayPalShipping(unit) {
  const shipping = unit && unit.shipping;
  const addr = shipping && shipping.address;
  const errors = [];
  if (!shipping || !addr) return { ok: false, errors: ["address_missing"], address: null };

  const address = {
    fullName: clean(shipping.name && shipping.name.full_name, 50),
    line1: clean(addr.address_line_1, 100),
    line2: clean(addr.address_line_2, 100),
    city: clean(addr.admin_area_2, 50),
    state: clean(addr.admin_area_1, 40).toUpperCase(),
    postalCode: clean(addr.postal_code, 12).toUpperCase(),
    countryCode: clean(addr.country_code, 2).toUpperCase()
  };

  if (address.fullName.length < 2) errors.push("name_invalid");
  if (address.line1.length < 3) errors.push("line1_invalid");
  if (address.city.length < 2) errors.push("city_invalid");
  if (!SUPPORTED_COUNTRIES.has(address.countryCode)) errors.push("country_unsupported");
  if (address.countryCode === "US") {
    if (!US_STATES.has(address.state)) errors.push("state_invalid");
    if (!/^\d{5}(-\d{4})?$/.test(address.postalCode)) errors.push("postal_code_invalid");
  }
  return errors.length ? { ok: false, errors, address: null } : { ok: true, errors: [], address };
}

function cleanEmail(value) {
  const e = clean(value, 254).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

module.exports = { fromPayPalShipping, cleanEmail, SUPPORTED_COUNTRIES };
