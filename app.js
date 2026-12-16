(() => {
  'use strict';

  const PRICE = 17.99;
  const KEY = 'petease-cart-v1';
  const MAX_CART = 99;
  let qty = 1;
  let cart = 0;

  try {
    const saved = Number.parseInt(localStorage.getItem(KEY) || '0', 10);
    cart = Number.isFinite(saved) ? Math.max(0, Math.min(MAX_CART, saved)) : 0;
  } catch (_) {
    // The bag still works for this page view when browser storage is unavailable.
  }

  const $ = id => document.getElementById(id);
  const qtyOut = $('qty');
  const panel = $('cartPanel');
  const shade = $('shade');
  const cartBody = $('cartBody');
  const cartOpen = $('cartOpen');
  const money = count => '$' + (count * PRICE).toFixed(2);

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
              <button type="button" data-cart-action="increase" aria-label="Add one item" ${cart >= MAX_CART ? 'disabled' : ''}>+</button>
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
    const wasOpen = panel.classList.contains('open');
    panel.classList.toggle('open', open);
    shade.classList.toggle('show', open);
    panel.setAttribute('aria-hidden', String(!open));
    panel.inert = !open;
    cartOpen.setAttribute('aria-expanded', String(open));
    if (open && !wasOpen) $('cartClose').focus();
    if (!open && wasOpen) cartOpen.focus();
  }

  function addToBag(amount) {
    cart = Math.min(MAX_CART, cart + amount);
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
  cartOpen.addEventListener('click', () => openCart(true));
  $('cartClose').addEventListener('click', () => openCart(false));
  shade.addEventListener('click', () => openCart(false));

  cartBody.addEventListener('click', event => {
    const button = event.target.closest('[data-cart-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.cartAction;
    if (action === 'increase') cart = Math.min(MAX_CART, cart + 1);
    if (action === 'decrease') cart = Math.max(0, cart - 1);
    if (action === 'remove') cart = 0;
    save();
  });

  // Keep keyboard focus inside the open shopping bag.
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || !panel.classList.contains('open')) return;
    const focusable = [...panel.querySelectorAll('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
      .filter(el => !el.hidden);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel.classList.contains('open')) openCart(false);
  });

  const menu = $('menu');
  const nav = $('nav');
  menu.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('open');
    menu.setAttribute('aria-expanded', String(isOpen));
  });
  nav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
    nav.classList.remove('open');
    menu.setAttribute('aria-expanded', 'false');
  }));

  $('year').textContent = String(new Date().getFullYear());
  panel.inert = true;
  render();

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

  // Report API reachability only; this does not indicate that checkout is active.
  const apiStatus = $('apiStatus');
  if (apiStatus) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    fetch('https://petease-api.vercel.app/api/health', {
      method: 'GET', cache: 'no-store', mode: 'cors', signal: controller.signal
    })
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
        apiStatus.textContent = 'Store connection: unavailable';
        apiStatus.dataset.state = 'offline';
      })
      .finally(() => window.clearTimeout(timeout));
  }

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
    if (!ticking) {
      window.requestAnimationFrame(updateProgress);
      ticking = true;
    }
  }, { passive: true });
  updateProgress();
})();
