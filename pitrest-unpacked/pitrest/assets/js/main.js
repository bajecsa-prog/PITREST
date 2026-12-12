(function () {
  'use strict';

  document.documentElement.classList.add('js');

  var cfg = window.PITREST_CONFIG || {};
  var STORAGE_KEY = 'pitrest-cart-v1';
  var MAX_QTY = Math.max(1, parseInt(cfg.maxQuantity, 10) || 10);
  var PRICE_SET = typeof cfg.price === 'number' && isFinite(cfg.price) && cfg.price >= 0;
  var SYM = cfg.currencySymbol || '';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function clampQty(value) {
    var n = parseInt(value, 10);
    if (!isFinite(n)) n = 1;
    return Math.min(MAX_QTY, Math.max(1, n));
  }

  function formatPrice(amount) {
    return SYM + amount.toFixed(2) + (SYM ? '' : ' ' + (cfg.currency || ''));
  }

  /* ---------- Simple labels driven by config ---------- */

  $$('[data-price]').forEach(function (el) {
    el.textContent = PRICE_SET ? formatPrice(cfg.price) : 'Price to be confirmed';
  });

  $$('[data-year]').forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });

  var emailPlaceholder = $('[data-contact-placeholder]');
  var emailLink = $('[data-contact-link]');
  if (cfg.contactEmail && emailLink) {
    emailLink.href = 'mailto:' + cfg.contactEmail;
    emailLink.textContent = cfg.contactEmail;
    emailLink.hidden = false;
    if (emailPlaceholder) emailPlaceholder.hidden = true;
  }

  var socialBox = $('[data-social]');
  if (socialBox && Array.isArray(cfg.socialLinks) && cfg.socialLinks.length) {
    socialBox.innerHTML = '';
    cfg.socialLinks.forEach(function (s) {
      var a = document.createElement('a');
      a.href = s.url;
      a.textContent = s.label;
      a.target = '_blank';
      a.rel = 'noopener';
      var li = document.createElement('li');
      li.appendChild(a);
      socialBox.appendChild(li);
    });
  }

  /* ---------- Mobile navigation ---------- */

  var menuToggle = $('.menu-toggle');
  var nav = $('#primary-nav');

  function setMenu(open) {
    if (!menuToggle || !nav) return;
    menuToggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
  }

  if (menuToggle && nav) {
    menuToggle.addEventListener('click', function () {
      setMenu(menuToggle.getAttribute('aria-expanded') !== 'true');
    });
    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) setMenu(false);
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') setMenu(false);
  });

  /* ---------- Dialogs (cart and notices) ---------- */

  function openDialog(d) {
    if (!d || d.open) return;
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
  }

  function closeDialog(d) {
    if (!d) return;
    if (typeof d.close === 'function') d.close();
    else d.removeAttribute('open');
  }

  $$('dialog').forEach(function (d) {
    // Click on the backdrop (the dialog element itself) closes it.
    d.addEventListener('click', function (e) {
      if (e.target === d) closeDialog(d);
    });
  });

  $$('[data-dialog-close]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      closeDialog(btn.closest('dialog'));
    });
  });

  /* ---------- Quantity steppers ---------- */

  $$('[data-qty-step]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var input = btn.closest('.stepper').querySelector('input');
      var step = parseInt(btn.getAttribute('data-qty-step'), 10);
      input.value = clampQty(parseInt(input.value, 10) + step);
    });
  });

  $$('.stepper input').forEach(function (input) {
    input.addEventListener('change', function () {
      input.value = clampQty(input.value);
    });
  });

  /* ---------- Cart ---------- */

  var cartDialog = document.getElementById('cart-dialog');
  var noticeDialog = document.getElementById('notice-dialog');
  var cartLines = $('[data-cart-lines]');
  var cartEmpty = $('[data-cart-empty]');
  var cartFoot = $('[data-cart-foot]');
  var cartSubtotal = $('[data-cart-subtotal]');
  var liveRegion = $('[data-live]');

  function loadCart() {
    try {
      var data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      if (!Array.isArray(data)) return [];
      return data
        .filter(function (l) {
          return l && l.sku === cfg.sku && Number.isInteger(l.qty) && l.qty > 0;
        })
        .map(function (l) {
          return { sku: l.sku, qty: Math.min(MAX_QTY, l.qty) };
        });
    } catch (err) {
      return [];
    }
  }

  var cart = loadCart();

  function saveCart() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch (err) {
      // Storage unavailable (private mode, blocked): the cart still works
      // for the current page view.
    }
  }

  function itemCount() {
    return cart.reduce(function (sum, l) { return sum + l.qty; }, 0);
  }

  function cartTotal() {
    return cart.reduce(function (sum, l) {
      return sum + l.qty * (PRICE_SET ? cfg.price : 0);
    }, 0);
  }

  function announce(message) {
    if (liveRegion) liveRegion.textContent = message;
  }

  function findLine(sku) {
    for (var i = 0; i < cart.length; i++) {
      if (cart[i].sku === sku) return cart[i];
    }
    return null;
  }

  function persist() {
    saveCart();
    renderCart();
  }

  function addItem(qty) {
    var line = findLine(cfg.sku);
    if (line) line.qty = clampQty(line.qty + qty);
    else cart.push({ sku: cfg.sku, qty: clampQty(qty) });
    persist();
  }

  function setLineQty(sku, qty) {
    var line = findLine(sku);
    if (!line) return;
    line.qty = clampQty(qty);
    persist();
  }

  function removeLine(sku) {
    cart = cart.filter(function (l) { return l.sku !== sku; });
    persist();
  }

  function stepButton(label, delta, line) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.setAttribute('aria-label', (delta > 0 ? 'Increase' : 'Decrease') + ' quantity');
    btn.addEventListener('click', function () {
      setLineQty(line.sku, line.qty + delta);
    });
    return btn;
  }

  function buildLine(line) {
    var li = document.createElement('li');
    li.className = 'cart-line';

    var img = document.createElement('img');
    img.className = 'cart-thumb';
    img.src = cfg.thumbnail || '';
    img.alt = '';
    img.width = 64;
    img.height = 64;

    var body = document.createElement('div');

    var name = document.createElement('p');
    name.className = 'cart-line-name';
    name.textContent = cfg.productName || 'Product';

    var stepper = document.createElement('div');
    stepper.className = 'stepper';
    var input = document.createElement('input');
    input.type = 'number';
    input.min = '1';
    input.max = String(MAX_QTY);
    input.inputMode = 'numeric';
    input.value = String(line.qty);
    input.setAttribute('aria-label', 'Quantity');
    input.addEventListener('change', function () {
      setLineQty(line.sku, input.value);
    });
    stepper.appendChild(stepButton('−', -1, line));
    stepper.appendChild(input);
    stepper.appendChild(stepButton('+', 1, line));

    var remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'link-btn';
    remove.textContent = 'Remove';
    remove.addEventListener('click', function () {
      removeLine(line.sku);
      announce('Item removed from cart.');
    });

    body.appendChild(name);
    body.appendChild(stepper);
    body.appendChild(remove);

    var total = document.createElement('p');
    total.className = 'cart-line-total';
    total.textContent = PRICE_SET ? formatPrice(line.qty * cfg.price) : '—';

    li.appendChild(img);
    li.appendChild(body);
    li.appendChild(total);
    return li;
  }

  function renderCart() {
    var n = itemCount();

    $$('[data-cart-count]').forEach(function (badge) {
      badge.textContent = String(n);
      badge.hidden = n === 0;
    });

    $$('[data-cart-button]').forEach(function (btn) {
      btn.setAttribute('aria-label', 'Open cart, ' + n + (n === 1 ? ' item' : ' items'));
    });

    if (cartLines) {
      cartLines.innerHTML = '';
      cart.forEach(function (line) { cartLines.appendChild(buildLine(line)); });
    }
    if (cartEmpty) cartEmpty.hidden = n > 0;
    if (cartFoot) cartFoot.hidden = n === 0;
    if (checkoutBtn) {
      var ready = !!(cfg.checkoutEnabled && cfg.checkoutUrl);
      checkoutBtn.disabled = !ready;
      checkoutBtn.textContent = ready ? 'CHECKOUT' : 'CHECKOUT NOT YET AVAILABLE';
    }
    if (cartSubtotal) {
      cartSubtotal.textContent = PRICE_SET ? formatPrice(cartTotal()) : 'To be confirmed';
    }
  }

  function checkout() {
    if (!cart.length) return;
    if (cfg.checkoutEnabled && cfg.checkoutUrl) {
      window.location.href = cfg.checkoutUrl;
      return;
    }
    closeDialog(cartDialog);
    openDialog(noticeDialog);
  }

  var checkoutBtn = $('[data-checkout]');
  if (checkoutBtn) checkoutBtn.addEventListener('click', checkout);

  $$('[data-dialog-open]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var target = document.getElementById(btn.getAttribute('data-dialog-open'));
      if (target === cartDialog) renderCart();
      openDialog(target);
    });
  });

  // Add-to-cart buttons
  $$('[data-add-to-cart]').forEach(function (btn) {
    if (!PRICE_SET) {
      btn.disabled = true;
      btn.textContent = 'Price to be confirmed';
      return;
    }
    btn.addEventListener('click', function () {
      var stepper = btn.closest('.buy-box').querySelector('.stepper input');
      var qty = clampQty(stepper ? stepper.value : 1);
      addItem(qty);
      announce('Added ' + qty + ' to cart.');
      openDialog(cartDialog);
    });
  });

  renderCart();

  /* ---------- Product gallery ---------- */

  var FALLBACK_IMAGE = 'assets/img/placeholder-main.svg';
  var mainImage = document.getElementById('gallery-main');
  var thumbs = $$('.thumb[data-src]');
  var galleryIndex = 0;

  function fallbackOnError(img) {
    img.addEventListener('error', function () {
      if (img.getAttribute('src') !== FALLBACK_IMAGE) {
        img.src = FALLBACK_IMAGE;
        img.alt = 'Image unavailable';
      }
    });
  }

  function showGallery(index) {
    if (!mainImage || !thumbs.length) return;
    galleryIndex = (index + thumbs.length) % thumbs.length;
    var thumb = thumbs[galleryIndex];
    mainImage.classList.add('is-fading');
    setTimeout(function () {
      mainImage.src = thumb.getAttribute('data-src');
      mainImage.alt = thumb.getAttribute('data-alt') || '';
      mainImage.classList.remove('is-fading');
    }, 160);
    thumbs.forEach(function (t, i) {
      t.setAttribute('aria-pressed', i === galleryIndex ? 'true' : 'false');
    });
  }

  if (mainImage) fallbackOnError(mainImage);
  $$('img').forEach(fallbackOnError);

  thumbs.forEach(function (thumb, i) {
    thumb.addEventListener('click', function () { showGallery(i); });
  });

  $$('[data-gallery-step]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      showGallery(galleryIndex + parseInt(btn.getAttribute('data-gallery-step'), 10));
    });
  });

  if (mainImage) {
    // Swipe on touch screens (Android and iOS) to change image.
    var touchStartX = null;
    mainImage.parentNode.addEventListener('touchstart', function (e) {
      touchStartX = e.changedTouches[0].clientX;
    }, { passive: true });
    mainImage.parentNode.addEventListener('touchend', function (e) {
      if (touchStartX === null) return;
      var dx = e.changedTouches[0].clientX - touchStartX;
      touchStartX = null;
      if (Math.abs(dx) > 40) showGallery(galleryIndex + (dx < 0 ? 1 : -1));
    }, { passive: true });
  }

  /* ---------- Reveal on scroll (skipped for reduced motion) ---------- */

  var reveals = $$('.reveal');
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if ('IntersectionObserver' in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add('is-visible'); });
  }
})();
