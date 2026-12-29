'use strict';
const $ = (id) => document.getElementById(id);
const money = (cents) =>
    new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(cents / 100);
const labels = { gifts: 'Gift bouquets', table: 'Table & floor', arches: 'Arches' };
const delivery = $('delivery').elements;
const form = $('details').elements;
let items = [],
    group = 'all',
    shown = 16,
    live = false,
    selected,
    latest;
let generation = 0,
    pricing = 0,
    schedule = 0,
    placing = false;
let cart = [];
let estimateTimer,
    estimateVersion = 0;
try {
    const saved = JSON.parse(sessionStorage.getItem('bc-cart'));
    if (Array.isArray(saved) && saved.every((x) => x.item?.id && x.item?.options && x.line?.name))
        cart = saved;
} catch {
    /* Browsing without session storage is supported. */
}

function element(tag, content, className) {
    const e = document.createElement(tag);
    if (content != null) e.textContent = content;
    if (className) e.className = className;
    return e;
}

async function api(path, body) {
    let r;
    try {
        r = await fetch(
            '/api/shop/' + path,
            body
                ? {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(body),
                  }
                : {}
        );
    } catch {
        throw new Error(path === 'orders'
            ? 'We lost the connection before we could confirm your order. Reconnect and try again with the same details.'
            : 'Check your internet connection and try again.');
    }
    const result = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(result.error || 'The shop is unavailable. Please call (02) 9716 7600.');
    return result;
}

function art(item, view = 'card') {
    const box = element('div', '', 'art');
    if (item?.image) {
        if (item.supplier) box.classList.add('studio');
        const img = element('img');
        img.alt = '';
        img.loading = view === 'hero' || view === 'detail' ? 'eager' : 'lazy';
        img.decoding = 'async';
        if (view === 'hero') img.fetchPriority = 'high';
        if (item.srcset) {
            img.width = img.height = 704;
            img.sizes = view === 'cart'
                ? '(max-width: 680px) 68px, 112px'
                : view === 'detail'
                  ? '(max-width: 680px) min(66vw, 300px), min(40vw, 390px)'
                  : '(max-width: 680px) 44vw, (max-width: 960px) 29vw, min(22vw, 290px)';
            img.srcset = item.srcset;
        }
        img.src = item.image;
        img.onerror = () => {
            box.textContent = 'Photo unavailable';
        };
        box.append(img);
    } else box.textContent = 'Photo unavailable';
    return box;
}

function show(id) {
    for (const page of ['shop', 'cart', 'confirmation']) $(page).hidden = page !== id;
    $('message').textContent = '';
    window.scrollTo(0, 0);
}
function save() {
    $('count').textContent = cart.reduce((sum, x) => sum + x.item.qty, 0);
    try {
        sessionStorage.setItem('bc-cart', JSON.stringify(cart));
    } catch {
        /* memory only */
    }
}
function browse() {
    if (location.hash) history.replaceState(null, '', '/shop/');
    show('shop');
    render();
}
function render() {
    const query = $('search').value.toLowerCase().trim().split(/\s+/);
    const matching = items.filter(
        (p) =>
            (group === 'all' || p.group === group) &&
            query.every((word) => [p.name, ...p.categories].join(' ').toLowerCase().includes(word))
    );
    $('products').replaceChildren();
    $('results').textContent = matching.length
        ? matching.length +
          ' design' +
          (matching.length === 1 ? '' : 's') +
          ' · Prices in AUD before delivery'
        : 'No matching designs. Try a different occasion or collection.';
    for (const p of matching.slice(0, shown)) {
        const button = element('button', '', 'card');
        button.append(
            art(p, $('products').childElementCount < 2 ? 'hero' : 'card'),
            element('span', p.name, 'name'),
            element('span', p.base ? money(p.base) : 'Choose size for price', 'price')
        );
        button.onclick = () => openDesign(p);
        $('products').append(button);
    }
    $('more').hidden = shown >= matching.length;
}

