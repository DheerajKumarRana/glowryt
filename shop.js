/* ---------- Cart and search ----------
   Products are read from the cards on the page. The cart is kept in this browser only;
   checkout stays switched off until the site is connected to a shop system such as Shopify. */
(() => {
  const panel = name => document.querySelector(`[data-panel="${name}"]`), cart = panel('cart'), search = panel('search');
  document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.open === 'search') { input.value = ''; find(); }
    openPanel(panel(b.dataset.open));
    if (b.dataset.open === 'search') input.focus();
  }));
  const make = (tag, props, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };

  const products = new Map([...document.querySelectorAll('[data-product]')].map(card => [card.dataset.product, {
    name: card.querySelector('h3').textContent, price: Number(card.querySelector('.buy b').textContent.replace(/[^\d]/g, '')), image: `assets/b-${card.dataset.product}.webp`
  }]));
  const money = n => 'Rs. ' + n.toLocaleString('en-IN');

  /* Cart */
  let items = {}; // { lime: 2 }
  try { for (const [id, n] of Object.entries(JSON.parse(localStorage.glowrytCart || '{}'))) if (products.has(id) && n > 0) items[id] = Math.min(99, Math.floor(n)); } catch { /* storage blocked: the cart lasts for this visit */ }
  const list = cart.querySelector('.cart-items'), count = document.querySelector('.count'), opener = document.querySelector('[data-open="cart"]');
  function set(id, n) {
    if (n > 0) items[id] = Math.min(n, 99); else delete items[id];
    try { localStorage.glowrytCart = JSON.stringify(items); } catch { /* as above */ }
    draw();
  }
  function draw() {
    const ids = Object.keys(items), total = ids.reduce((sum, id) => sum + items[id], 0);
    count.hidden = !total; count.textContent = total;
    opener.setAttribute('aria-label', total ? `Cart, ${total} item${total > 1 ? 's' : ''}` : 'Cart, empty');
    list.hidden = cart.querySelector('.cart-end').hidden = !total; cart.querySelector('.cart-empty').hidden = !!total;
    cart.querySelector('.cart-end b').textContent = money(ids.reduce((sum, id) => sum + items[id] * products.get(id).price, 0));
    const held = document.activeElement?.dataset?.key; // keep the keyboard where it was
    list.replaceChildren(...ids.map(id => {
      const p = products.get(id), button = (key, text, label, n, className = '') => {
        const b = make('button', { type: 'button', textContent: text, className, onclick: () => set(id, n) }); b.dataset.key = key + id; b.setAttribute('aria-label', label); return b;
      };
      return make('li', {}, make('img', { src: p.image, alt: '' }), make('b', { textContent: p.name }), make('span', { textContent: money(p.price * items[id]) }),
        make('div', { className: 'many' }, button('less', '\u2212', `One less ${p.name}`, items[id] - 1), make('output', { textContent: items[id] }), button('more', '+', `One more ${p.name}`, items[id] + 1)),
        button('remove', 'Remove', `Remove ${p.name}`, 0, 'remove'));
    }));
    if (held) (list.querySelector(`[data-key="${held}"]`) || cart.querySelector('.menu-close')).focus();
  }
  document.querySelectorAll('[data-product] .buy a, [data-add]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    const id = a.dataset.add || a.closest('[data-product]').dataset.product;
    set(id, (items[id] || 0) + 1);
    count.classList.remove('pop'); void count.offsetWidth; count.classList.add('pop');
    openPanel(cart);
  }));
  document.querySelectorAll('[data-add]').forEach(b => b.setAttribute('aria-label', `Add ${products.get(b.dataset.add).name} to cart`));
  draw();

  /* Search */
  const input = search.querySelector('input'), title = search.querySelector('.search-title'), results = search.querySelector('.search-results');
  const entries = [
    ...[...products].map(([id, p]) => ({ text: p.name, more: 'flavour drink bottle collagen ' + id, note: money(p.price), image: p.image, to: '#product', product: id })),
    ...[...document.querySelectorAll('.faq details')].map(d => ({ text: d.querySelector('summary').textContent, more: d.querySelector('p').textContent, to: '#faqs', question: d }))
  ];
  function find() {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    const found = entries.filter(e => words.length ? words.every(w => (e.text + ' ' + e.more).toLowerCase().includes(w)) : e.product);
    title.textContent = !words.length ? 'Flavours' : found.length ? `${found.length} result${found.length > 1 ? 's' : ''}` : `Nothing found for "${input.value.trim()}". Try lime, matcha or watermelon.`;
    results.replaceChildren(...found.map(e => {
      const a = make('a', { href: e.to }, ...(e.image ? [make('img', { src: e.image, alt: '' })] : []), make('b', { textContent: e.text }), ...(e.note ? [make('span', { textContent: e.note })] : []));
      a.addEventListener('click', () => {
        if (e.question) e.question.open = true;
        else { const card = document.querySelector(`[data-product="${e.product}"]`), row = card.parentElement; row.scrollTo({ left: card.offsetLeft - row.offsetLeft - 20 }); }
      });
      return make('li', {}, a);
    }));
  }
  input.addEventListener('input', find);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') results.querySelector('a')?.click();
    if (e.key === 'Escape') { e.preventDefault(); closePanel(search); } // otherwise the first press only clears the box
  });
})();
