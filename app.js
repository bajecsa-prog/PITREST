(() => {
  const PRICE = 19.99;
  const KEY = 'petease-cart-v1';
  let qty = 1;
  let cart = 0;
  try { cart = Math.max(0, Math.min(99, Number(localStorage.getItem(KEY)) || 0)); } catch (_) {}
  const $ = id => document.getElementById(id);
  const qtyOut = $('qty'), count = $('cartCount'), panel = $('cartPanel'), shade = $('shade');
  const money = n => '$' + n.toFixed(2);
  function save() { try { localStorage.setItem(KEY, String(cart)); } catch (_) {} render(); }
  function render() {
    count.textContent = cart;
    $('cartBody').innerHTML = cart ? '<div class="cart-item"><span>PetEase 2-in-1 Hair Removal Roller<br><small>White / Orange · Qty ' + cart + '</small></span><strong>' + money(cart * PRICE) + '</strong></div><button id="removeAll" class="text-link" style="margin-top:16px;background:none;border:0">Remove item</button>' : '<p>Your bag is empty for now.</p>';
    $('subtotal').textContent = money(cart * PRICE);
    const remove = $('removeAll');
    if (remove) remove.addEventListener('click', () => { cart = 0; save(); });
  }
  function openCart(open) { panel.classList.toggle('open', open); shade.classList.toggle('show', open); panel.setAttribute('aria-hidden', String(!open)); }
  $('minus').addEventListener('click', () => { qty = Math.max(1, qty - 1); qtyOut.value = qty; qtyOut.textContent = qty; });
  $('plus').addEventListener('click', () => { qty = Math.min(10, qty + 1); qtyOut.value = qty; qtyOut.textContent = qty; });
  function addToBag(amount) { cart = Math.min(99, cart + amount); save(); openCart(true); }\n  $('add').addEventListener('click', () => addToBag(qty));\n  $('heroAdd').addEventListener('click', () => addToBag(1));
  $('cartOpen').addEventListener('click', () => openCart(true));
  $('cartClose').addEventListener('click', () => openCart(false));
  shade.addEventListener('click', () => openCart(false));
  $('checkout').addEventListener('click', () => { /* intentionally disabled until payment + fulfillment are configured */ });
  $('menu').addEventListener('click', () => $('nav').classList.toggle('open'));
  $('nav').querySelectorAll('a').forEach(a => a.addEventListener('click', () => $('nav').classList.remove('open')));
  $('year').textContent = new Date().getFullYear();
  render();
})();