$('groups').onclick = (e) => {
    if (!e.target.dataset.group) return;
    group = e.target.dataset.group;
    for (const b of $('groups').children) b.setAttribute('aria-pressed', String(b === e.target));
    shown = 16;
    $('search').value = '';
    render();
};
$('search').oninput = () => {
    shown = 16;
    render();
};
$('more').onclick = () => {
    shown += 24;
    render();
};
$('close').onclick = () => $('design').close();
$('exitImage').onclick = () => $('enlarged').close();
$('enlarged').onclick = (e) => {
    if (e.target === $('enlarged')) $('enlarged').close();
};
$('design').onclose = () => {
    const url = new URL(location.href);
    if (url.searchParams.has('design')) {
        url.searchParams.delete('design');
        history.replaceState(history.state, '', url);
    }
    generation++;
};
$('basket').onclick = () => viewCart();
document.querySelectorAll('.back').forEach((b) => {
    b.onclick = browse;
});

function optionFields(fields) {
    const choices = $('choices');
    let previous, palette;
    for (const field of fields) {
        if (field.type === 'image-group') {
            if (previous !== field.label) {
                const section = element('details');
                section.open = !previous;
                palette = element('div', '', 'palette');
                section.append(element('summary', field.label), palette);
                choices.append(section);
                previous = field.label;
            }
            for (const c of field.choices) {
                const label = element('label', null, 'swatch');
                label.title = c.name;
                const box = element('input');
                box.type = 'checkbox';
                box.name = field.name;
                box.value = c.id;
                box.dataset.colour = c.name;
                box.setAttribute('aria-label', c.name);
                const image = element('img');
                image.loading = 'lazy';
                image.src = c.image;
                image.alt = '';
                label.append(box, image, element('span', c.name));
                palette.append(label);
            }
        } else if (field.type === 'checkbox') {
            const label = element('label', null, 'check');
            const box = element('input');
            box.type = 'checkbox';
            box.name = field.name;
            box.value = field.choices[0].id;
            label.append(box, field.label);
            choices.append(label);
        } else {
            const label = element('label', field.label);
            const select = element('select');
            select.name = field.name;
            select.required = field.required;
            if (field.choices.length > 1 && field.label !== 'Select Balloon Float Time')
                select.add(new Option('Choose an option', ''));
            for (const c of field.choices) select.add(new Option(c.name, c.id));
            label.append(select);
            choices.append(label);
        }
    }
}

async function openDesign(p) {
    const current = ++generation;
    selected = p;
    const picture = art(p, 'detail');
    $('picture').replaceChildren(picture);
    if (p.large) {
        const enlarge = element('button', null, 'enlarge');
        enlarge.type = 'button';
        enlarge.setAttribute('aria-label', 'Enlarge ' + p.name);
        enlarge.append(picture);
        enlarge.onclick = () => {
            $('enlarged').classList.toggle('studio', !!p.supplier);
            $('largeImage').alt = p.name;
            $('largeImage').src = p.large;
            $('enlarged').showModal();
        };
        const caption = p.supplier ? 'Colours and prints may vary.' : 'Illustration only. Colours and prints may vary.';
        $('picture').replaceChildren(enlarge, element('p', caption, 'caption'));
    }
    $('collection').textContent = labels[p.group];
    $('title').textContent = p.name;
    $('choices').replaceChildren();
    $('description').textContent = 'Checking options…';
    $('selection').textContent = '';
    $('add').disabled = true;
    $('add').textContent = 'Add to cart';
    $('qty').value = 1;
    $('design').showModal();
    $('design').scrollTop = 0;
    try {
        const info = await api('product/' + p.id);
        if (current !== generation) return;
        const ul = element('ul');
        for (const row of info.description) ul.append(element('li', row));
        $('description').replaceChildren(ul);
        optionFields(info.fields);
        $('add').disabled = false;
        updateOptions();
    } catch (error) {
        if (current === generation) $('description').textContent = error.message;
    }
}

