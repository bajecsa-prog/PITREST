(() => {
  const PRICE = 19.99;
  const KEY = 'petease-cart-v1';
  let qty = 1;
  let cart = 0;

  try {
    const saved = Number.parseInt(localStorage.getItem(KEY) || '0', 10);
    cart = Number.isFinite(saved) ? Math.max(0, Math.min(99, saved)) : 0;
  } catch (_) {}

  const $ = id => document.getElementById(id);
  const qtyOut = $('qty');
  const panel = $('cartPanel');
  const shade = $('shade');
  const cartBody = $('cartBody');
  const money = n => '$' + (n * PRICE).toFixed(2);

  function render() {
    $('cartCount').textContent = String(cart);
    $('subtotal').textContent = money(cart);
    cartBody.innerHTML = cart > 0
      ? `<article class="cart-item">
          <div class="cart-product">
            <strong>PetEase 2-in-1 Hair Removal Roller</strong>
            <small>White / Orange</small>
            <div class="cart-controls" aria-label="Change item quantity">
              <button type="button" data-cart-action="decrease" aria-label="Remove one item">−</button>
              <output aria-live="polite">${cart}</output>
              <button type="button" data-cart-action="increase" aria-label="Add one item">+</button>
            </div>
          </div>
          <strong>${money(cart)}</strong>
        </article>
        <button type="button" class="text-link cart-remove" data-cart-action="remove">Remove item</button>`
      : '<p>Your bag is empty for now.</p>';

    const checkout = $('checkout');
    checkout.disabled = true;
    checkout.textContent = 'Checkout coming soon';
  }

  function save() {
    try { localStorage.setItem(KEY, String(cart)); } catch (_) {}
    render();
  }

  function openCart(open) {
    panel.classList.toggle('open', open);
    shade.classList.toggle('show', open);
    panel.setAttribute('aria-hidden', String(!open));
    document.body.classList.toggle('cart-open', open);
    if (open) $('cartClose').focus();
    else $('cartOpen').focus();
  }

  function addToBag(amount) {
    cart = Math.min(99, cart + amount);
    save();
    openCart(true);
  }

  $('minus').addEventListener('click', () => {
    qty = Math.max(1, qty - 1);
    qtyOut.value = qty;
    qtyOut.textContent = String(qty);
  });
  $('plus').addEventListener('click', () => {
    qty = Math.min(10, qty + 1);
    qtyOut.value = qty;
    qtyOut.textContent = String(qty);
  });
  $('galleryAdd').addEventListener('click', () => addToBag(qty));
  $('cartOpen').addEventListener('click', () => openCart(true));
  $('cartClose').addEventListener('click', () => openCart(false));
  shade.addEventListener('click', () => openCart(false));

  cartBody.addEventListener('click', event => {
    const button = event.target.closest('[data-cart-action]');
    if (!button) return;
    const action = button.dataset.cartAction;
    if (action === 'increase') cart = Math.min(99, cart + 1);
    if (action === 'decrease') cart = Math.max(0, cart - 1);
    if (action === 'remove') cart = 0;
    save();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel.classList.contains('open')) openCart(false);
  });
  $('menu').addEventListener('click', () => $('nav').classList.toggle('open'));
  $('nav').querySelectorAll('a').forEach(a => a.addEventListener('click', () => $('nav').classList.remove('open')));
  $('year').textContent = new Date().getFullYear();
  render();

  // Subtle scroll reveals; content remains visible when motion is reduced or observers are unavailable.
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const revealTargets = document.querySelectorAll('.hero-copy,.hero-art,.product-visual,.product-info,.benefit-grid article,.how-art,.how > div:last-child,.quote .wrap,.faq > div,.final-cta .wrap');
  if (!reduceMotion && 'IntersectionObserver' in window) {
    revealTargets.forEach(el => el.classList.add('reveal'));
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.14, rootMargin: '0px 0px -35px 0px' });
    revealTargets.forEach(el => observer.observe(el));
  }

  // Confirm the live PetEase API can be reached from the storefront.
  const apiStatus = document.getElementById('apiStatus');
  const API_BASE = 'https://petease-api-git-main-bajecsa-4544.vercel.app';
  if (apiStatus) {
    fetch(API_BASE + '/api/health', { method: 'GET', cache: 'no-store' })
      .then(response => {
        if (!response.ok) throw new Error('API unavailable');
        return response.json();
      })
      .then(data => {
        if (data.ok && data.service === 'petease-api') {
          apiStatus.textContent = 'Store connection: online';
          apiStatus.dataset.state = 'online';
        } else {
          throw new Error('Unexpected API response');
        }
      })
      .catch(() => {
        apiStatus.textContent = 'Store connection: checking again later';
        apiStatus.dataset.state = 'offline';
      });
  }

  // Slim reading-progress indicator.
  const progress = document.createElement('div');
  progress.className = 'scroll-progress';
  progress.setAttribute('aria-hidden', 'true');
  document.body.appendChild(progress);
  let ticking = false;
  const updateProgress = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.width = (max > 0 ? Math.min(100, window.scrollY / max * 100) : 0) + '%';
    ticking = false;
  };
  window.addEventListener('scroll', () => {
    if (!ticking) { window.requestAnimationFrame(updateProgress); ticking = true; }
  }, { passive: true });
  updateProgress();
})();