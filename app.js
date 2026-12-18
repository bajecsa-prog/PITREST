(() => {
  'use strict';

  const PRICE = 17.99;
  const SANDBOX_PREVIEW_ORIGIN = 'https://petease-preview-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app';
  const isSandboxPreview = window.location.origin === SANDBOX_PREVIEW_ORIGIN;
  const API_BASE = isSandboxPreview
    ? 'https://petease-api-git-paypal-sandbox-checkout-bajecsa-4544.vercel.app'
    : 'https://petease-api.vercel.app';
  const KEY = 'petease-cart-v1';
  const MAX_CART = 99;
  let qty = 1;
  let cart = 0;
  let sandboxReady = false;
  let sandboxPayButton = null;
  let checkoutInProgress = false;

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
  let pageScrollY = 0;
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
    checkout.hidden = sandboxReady;
    checkout.disabled = true;
    checkout.textContent = 'Sandbox checkout unavailable';
    if (sandboxPayButton) {
      const unavailable = cart < 1 || cart > 10 || checkoutInProgress;
      sandboxPayButton.toggleAttribute('disabled', unavailable);
      sandboxPayButton.setAttribute('aria-disabled', String(unavailable));
    }
  }

  function save() {
    try { localStorage.setItem(KEY, String(cart)); } catch (_) {}
    render();
  }

  function openCart(open) {
    const wasOpen = panel.classList.contains('open');
    if (open && !wasOpen) {
      // Freeze the document behind the bag so mobile touch gestures only affect the drawer.
      pageScrollY = window.scrollY || window.pageYOffset || 0;
      document.documentElement.classList.add('cart-is-open');
      document.body.classList.add('cart-is-open');
      document.body.style.position = 'fixed';
      document.body.style.top = '-' + pageScrollY + 'px';
      document.body.style.left = '0';
      document.body.style.right = '0';
      document.body.style.width = '100%';
    }
    panel.classList.toggle('open', open);
    shade.classList.toggle('show', open);
    panel.setAttribute('aria-hidden', String(!open));
    panel.inert = !open;
    cartOpen.setAttribute('aria-expanded', String(open));
    if (!open && wasOpen) {
      document.documentElement.classList.remove('cart-is-open');
      document.body.classList.remove('cart-is-open');
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.left = '';
      document.body.style.right = '';
      document.body.style.width = '';
      window.scrollTo(0, pageScrollY);
      cartOpen.focus({ preventScroll: true });
    } else if (open && !wasOpen) {
      $('cartClose').focus({ preventScroll: true });
    }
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

  // Optional PayPal v6 sandbox only. This remains unavailable unless the
  // server has explicit sandbox credentials and PAYPAL_SANDBOX_ENABLED=true.
  async function initPayPalSandbox() {
    // Never expose the sandbox payment test UI on the public GitHub Pages storefront.
    if (!isSandboxPreview) return;
    const mount = $('paypalSandbox');
    const status = $('paypalSandboxStatus');
    const buttonHost = $('paypalSandboxButton');
    if (!mount || !status || !buttonHost) return;
    try {
      const configResponse = await fetch(API_BASE + '/api/paypal-config', {
        cache: 'no-store', mode: 'cors'
      });
      const config = await configResponse.json();
      if (!configResponse.ok || !config.enabled || config.environment !== 'sandbox' || !config.clientId) return;

      status.textContent = 'PayPal sandbox test mode only. No real payments.';
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://www.sandbox.paypal.com/web-sdk/v6/core';
        script.async = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error('PayPal SDK could not load'));
        document.head.appendChild(script);
      });

      const sdk = await window.paypal.createInstance({
        clientId: config.clientId,
        components: ['paypal-payments'],
        pageType: 'checkout',
        locale: 'en-US'
      });
      const eligible = await sdk.findEligibleMethods({ currencyCode: 'USD', amount: money(cart || 1).slice(1) });
      if (!eligible.isEligible('paypal')) {
        status.textContent = 'PayPal sandbox is not eligible for this test account.';
        return;
      }

      const paypalButton = document.createElement('paypal-button');
      paypalButton.setAttribute('type', 'pay');
      paypalButton.setAttribute('class', 'paypal-gold');
      sandboxPayButton = paypalButton;
      buttonHost.replaceChildren(paypalButton);
      sandboxReady = true;
      mount.hidden = false;
      render();
      const session = sdk.createPayPalOneTimePaymentSession({
        onApprove: async data => {
          checkoutInProgress = true;
          render();
          status.textContent = 'Completing sandbox test…';
          const response = await fetch(API_BASE + '/api/paypal-capture-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: data.orderId }),
            mode: 'cors'
          });
          const result = await response.json();
          if (!response.ok || !result.ok) throw new Error(result.error || 'Sandbox capture failed');
          status.textContent = 'Sandbox test completed. No real money was collected.';
          cart = 0;
          checkoutInProgress = false;
          save();
        },
        onCancel: () => {
          checkoutInProgress = false;
          render();
          status.textContent = 'Sandbox payment cancelled.';
        },
        onError: error => {
          checkoutInProgress = false;
          render();
          status.textContent = 'PayPal sandbox error: ' + (error?.message || 'Please try again.');
        }
      });
      paypalButton.addEventListener('click', async () => {
        if (cart < 1 || cart > 10) {
          status.textContent = 'For this sandbox test, choose 1–10 items.';
          return;
        }
        checkoutInProgress = true;
        render();
        status.textContent = 'Opening PayPal sandbox…';
        const createOrder = fetch(API_BASE + '/api/paypal-create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quantity: cart }),
          mode: 'cors'
        }).then(async response => {
          const result = await response.json();
          if (!response.ok || !result.ok || !result.orderId) throw new Error(result.error || 'Could not create sandbox order');
          return { orderId: result.orderId };
        });
        try {
          await session.start({ presentationMode: 'auto' }, createOrder);
        } catch (error) {
          checkoutInProgress = false;
          render();
          status.textContent = 'PayPal sandbox error: ' + (error?.message || 'Please try again.');
        }
      });
    } catch (_) {
      sandboxReady = false;
      mount.hidden = true;
      status.textContent = 'PayPal sandbox is not configured yet.';
      render();
    }
  }
  initPayPalSandbox();

  // Read-only CJ stock check for the exact selected SKU. Never treats factory stock as warehouse stock.
  const supplierStatus = $('supplierStatus');
  if (supplierStatus) {
    fetch(API_BASE + '/api/cj-product', { cache: 'no-store', mode: 'cors' })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.ok || !data.inventoryChecked) throw new Error('Stock check unavailable');
        const variant = data.product?.variants?.find(item => item.variantSku === 'CJMY200580801AZ');
        if (!variant) throw new Error('Selected variant not found');
        const usRows = (variant.inventoryByCountry || []).filter(item => item.countryCode === 'US');
        const known = usRows.map(item => item.cjInventory).filter(value => Number.isFinite(value));
        if (!known.length) {
          supplierStatus.textContent = 'CJ US warehouse stock: not confirmed. Availability must be checked before an order.';
          supplierStatus.dataset.state = 'unknown';
          return;
        }
        const total = known.reduce((sum, value) => sum + value, 0);
        supplierStatus.textContent = total > 0
          ? 'CJ US warehouse stock check: ' + total + ' unit(s) reported. Stock can change before dispatch.'
          : 'CJ reports no stock for this variant in US warehouses right now.';
        supplierStatus.dataset.state = total > 0 ? 'available' : 'unavailable';
      })
      .catch(() => {
        supplierStatus.textContent = 'CJ stock status is temporarily unavailable. Availability is not guaranteed.';
        supplierStatus.dataset.state = 'unknown';
      });
  }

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
    fetch(API_BASE + '/api/health', {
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
 + (count * PRICE).toFixed(2);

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
    checkout.hidden = sandboxReady;
    checkout.disabled = true;
    checkout.textContent = 'Sandbox checkout unavailable';
    if (sandboxPayButton) {
      const unavailable = cart < 1 || cart > 10 || checkoutInProgress;
      sandboxPayButton.toggleAttribute('disabled', unavailable);
      sandboxPayButton.setAttribute('aria-disabled', String(unavailable));
    }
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

  // Optional PayPal v6 sandbox only. This remains unavailable unless the
  // server has explicit sandbox credentials and PAYPAL_SANDBOX_ENABLED=true.
  async function initPayPalSandbox() {
    // Never expose the sandbox payment test UI on the public GitHub Pages storefront.
    if (!isSandboxPreview) return;
    const mount = $('paypalSandbox');
    const status = $('paypalSandboxStatus');
    const buttonHost = $('paypalSandboxButton');
    if (!mount || !status || !buttonHost) return;
    try {
      const configResponse = await fetch(API_BASE + '/api/paypal-config', {
        cache: 'no-store', mode: 'cors'
      });
      const config = await configResponse.json();
      if (!configResponse.ok || !config.enabled || config.environment !== 'sandbox' || !config.clientId) return;

      status.textContent = 'PayPal sandbox test mode only. No real payments.';
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://www.sandbox.paypal.com/web-sdk/v6/core';
        script.async = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error('PayPal SDK could not load'));
        document.head.appendChild(script);
      });

      const sdk = await window.paypal.createInstance({
        clientId: config.clientId,
        components: ['paypal-payments'],
        pageType: 'checkout',
        locale: 'en-US'
      });
      const eligible = await sdk.findEligibleMethods({ currencyCode: 'USD', amount: money(cart || 1).slice(1) });
      if (!eligible.isEligible('paypal')) {
        status.textContent = 'PayPal sandbox is not eligible for this test account.';
        return;
      }

      const paypalButton = document.createElement('paypal-button');
      paypalButton.setAttribute('type', 'pay');
      paypalButton.setAttribute('class', 'paypal-gold');
      sandboxPayButton = paypalButton;
      buttonHost.replaceChildren(paypalButton);
      sandboxReady = true;
      mount.hidden = false;
      render();
      const session = sdk.createPayPalOneTimePaymentSession({
        onApprove: async data => {
          checkoutInProgress = true;
          render();
          status.textContent = 'Completing sandbox test…';
          const response = await fetch(API_BASE + '/api/paypal-capture-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: data.orderId }),
            mode: 'cors'
          });
          const result = await response.json();
          if (!response.ok || !result.ok) throw new Error(result.error || 'Sandbox capture failed');
          status.textContent = 'Sandbox test completed. No real money was collected.';
          cart = 0;
          checkoutInProgress = false;
          save();
        },
        onCancel: () => {
          checkoutInProgress = false;
          render();
          status.textContent = 'Sandbox payment cancelled.';
        },
        onError: error => {
          checkoutInProgress = false;
          render();
          status.textContent = 'PayPal sandbox error: ' + (error?.message || 'Please try again.');
        }
      });
      paypalButton.addEventListener('click', async () => {
        if (cart < 1 || cart > 10) {
          status.textContent = 'For this sandbox test, choose 1–10 items.';
          return;
        }
        checkoutInProgress = true;
        render();
        status.textContent = 'Opening PayPal sandbox…';
        const createOrder = fetch(API_BASE + '/api/paypal-create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quantity: cart }),
          mode: 'cors'
        }).then(async response => {
          const result = await response.json();
          if (!response.ok || !result.ok || !result.orderId) throw new Error(result.error || 'Could not create sandbox order');
          return { orderId: result.orderId };
        });
        try {
          await session.start({ presentationMode: 'auto' }, createOrder);
        } catch (error) {
          checkoutInProgress = false;
          render();
          status.textContent = 'PayPal sandbox error: ' + (error?.message || 'Please try again.');
        }
      });
    } catch (_) {
      sandboxReady = false;
      mount.hidden = true;
      status.textContent = 'PayPal sandbox is not configured yet.';
      render();
    }
  }
  initPayPalSandbox();

  // Read-only CJ stock check for the exact selected SKU. Never treats factory stock as warehouse stock.
  const supplierStatus = $('supplierStatus');
  if (supplierStatus) {
    fetch(API_BASE + '/api/cj-product', { cache: 'no-store', mode: 'cors' })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.ok || !data.inventoryChecked) throw new Error('Stock check unavailable');
        const variant = data.product?.variants?.find(item => item.variantSku === 'CJMY200580801AZ');
        if (!variant) throw new Error('Selected variant not found');
        const usRows = (variant.inventoryByCountry || []).filter(item => item.countryCode === 'US');
        const known = usRows.map(item => item.cjInventory).filter(value => Number.isFinite(value));
        if (!known.length) {
          supplierStatus.textContent = 'CJ US warehouse stock: not confirmed. Availability must be checked before an order.';
          supplierStatus.dataset.state = 'unknown';
          return;
        }
        const total = known.reduce((sum, value) => sum + value, 0);
        supplierStatus.textContent = total > 0
          ? 'CJ US warehouse stock check: ' + total + ' unit(s) reported. Stock can change before dispatch.'
          : 'CJ reports no stock for this variant in US warehouses right now.';
        supplierStatus.dataset.state = total > 0 ? 'available' : 'unavailable';
      })
      .catch(() => {
        supplierStatus.textContent = 'CJ stock status is temporarily unavailable. Availability is not guaranteed.';
        supplierStatus.dataset.state = 'unknown';
      });
  }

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
    fetch(API_BASE + '/api/health', {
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
 + (count * PRICE).toFixed(2);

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
    checkout.hidden = sandboxReady;
    checkout.disabled = true;
    checkout.textContent = 'Sandbox checkout unavailable';
    if (sandboxPayButton) {
      const unavailable = cart < 1 || cart > 10 || checkoutInProgress;
      sandboxPayButton.toggleAttribute('disabled', unavailable);
      sandboxPayButton.setAttribute('aria-disabled', String(unavailable));
    }
  }

  function save() {
    try { localStorage.setItem(KEY, String(cart)); } catch (_) {}
    render();
  }

  function openCart(open) {
    const wasOpen = panel.classList.contains('open');
    if (open && !wasOpen) {
      // Freeze the document behind the bag so mobile touch gestures only affect the drawer.
      pageScrollY = window.scrollY || window.pageYOffset || 0;
      document.documentElement.classList.add('cart-is-open');
      document.body.classList.add('cart-is-open');
      document.body.style.position = 'fixed';
      document.body.style.top = '-' + pageScrollY + 'px';
      document.body.style.left = '0';
      document.body.style.right = '0';
      document.body.style.width = '100%';
    }
    panel.classList.toggle('open', open);
    shade.classList.toggle('show', open);
    panel.setAttribute('aria-hidden', String(!open));
    panel.inert = !open;
    cartOpen.setAttribute('aria-expanded', String(open));
    if (!open && wasOpen) {
      document.documentElement.classList.remove('cart-is-open');
      document.body.classList.remove('cart-is-open');
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.left = '';
      document.body.style.right = '';
      document.body.style.width = '';
      window.scrollTo(0, pageScrollY);
      cartOpen.focus({ preventScroll: true });
    } else if (open && !wasOpen) {
      $('cartClose').focus({ preventScroll: true });
    }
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

  // Optional PayPal v6 sandbox only. This remains unavailable unless the
  // server has explicit sandbox credentials and PAYPAL_SANDBOX_ENABLED=true.
  async function initPayPalSandbox() {
    // Never expose the sandbox payment test UI on the public GitHub Pages storefront.
    if (!isSandboxPreview) return;
    const mount = $('paypalSandbox');
    const status = $('paypalSandboxStatus');
    const buttonHost = $('paypalSandboxButton');
    if (!mount || !status || !buttonHost) return;
    try {
      const configResponse = await fetch(API_BASE + '/api/paypal-config', {
        cache: 'no-store', mode: 'cors'
      });
      const config = await configResponse.json();
      if (!configResponse.ok || !config.enabled || config.environment !== 'sandbox' || !config.clientId) return;

      status.textContent = 'PayPal sandbox test mode only. No real payments.';
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://www.sandbox.paypal.com/web-sdk/v6/core';
        script.async = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error('PayPal SDK could not load'));
        document.head.appendChild(script);
      });

      const sdk = await window.paypal.createInstance({
        clientId: config.clientId,
        components: ['paypal-payments'],
        pageType: 'checkout',
        locale: 'en-US'
      });
      const eligible = await sdk.findEligibleMethods({ currencyCode: 'USD', amount: money(cart || 1).slice(1) });
      if (!eligible.isEligible('paypal')) {
        status.textContent = 'PayPal sandbox is not eligible for this test account.';
        return;
      }

      const paypalButton = document.createElement('paypal-button');
      paypalButton.setAttribute('type', 'pay');
      paypalButton.setAttribute('class', 'paypal-gold');
      sandboxPayButton = paypalButton;
      buttonHost.replaceChildren(paypalButton);
      sandboxReady = true;
      mount.hidden = false;
      render();
      const session = sdk.createPayPalOneTimePaymentSession({
        onApprove: async data => {
          checkoutInProgress = true;
          render();
          status.textContent = 'Completing sandbox test…';
          const response = await fetch(API_BASE + '/api/paypal-capture-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: data.orderId }),
            mode: 'cors'
          });
          const result = await response.json();
          if (!response.ok || !result.ok) throw new Error(result.error || 'Sandbox capture failed');
          status.textContent = 'Sandbox test completed. No real money was collected.';
          cart = 0;
          checkoutInProgress = false;
          save();
        },
        onCancel: () => {
          checkoutInProgress = false;
          render();
          status.textContent = 'Sandbox payment cancelled.';
        },
        onError: error => {
          checkoutInProgress = false;
          render();
          status.textContent = 'PayPal sandbox error: ' + (error?.message || 'Please try again.');
        }
      });
      paypalButton.addEventListener('click', async () => {
        if (cart < 1 || cart > 10) {
          status.textContent = 'For this sandbox test, choose 1–10 items.';
          return;
        }
        checkoutInProgress = true;
        render();
        status.textContent = 'Opening PayPal sandbox…';
        const createOrder = fetch(API_BASE + '/api/paypal-create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quantity: cart }),
          mode: 'cors'
        }).then(async response => {
          const result = await response.json();
          if (!response.ok || !result.ok || !result.orderId) throw new Error(result.error || 'Could not create sandbox order');
          return { orderId: result.orderId };
        });
        try {
          await session.start({ presentationMode: 'auto' }, createOrder);
        } catch (error) {
          checkoutInProgress = false;
          render();
          status.textContent = 'PayPal sandbox error: ' + (error?.message || 'Please try again.');
        }
      });
    } catch (_) {
      sandboxReady = false;
      mount.hidden = true;
      status.textContent = 'PayPal sandbox is not configured yet.';
      render();
    }
  }
  initPayPalSandbox();

  // Read-only CJ stock check for the exact selected SKU. Never treats factory stock as warehouse stock.
  const supplierStatus = $('supplierStatus');
  if (supplierStatus) {
    fetch(API_BASE + '/api/cj-product', { cache: 'no-store', mode: 'cors' })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.ok || !data.inventoryChecked) throw new Error('Stock check unavailable');
        const variant = data.product?.variants?.find(item => item.variantSku === 'CJMY200580801AZ');
        if (!variant) throw new Error('Selected variant not found');
        const usRows = (variant.inventoryByCountry || []).filter(item => item.countryCode === 'US');
        const known = usRows.map(item => item.cjInventory).filter(value => Number.isFinite(value));
        if (!known.length) {
          supplierStatus.textContent = 'CJ US warehouse stock: not confirmed. Availability must be checked before an order.';
          supplierStatus.dataset.state = 'unknown';
          return;
        }
        const total = known.reduce((sum, value) => sum + value, 0);
        supplierStatus.textContent = total > 0
          ? 'CJ US warehouse stock check: ' + total + ' unit(s) reported. Stock can change before dispatch.'
          : 'CJ reports no stock for this variant in US warehouses right now.';
        supplierStatus.dataset.state = total > 0 ? 'available' : 'unavailable';
      })
      .catch(() => {
        supplierStatus.textContent = 'CJ stock status is temporarily unavailable. Availability is not guaranteed.';
        supplierStatus.dataset.state = 'unknown';
      });
  }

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
    fetch(API_BASE + '/api/health', {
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
 + (count * PRICE).toFixed(2);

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
    checkout.hidden = sandboxReady;
    checkout.disabled = true;
    checkout.textContent = 'Sandbox checkout unavailable';
    if (sandboxPayButton) {
      const unavailable = cart < 1 || cart > 10 || checkoutInProgress;
      sandboxPayButton.toggleAttribute('disabled', unavailable);
      sandboxPayButton.setAttribute('aria-disabled', String(unavailable));
    }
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

  // Optional PayPal v6 sandbox only. This remains unavailable unless the
  // server has explicit sandbox credentials and PAYPAL_SANDBOX_ENABLED=true.
  async function initPayPalSandbox() {
    // Never expose the sandbox payment test UI on the public GitHub Pages storefront.
    if (!isSandboxPreview) return;
    const mount = $('paypalSandbox');
    const status = $('paypalSandboxStatus');
    const buttonHost = $('paypalSandboxButton');
    if (!mount || !status || !buttonHost) return;
    try {
      const configResponse = await fetch(API_BASE + '/api/paypal-config', {
        cache: 'no-store', mode: 'cors'
      });
      const config = await configResponse.json();
      if (!configResponse.ok || !config.enabled || config.environment !== 'sandbox' || !config.clientId) return;

      status.textContent = 'PayPal sandbox test mode only. No real payments.';
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://www.sandbox.paypal.com/web-sdk/v6/core';
        script.async = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error('PayPal SDK could not load'));
        document.head.appendChild(script);
      });

      const sdk = await window.paypal.createInstance({
        clientId: config.clientId,
        components: ['paypal-payments'],
        pageType: 'checkout',
        locale: 'en-US'
      });
      const eligible = await sdk.findEligibleMethods({ currencyCode: 'USD', amount: money(cart || 1).slice(1) });
      if (!eligible.isEligible('paypal')) {
        status.textContent = 'PayPal sandbox is not eligible for this test account.';
        return;
      }

      const paypalButton = document.createElement('paypal-button');
      paypalButton.setAttribute('type', 'pay');
      paypalButton.setAttribute('class', 'paypal-gold');
      sandboxPayButton = paypalButton;
      buttonHost.replaceChildren(paypalButton);
      sandboxReady = true;
      mount.hidden = false;
      render();
      const session = sdk.createPayPalOneTimePaymentSession({
        onApprove: async data => {
          checkoutInProgress = true;
          render();
          status.textContent = 'Completing sandbox test…';
          const response = await fetch(API_BASE + '/api/paypal-capture-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: data.orderId }),
            mode: 'cors'
          });
          const result = await response.json();
          if (!response.ok || !result.ok) throw new Error(result.error || 'Sandbox capture failed');
          status.textContent = 'Sandbox test completed. No real money was collected.';
          cart = 0;
          checkoutInProgress = false;
          save();
        },
        onCancel: () => {
          checkoutInProgress = false;
          render();
          status.textContent = 'Sandbox payment cancelled.';
        },
        onError: error => {
          checkoutInProgress = false;
          render();
          status.textContent = 'PayPal sandbox error: ' + (error?.message || 'Please try again.');
        }
      });
      paypalButton.addEventListener('click', async () => {
        if (cart < 1 || cart > 10) {
          status.textContent = 'For this sandbox test, choose 1–10 items.';
          return;
        }
        checkoutInProgress = true;
        render();
        status.textContent = 'Opening PayPal sandbox…';
        const createOrder = fetch(API_BASE + '/api/paypal-create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quantity: cart }),
          mode: 'cors'
        }).then(async response => {
          const result = await response.json();
          if (!response.ok || !result.ok || !result.orderId) throw new Error(result.error || 'Could not create sandbox order');
          return { orderId: result.orderId };
        });
        try {
          await session.start({ presentationMode: 'auto' }, createOrder);
        } catch (error) {
          checkoutInProgress = false;
          render();
          status.textContent = 'PayPal sandbox error: ' + (error?.message || 'Please try again.');
        }
      });
    } catch (_) {
      sandboxReady = false;
      mount.hidden = true;
      status.textContent = 'PayPal sandbox is not configured yet.';
      render();
    }
  }
  initPayPalSandbox();

  // Read-only CJ stock check for the exact selected SKU. Never treats factory stock as warehouse stock.
  const supplierStatus = $('supplierStatus');
  if (supplierStatus) {
    fetch(API_BASE + '/api/cj-product', { cache: 'no-store', mode: 'cors' })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.ok || !data.inventoryChecked) throw new Error('Stock check unavailable');
        const variant = data.product?.variants?.find(item => item.variantSku === 'CJMY200580801AZ');
        if (!variant) throw new Error('Selected variant not found');
        const usRows = (variant.inventoryByCountry || []).filter(item => item.countryCode === 'US');
        const known = usRows.map(item => item.cjInventory).filter(value => Number.isFinite(value));
        if (!known.length) {
          supplierStatus.textContent = 'CJ US warehouse stock: not confirmed. Availability must be checked before an order.';
          supplierStatus.dataset.state = 'unknown';
          return;
        }
        const total = known.reduce((sum, value) => sum + value, 0);
        supplierStatus.textContent = total > 0
          ? 'CJ US warehouse stock check: ' + total + ' unit(s) reported. Stock can change before dispatch.'
          : 'CJ reports no stock for this variant in US warehouses right now.';
        supplierStatus.dataset.state = total > 0 ? 'available' : 'unavailable';
      })
      .catch(() => {
        supplierStatus.textContent = 'CJ stock status is temporarily unavailable. Availability is not guaranteed.';
        supplierStatus.dataset.state = 'unknown';
      });
  }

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
    fetch(API_BASE + '/api/health', {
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