function updateOptions() {
    const selectedColours = [...$('choices').querySelectorAll('[data-colour]:checked')].map(
        (box) => box.dataset.colour
    );
    $('selection').textContent =
        selectedColours.join(', ') ||
        ($('choices').querySelector('.swatch') ? 'Choose at least one colour.' : '');
    clearTimeout(estimateTimer);
    const version = ++estimateVersion,
        design = generation;
    $('add').textContent = selected.base ? 'Add to cart' : 'Check price & add to cart';
    if (
        $('add').disabled ||
        !$('configure').checkValidity() ||
        ($('choices').querySelector('.swatch') && !selectedColours.length)
    )
        return;
    const item = configuredItem();
    if (!Object.keys(item.options).length && selected.base) {
        $('add').textContent = 'Add to cart · ' + money(selected.base * item.qty);
        return;
    }
    $('add').textContent = 'Checking price…';
    estimateTimer = setTimeout(async () => {
        try {
            const { quote } = await api('quote', { items: [item] });
            if (version === estimateVersion && design === generation)
                $('add').textContent = 'Add to cart · ' + money(quote.subtotal);
        } catch (error) {
            if (version !== estimateVersion || design !== generation) return;
            $('selection').textContent = error.message;
            $('add').textContent = 'Check price & add to cart';
        }
    }, 450);
}
function configuredItem() {
    const options = {};
    for (const [key, value] of new FormData($('configure')))
        if (value !== '') (options[key] ||= []).push(value);
    return { id: selected.id, qty: Number($('qty').value), options };
}
$('configure').oninput = updateOptions;
$('configure').onsubmit = async (e) => {
    e.preventDefault();
    if ($('add').disabled) return;
    if ($('choices').querySelector('.swatch') && !$('choices').querySelector('[data-colour]:checked')) {
        $('selection').textContent = 'Select at least one balloon colour above.';
        return;
    }
    const current = generation;
    const item = configuredItem();
    clearTimeout(estimateTimer);
    ++estimateVersion;
    if (cart.length >= 30) {
        $('selection').textContent = 'For larger orders, please call the studio.';
        return;
    }
    $('add').disabled = true;
    $('configure').inert = true;
    $('add').textContent = 'Checking price…';
    try {
        const { quote } = await api('quote', { items: [item] });
        if (current !== generation) return;
        cart.push({ item, line: quote.items[0] });
        $('design').close();
        save();
        viewCart();
    } catch (error) {
        $('selection').textContent = error.message;
    } finally {
        $('configure').inert = false;
        if (generation === current) {
            $('add').disabled = false;
            $('add').textContent = 'Add to cart';
        }
    }
};

function invalidate() {
    ++pricing;
    latest = null;
    $('details').hidden = true;
    $('deliveryNote').textContent = '';
    form.terms.checked = false;
    const subtotal = cart.reduce((n, x) => n + x.line.amount, 0);
    summary({ subtotal });
}
function summary(quote) {
    $('totals').replaceChildren();
    for (const [key, name] of Object.entries({
        subtotal: 'Items',
        shipping: 'Courier',
        fees: 'Additional fees',
        tax: 'Tax',
        total: 'Total',
    })) {
        if (key !== 'subtotal' && !quote[key]) continue;
        const line = element('div', name, 'sum');
        line.append(element('strong', money(quote[key])));
        $('totals').append(line);
    }
}

function viewCart() {
    show('cart');
    invalidate();
    $('lines').replaceChildren();
    $('delivery').hidden = !cart.length;
    if (!cart.length) $('lines').textContent = 'Your cart is empty. Choose a bouquet or arch to get started.';
    cart.forEach(({ item, line }, index) => {
        const box = element('div', null, 'line');
        const design = items.find((p) => p.id === item.id);
        const title = element('div');
        const remove = element('button', 'Remove');
        remove.setAttribute('aria-label', 'Remove ' + line.name);
        remove.onclick = () => {
            cart.splice(index, 1);
            save();
            viewCart();
        };
        title.append(
            element('h3', design?.name || line.name),
            element('p', line.options.join(' · ')),
            remove
        );
        const quantity = element('label', 'Quantity');
        const input = element('input');
        Object.assign(input, { type: 'number', min: 1, max: 99, value: item.qty });
        input.oninput = () => {
            if (!input.validity.valid || !input.value) return;
            line.amount = Math.round((line.amount * Number(input.value)) / item.qty);
            item.qty = Number(input.value);
            amount.textContent = money(line.amount);
            invalidate();
            save();
        };
        input.onchange = () => {
            input.value = item.qty;
        };
        quantity.append(input);
        const amount = element('strong', money(line.amount));
        box.append(art(design, 'cart'), title, amount, quantity);
        $('lines').append(box);
    });
}

