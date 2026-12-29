const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes, createHmac } = require('node:crypto');
const fs = require('node:fs');
const express = require('express');
const { Pool } = require('pg');
const shop = require('../routes/shop');
const { bridge, orders, cartInput, checkQuote } = require('../services/balloonShop');

const key = randomBytes(32).toString('hex');
const cart = {
    items: [
        {
            id: 964,
            qty: 1,
            options: { 'select-600dd8fa80c2c': ['0'], 'image-group-1623112558619': ['32451'] },
        },
    ],
    delivery: { city: 'Haberfield', postcode: '2045', slot: '09:00 AM - 11:00 AM', date: '2027-05-01' },
};
const quote = {
    items: [{ id: 964, qty: 1, name: 'Bouquet', options: ['Crystal Clear'], amount: 2490 }],
    currency: 'AUD',
    subtotal: 2490,
    shipping: 3000,
    fees: 0,
    tax: 0,
    total: 5490,
};
const address = {
    first_name: 'Test',
    last_name: 'Buyer',
    phone: '0200000000',
    city: 'Haberfield',
    postcode: '2045',
    state: 'NSW',
    address_1: 'Test street',
};
const purchase = () => ({
    ...cart,
    shipping: address,
    billing: { ...address, email: 'test@example.invalid' },
    attempt: randomUUID(),
    accepted: true,
    quote,
    signature: orders(null, null, key).signature(cartInput(cart), quote),
});
const pending = {
    wooId: 88,
    currency: 'AUD',
    total: 5490,
    refunded: 0,
    status: 'pending',
    paid: false,
    transaction: null,
    paymentUrl: 'https://ballooninflation.com.au/checkout/order-pay/88/?pay_for_order=true&key=wc_order_test',
};
const paid = { ...pending, paymentUrl: null, paid: true, transaction: '123456', status: 'processing' };
const pgUrl = process.env.BC_TEST_POSTGRES;
const pgTest = (name, fn) =>
    test(name, { skip: !pgUrl }, async () => {
        // Dedicated disposable schema. Never read DATABASE_URL or .env for tests.
        const schema = 'bc_test_' + randomBytes(10).toString('hex');
        const db = new Pool({ connectionString: pgUrl, options: '-c search_path=' + schema });
        try {
            await db.query('CREATE SCHEMA ' + schema);
            const migrate = fs.readFileSync(__dirname + '/../migrations/003_ballooncini_orders.sql', 'utf8');
            await db.query(migrate);
            await db.query(migrate);
            await fn(db);
        } finally {
            await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
            await db.end();
        }
    });