$('delivery').oninput = invalidate;
delivery.date.onchange = async () => {
    const n = ++schedule;
    const slot = delivery.slot;
    slot.disabled = true;
    slot.replaceChildren(new Option('Checking times…', ''));
    try {
        const value = await api('slots/' + delivery.date.value);
        if (n !== schedule) return;
        slot.replaceChildren(new Option('Select a time', ''));
        for (const key of value.slots) {
            const title = key === 'asap' ? 'As soon as possible' : key;
            slot.add(new Option(title + (value.charges?.[key] ? ' · +' + value.charges[key] : ''), key));
        }
        slot.disabled = false;
    } catch (error) {
        if (n !== schedule) return;
        slot.replaceChildren(new Option('Choose another date', ''));
        $('deliveryNote').textContent = error.message;
    }
};

$('delivery').onsubmit = async (e) => {
    e.preventDefault();
    if (!cart.length || !delivery.slot.value || delivery.slot.disabled) return;
    invalidate();
    const n = pricing;
    const body = { items: cart.map((x) => x.item), delivery: Object.fromEntries(new FormData(e.target)) };
    $('deliveryNote').textContent = 'Checking the courier rate and time slot…';
    try {
        const value = await api('quote', body);
        if (n !== pricing) return;
        value.quote.items.forEach((line, i) => {
            cart[i].line = line;
        });
        save();
        viewCart();
        latest = { ...body, ...value };
        summary(value.quote);
        $('details').hidden = false;
        $('finalTotal').textContent = 'Total including delivery ' + money(value.quote.total);
        $('pay').textContent = live
            ? 'Continue to payment · ' + money(value.quote.total)
            : 'Payment unavailable in preview';
        $('pay').disabled = !live;
        $('payNote').textContent = live
            ? ''
            : 'Preview only. Leave personal details blank. No order will be placed.';
        if (!live) for (const field of form) field.disabled = true;
        const review = matchMedia('(max-width: 960px)').matches
            ? document.querySelector('aside')
            : $('details');
        review.scrollIntoView({ block: 'start' });
    } catch (error) {
        if (n === pricing) $('deliveryNote').textContent = error.message;
    }
};

for (const prefix of ['recipient', 'billing']) {
    const fields = {
        first_name: 'First name',
        last_name: 'Last name',
        phone: 'Phone',
        address_1: 'Street, unit and venue',
    };
    if (prefix === 'billing') Object.assign(fields, { city: 'Suburb', state: 'State', postcode: 'Postcode' });
    for (const [key, label] of Object.entries(fields)) {
        const wrap = element('label', label);
        const field = element(key === 'state' ? 'select' : 'input');
        if (key === 'state')
            for (const region of ['NSW', 'ACT', 'VIC', 'QLD', 'SA', 'TAS', 'WA', 'NT'])
                field.add(new Option(region, region));
        if (key === 'phone') field.type = 'tel';
        field.name = prefix + '_' + key;
        field.autocomplete =
            (prefix === 'billing' ? 'billing ' : 'shipping ') +
            {
                first_name: 'given-name',
                last_name: 'family-name',
                phone: 'tel',
                address_1: 'address-line1',
                city: 'address-level2',
                state: 'address-level1',
                postcode: 'postal-code',
            }[key];
        field.required = true;
        field.disabled = prefix === 'billing';
        wrap.append(field);
        $(prefix).append(wrap);
    }
}
form.same.onchange = () => {
    $('billing').hidden = form.same.checked;
    for (const input of $('billing').querySelectorAll('input,select')) input.disabled = form.same.checked;
};

$('details').onsubmit = async (e) => {
    e.preventDefault();
    if (!live || !latest || placing) return;
    if (navigator.onLine === false) {
        $('payNote').textContent = 'You’re offline. Reconnect before continuing to payment.';
        return;
    }
    const entries = [...new FormData(e.target)];
    const address = (prefix) =>
        Object.fromEntries(
            entries
                .filter(([k]) => k.startsWith(prefix + '_'))
                .map(([k, v]) => [k.slice(prefix.length + 1), v])
        );
    const { city, postcode } = latest.delivery;
    const shipping = { ...address('recipient'), city, postcode, state: 'NSW' };
    const billing = { ...(form.same.checked ? shipping : address('billing')), email: form.email.value };
    const body = {
        ...latest,
        shipping,
        billing,
        accepted: form.terms.checked,
        notes: form.notes.value,
        gift: form.gift.value,
    };
    placing = true;
    $('cart').inert = true;
    $('payNote').textContent = 'Preparing your secure payment page…';
    try {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(body)));
        const attemptKey = 'bc-attempt-' + Array.from(new Uint8Array(digest)).join('-');
        try {
            body.attempt = sessionStorage.getItem(attemptKey) || crypto.randomUUID();
            sessionStorage.setItem(attemptKey, body.attempt);
        } catch {
            throw new Error('Allow website storage in your browser to continue to payment.');
        }
        const result = await api('orders', body);
        try {
            sessionStorage.setItem('bc-checkout-ref', result.reference);
        } catch {
            // The payment link is already valid even if the cart cannot be cleared on return.
        }
        if (result.paymentUrl) location.assign(result.paymentUrl);
        else location.hash = 'order/' + result.reference + '/' + result.proof;
    } catch (error) {
        $('payNote').textContent = error.message;
    } finally {
        $('cart').inert = false;
        placing = false;
    }
};

async function checkStatus() {
    if (!location.hash.startsWith('#order/')) {
        if (!$('confirmation').hidden) browse();
        return;
    }
    show('confirmation');
    const [, reference, proof] = location.hash.split('/');
    $('status').textContent = 'Checking payment with Balloon Inflation…';
    $('recheck').hidden = true;
    try {
        const result = await api('status', { reference, proof });
        const copy = {
            paid: 'Payment received',
            pending: 'Payment pending',
            failed: 'Payment failed',
            cancelled: 'Order cancelled',
            partially_refunded: 'Partly refunded',
            refunded: 'Payment refunded',
            review: 'We need to check this order',
        };
        $('status').replaceChildren(
            element('h1', copy[result.payment] || 'Checking your order'),
            element('p', 'Ballooncini ' + reference + ' · Balloon Inflation #' + result.wooId),
            element(
                'p',
                'Order total ' +
                    money(result.total) +
                    (result.refunded ? ' · Refunded ' + money(result.refunded) : '')
            )
        );
        if (result.payment === 'paid' && sessionStorage.getItem('bc-checkout-ref') === reference) {
            cart = [];
            save();
            sessionStorage.removeItem('bc-checkout-ref');
        } else if (['pending', 'review'].includes(result.payment)) {
            $('status').append(element('p', 'Please check again before making another payment.'));
            $('recheck').hidden = false;
        }
    } catch (error) {
        $('status').textContent = 'We could not confirm payment. Please check again before paying.';
        $('recheck').hidden = false;
    }
}

async function init() {
    save();
    checkStatus();
    $('recheck').onclick = checkStatus;
    window.addEventListener('hashchange', checkStatus);
    try {
        const catalogue = await api('catalogue');
        live = catalogue.live;
        $('preview').hidden = live;
        items = catalogue.items;
        const first = [964, 31824, 1099, 30185, 34415, 1096, 967, 31643];
        const rank = (p) => (first.includes(p.id) ? first.indexOf(p.id) : p.image ? 100 : 101);
        items.sort((a, b) => rank(a) - rank(b));
        delivery.date.min = catalogue.today;
        const end = new Date(catalogue.today);
        end.setUTCDate(end.getUTCDate() + catalogue.days - 1);
        delivery.date.max = end.toISOString().slice(0, 10);
        render();
        // A payment return always takes precedence over a featured design.
        const id = new URLSearchParams(location.search).get('design');
        if (id && !location.hash) {
            const design = items.find((item) => String(item.id) === id);
            if (design) openDesign(design);
        }
    } catch (error) {
        $('results').textContent = error.message + ' ';
        const retry = element('button', 'Reload shop', 'secondary');
        retry.onclick = () => location.reload();
        $('results').append(retry);
    }
}
init();