test('only validated options and the cart go to WooCommerce for pricing', () => {
    const clean = cartInput({ ...cart, total: 1, card: 'reject', items: [{ ...cart.items[0], price: 1 }] });
    assert.deepEqual(clean, cart);
    for (const qty of [0, -1, 100, 1.2, '5'])
        assert.throws(() => cartInput({ items: [{ ...cart.items[0], qty }] }));
    assert.throws(() => cartInput({ items: [{ ...cart.items[0], options: { value: ['1'] } }] }));
    assert.throws(() => cartInput({ ...cart, delivery: { ...cart.delivery, postcode: '4000' } }));
});
test('reject free, mismatched and non-AUD quotes', () => {
    checkQuote(cart, quote);
    for (const change of [
        { total: 1 },
        { currency: 'USD' },
        { items: [] },
        { shipping: 0, total: 2490 },
        { fees: -100 },
    ])
        assert.throws(() => checkQuote(cart, { ...quote, ...change }));
});
test('signature covers route, exact JSON and timestamp, without following redirects', async () => {
    const call = bridge(key, async (url, opts) => {
        assert.equal(opts.redirect, 'error');
        assert.equal(url, 'https://ballooninflation.com.au/wp-json/ballooncini/v1/quote');
        const message = [opts.headers['X-BC-Time'], '/ballooncini/v1/quote', opts.body].join('\n');
        assert.equal(opts.headers['X-BC-Signature'], createHmac('sha256', key).update(message).digest('hex'));
        return { ok: true, json: async () => quote };
    });
    assert.deepEqual(await call('quote', cart), quote);
});
test('forged quotes, mismatched suburb, invalid contact and unaccepted terms cannot reach checkout', async () => {
    const app = orders(null, null, key);
    for (const edit of [
        { signature: 'x' },
        { quote: { ...quote, total: 1 } },
        { accepted: false },
        { shipping: { ...address, city: 'Other' } },
        { billing: { ...address, email: 'a@example.com,b@example.com' } },
    ])
        await assert.rejects(
            app.place({ ...purchase(), ...edit }),
            (e) => e.status === 409 || e.status === 422
        );
    await assert.rejects(app.read('BC-1234567890123456', 'fake'), { status: 404 });
});
test('preview allows quotes but rejects order creation, admin access and cross-site requests', async () => {
    const app = express();
    app.use(
        '/api/shop',
        shop({}, { BALLOONCINI_STORE_MODE: 'preview', BALLOONCINI_STORE_KEY: key }, async (action) => {
            assert.equal(action, 'quote');
            return quote;
        })
    );
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    try {
        const post = (path, headers) =>
            fetch('http://127.0.0.1:' + server.address().port + '/api/shop/' + path, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...headers },
                body: JSON.stringify(cart),
            });
        assert.equal((await post('orders')).status, 403);
        assert.equal((await post('admin')).status, 401);
        assert.equal((await post('quote', { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
        assert.equal((await post('quote')).status, 200);
    } finally {
        server.close();
    }
});

pgTest(
    'a retried checkout links to one order and contains no saved contact, address or pay key',
    async (db) => {
        let creates = 0;
        const remote = async (name, data) => {
            if (name === 'order') {
                creates++;
                assert.equal(data.expected, 5490);
            }
            return { reference: data.reference, ...pending };
        };
        const app = orders(db, remote, key);
        const body = purchase();
        const first = await app.place(body);
        assert.equal(first.paymentUrl, pending.paymentUrl);
        assert.equal((await app.place(body)).reference, first.reference);
        assert.equal(creates, 1);
        await assert.rejects(app.place({ ...body, gift: 'different' }), { status: 409 });
        const rows = (await db.query('SELECT * FROM ballooncini_orders')).rows;
        assert.equal(rows.length, 1);
        assert.doesNotMatch(JSON.stringify(rows), /example.invalid|Test street|wc_order_test|0200000000/);
        assert.equal(rows[0].payment, 'pending');
    }
);
pgTest('payment verified server-side and repeat callbacks plus refunds are idempotent', async (db) => {
    let result = pending;
    const app = orders(db, async (_, data) => ({ ...result, reference: data.reference }), key);
    const start = await app.place(purchase());
    const status = () => app.read(start.reference, start.proof);
    assert.equal((await status()).payment, 'pending');
    result = { ...paid, transaction: null };
    assert.equal((await status()).payment, 'review');
    result = paid;
    assert.equal((await status()).payment, 'paid');
    assert.equal((await status()).payment, 'paid');
    result = { ...paid, refunded: 500 };
    assert.equal((await status()).payment, 'partially_refunded');
    result = paid;
    await assert.rejects(status(), { status: 409 });
    result = { ...paid, status: 'refunded', refunded: 5490 };
    assert.equal((await status()).payment, 'refunded');
    assert.equal((await status()).payment, 'refunded');
    assert.equal((await db.query('select count(*) from ballooncini_orders')).rows[0].count, '1');
});
pgTest('a failed charge can be retried on the same order, cancellation removes the pay link', async (db) => {
    const body = purchase();
    let result = pending;
    const app = orders(db, async (_, data) => ({ ...result, reference: data.reference }), key);
    await app.place(body);
    result = { ...pending, status: 'failed' };
    assert.equal((await app.place(body)).paymentUrl, pending.paymentUrl);
    result = { ...pending, status: 'cancelled' };
    assert.equal((await app.place(body)).paymentUrl, undefined);
});
pgTest('unknown charge, unrelated order and unexpected redirect targets are not accepted', async (db) => {
    const body = purchase();
    let result = pending;
    const app = orders(db, async (_, data) => ({ reference: data.reference, ...result }), key);
    await app.place(body);
    for (const change of [
        { currency: 'USD' },
        { wooId: 98 },
        { total: 5500 },
        { reference: 'BC-1234567890123456' },
        { paymentUrl: 'https://example.invalid/' },
    ]) {
        result = { ...pending, ...change };
        await assert.rejects(app.place(body));
    }
});
pgTest('reconciliation catches an interrupted return without relying on browser confirmation', async (db) => {
    const app = orders(
        db,
        async (name, data) => ({ ...(name === 'order' ? pending : paid), reference: data.reference }),
        key
    );
    const created = await app.place(purchase());
    await db.query("UPDATE ballooncini_orders SET next_check=now()-interval '1 minute'");
    await app.reconcile();
    assert.equal((await app.lookup(created.reference)).payment, 'paid');
});

test('live menus link to the shop on every page and preview stays unlisted', async () => {
    for (const mode of ['live', 'preview', 'off']) {
        const app = express();
        const api = shop({}, { BALLOONCINI_STORE_KEY: key, BALLOONCINI_STORE_MODE: mode });
        let now = Date.parse('2027-01-31T23:59:59+11:00');
        app.use(require('../routes/sitePages')(api.live, () => now));
        const server = app.listen(0, '127.0.0.1');
        await new Promise((resolve) => server.once('listening', resolve));
        try {
            for (const path of ['/', '/index.html', '/contact/', '/privacy-policy-2/']) {
                const response = await fetch('http://127.0.0.1:' + server.address().port + path);
                assert.equal(response.status, 200);
                const html = await response.text();
                assert.equal(html.match(/id="mobMenu"/g)?.length, 1);
                assert.equal(html.includes('class="shop-link"'), mode === 'live');
                assert.equal(html.includes('class="mob-nav-item mob-shop"'), mode === 'live');
                assert.equal((html.match(/href="\/shop\/"/g) || []).length,
                    mode === 'live' ? (path === '/' || path === '/index.html' ? 5 : 2) : 0);
                const featured = mode === 'live' && ['/', '/index.html'].includes(path);
                assert.equal(html.includes('shop-launch.js'), featured);
                assert.equal(html.includes('shop-launch.css'), featured);
                assert.equal((html.match(/class="launch-card"/g) || []).length, featured ? 8 : 0);
                if (featured) {
                    const hero = html.indexOf('id="home"');
                    const launch = html.indexOf('class="shop-launch"');
                    const about = html.indexOf('<!-- About Section -->');
                    assert.ok(hero > 0 && hero < launch && launch < about);
                    assert.match(html.slice(hero, launch), /href="\/shop\/" class="bc-buy"/);
                    assert.match(html.slice(hero, launch), /href="#consultation-form"/);
                    for (const [, id] of html.matchAll(/href="\/shop\/\?design=(\d+)"/g)) {
                        assert.ok(html.includes('/images/shop/' + id + '-'));
                    }
                }
                if (path.includes('contact') || path.includes('privacy'))
                    assert.match(html, /href="\/#services" class="mob-nav-item"/);
            }
            now += 1000;
            const expired = await fetch('http://127.0.0.1:' + server.address().port + '/');
            const original = await expired.text();
            assert.doesNotMatch(original, /shop-launch/);
            if (mode === 'live') assert.equal(original, fs.readFileSync(__dirname + '/../public/index.html', 'utf8'));
        } finally {
            server.close();
        }
    }
});

test('each published design has three matching local images and retains live checkout data', () => {
    const shopPhotos = require('../services/shopPhotos');
    const folder = __dirname + '/../public/images/shop';
    const files = fs.readdirSync(folder).filter((name) => name.endsWith('.webp'));
    const ids = new Set(files.map((name) => Number(name.split('-')[0])));
    assert.ok(ids.size >= 155);
    assert.equal(files.length, ids.size * 3);
    for (const id of ids) {
        const original = { id, name: 'Test design', image: 'supplier', base: 12000 };
        const photo = shopPhotos(original);
        assert.equal(photo.base, original.base);
        assert.equal(photo.name, original.name);
        assert.equal(photo.id, original.id);
        assert.match(photo.image, /^\/images\/shop\/\d+-[a-f0-9]{10}-(480|704)\.webp$/);
        assert.equal(photo.supplier, id === 594);
        assert.ok(photo.large.endsWith(photo.supplier ? '-600.webp' : '-1040.webp'));
        assert.equal(photo.srcset.split(', ').length, 3);
        for (const source of photo.srcset.split(', ')) {
            const [file, size] = source.split(' ');
            assert.ok(file.startsWith('/images/shop/' + id + '-'));
            const image = fs.readFileSync(__dirname + '/../public' + file);
            assert.equal(image.subarray(8, 12).toString(), 'WEBP');
            const expected = Number(size.slice(0, -1));
            assert.equal(image.subarray(12, 16).toString(), 'VP8 ');
            assert.equal(image.readUInt16LE(26) & 0x3fff, expected);
            assert.equal(image.readUInt16LE(28) & 0x3fff, expected);
        }
        assert.equal(original.image, 'supplier');
    }
    const other = { id: 100000000, image: 'supplier' };
    assert.equal(shopPhotos(other), other);
});
