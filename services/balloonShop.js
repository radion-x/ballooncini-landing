const { createHmac, timingSafeEqual } = require('node:crypto');

const STORE = 'https://ballooninflation.com.au';
const REF = /^BC-[0-9A-F]{16}$/;
const money = (n) => Number.isSafeInteger(n) && n >= 0 && n < 2147483648;
const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
const fail = (message, status = 422) => {
    throw Object.assign(new Error(message), { status });
};
const same = (left, right) => {
    if (typeof left !== 'string' || typeof right !== 'string' || !left || !right) return false;
    const a = Buffer.from(left),
        b = Buffer.from(right);
    return a.length === b.length && timingSafeEqual(a, b);
};
const mac = (key, value) => createHmac('sha256', key).update(value).digest('hex');
const text = (value, max, min = 1) => {
    if (
        typeof value !== 'string' ||
        value.trim().length < min ||
        value.length > max ||
        /[\u0000-\u0008\u000b-\u001f<>]/.test(value)
    )
        fail('Please check the form fields.');
    return value.trim();
};

function bridge(key, request = fetch) {
    return async (action, payload = {}) => {
        const path = '/ballooncini/v1/' + action;
        const body = JSON.stringify(payload);
        const stamp = String(Math.floor(Date.now() / 1000));
        const response = await request(STORE + '/wp-json' + path, {
            method: 'POST',
            body,
            redirect: 'error',
            signal: AbortSignal.timeout(25000),
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'Ballooncini/1.0',
                'X-BC-Time': stamp,
                'X-BC-Signature': mac(key, [stamp, path, body].join('\n')),
            },
        });
        const value = await response.json();
        if (!response.ok) {
            if (value.code === 'store_request' && [404, 409, 422].includes(response.status))
                fail(value.message, response.status);
            fail('The store is temporarily unavailable. Please try again.', 503);
        }
        if (!plain(value)) fail('Please retry this request.', 502);
        return value;
    };
}

function day(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail('Choose a delivery date.');
    return value;
}

function cartInput(data) {
    if (!Array.isArray(data?.items) || !data.items.length || data.items.length > 30)
        fail('Please check your cart.');
    const items = data.items.map((line) => {
        if (
            !Number.isSafeInteger(line?.id) ||
            line.id < 1 ||
            !Number.isInteger(line.qty) ||
            line.qty < 1 ||
            line.qty > 99 ||
            !plain(line.options)
        )
            fail('Invalid cart item.');
        const options = {};
        for (const [name, values] of Object.entries(line.options).sort()) {
            if (
                !/^(?:image|select|color-group|radio-group|checkbox)[a-z0-9_-]{1,60}$/.test(name) ||
                !Array.isArray(values) ||
                values.length > 50 ||
                !values.every((id) => typeof id === 'string' && /^\d{1,10}$/.test(id))
            )
                fail('Choose the options again.');
            options[name] = values;
        }
        return { id: line.id, qty: line.qty, options };
    });
    if (!data.delivery) return { items };
    const { postcode, city, date, slot } = data.delivery;
    if (typeof postcode !== 'string' || !/^2\d{3}$/.test(postcode)) fail('Enter a Sydney postcode.');
    return { items, delivery: { postcode, city: text(city, 80), date: day(date), slot: text(slot, 50) } };
}

function customerInput(body, delivery) {
    const address = (a, billing) => {
        if (!plain(a) || !/^(NSW|ACT|VIC|QLD|SA|TAS|WA|NT)$/.test(a.state) || !/^\d{4}$/.test(a.postcode))
            fail('Check the address.');
        const phone = text(a.phone, 25);
        if (!/^[0-9+(). -]+$/.test(phone) || phone.replace(/\D/g, '').length < 8)
            fail('Check the phone number.');
        const out = {
            first_name: text(a.first_name, 60),
            last_name: text(a.last_name, 60),
            address_1: text(a.address_1, 160),
            city: text(a.city, 80),
            postcode: text(a.postcode, 4),
            state: a.state,
            phone,
        };
        if (billing) {
            out.email = text(a.email, 190);
            if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(out.email)) fail('Check your email address.');
        }
        return out;
    };
    const shipping = address(body.shipping, false);
    if (
        shipping.state !== 'NSW' ||
        shipping.city !== delivery.city ||
        shipping.postcode !== delivery.postcode
    )
        fail('Check the delivery details again.');
    return {
        shipping,
        billing: address(body.billing, true),
        gift: text(body.gift || '', 300, 0),
        notes: text(body.notes || '', 750, 0),
    };
}

function checkQuote(cart, quote) {
    if (
        quote?.currency !== 'AUD' ||
        !money(quote.subtotal) ||
        !quote.subtotal ||
        !Array.isArray(quote.items) ||
        quote.items.length !== cart.items.length ||
        !quote.items.every(
            (line, i) =>
                line.id === cart.items[i].id &&
                line.qty === cart.items[i].qty &&
                typeof line.name === 'string' &&
                Array.isArray(line.options) &&
                line.amount &&
                money(line.amount)
        ) ||
        quote.items.reduce((n, line) => n + line.amount, 0) !== quote.subtotal ||
        (cart.delivery &&
            (![quote.shipping, quote.fees, quote.tax, quote.total].every(money) ||
                !quote.shipping ||
                quote.subtotal + quote.shipping + quote.fees + quote.tax !== quote.total))
    )
        fail('Unable to verify the total. Please retry.', 502);
}

function paymentState(row, result) {
    if (
        !result ||
        result.reference !== row.reference ||
        !Number.isSafeInteger(result.wooId) ||
        result.wooId < 1 ||
        (row.woo_id && Number(row.woo_id) !== result.wooId) ||
        result.currency !== 'AUD' ||
        row.total !== result.total ||
        !money(result.refunded) ||
        result.refunded > row.total ||
        !/^[a-z0-9_-]{1,48}$/.test(result.status) ||
        (row.transaction_id && row.transaction_id !== result.transaction)
    )
        fail('Order needs review. Please contact the studio.', 409);
    const paid =
        result.paid === true &&
        typeof result.transaction === 'string' &&
        /^[a-zA-Z0-9_-]{1,80}$/.test(result.transaction);
    if (result.refunded === row.total) return 'refunded';
    if (result.status === 'refunded' || (result.refunded && !paid) || (result.paid && !paid)) return 'review';
    if (paid) {
        if (['failed', 'cancelled', 'pending'].includes(result.status)) return 'review';
        return result.refunded ? 'partially_refunded' : 'paid';
    }
    if (['failed', 'cancelled'].includes(result.status)) return result.status;
    return result.status === 'pending' ? 'pending' : 'review';
}

function paymentLink(order) {
    const url = new URL(order.paymentUrl);
    if (
        url.origin !== STORE ||
        url.username ||
        url.password ||
        url.pathname !== '/checkout/order-pay/' + order.wooId + '/' ||
        url.searchParams.get('pay_for_order') !== 'true' ||
        !/^wc_order_[a-zA-Z0-9]+$/.test(url.searchParams.get('key'))
    )
        fail('Unable to verify the payment link.', 502);
    return url.href;
}

function orders(pool, call, key) {
    const signature = (cart, quote) => mac(key, 'quote:' + JSON.stringify([cart, quote]));
    const proof = (ref) => mac(key, 'status:' + ref);
    const snapshot = (row) => ({
        reference: row.reference,
        wooId: row.woo_id,
        total: row.total,
        payment: row.payment,
        refunded: row.refunded,
    });
    async function sync(row, result) {
        const payment = paymentState(row, result);
        const next = ['pending', 'failed'].includes(payment) ? '5 minutes' : '1 day';
        const { rows } = await pool.query(
            `UPDATE ballooncini_orders SET woo_id=$2,woo_status=$3,payment=$4,
            transaction_id=$5,refunded=$6,synced_at=now(),
            next_check=CASE WHEN $4 IN ('refunded','cancelled') OR created_at < now()-interval '120 days'
                THEN NULL ELSE now()+$7::interval END
            WHERE reference=$1 AND (woo_id IS NULL OR woo_id=$2) AND (transaction_id IS NULL OR transaction_id=$5)
                AND refunded <= $6 AND (payment NOT IN ('refunded','cancelled') OR payment=$4)
            RETURNING *`,
            [
                row.reference,
                result.wooId,
                result.status,
                payment,
                result.paid ? result.transaction : null,
                result.refunded,
                next,
            ]
        );
        if (!rows[0]) fail('Order needs review. Please contact the studio.', 409);
        return rows[0];
    }
    async function refresh(row) {
        return sync(
            row,
            await call('status', {
                reference: row.reference,
                wooId: row.woo_id ? Number(row.woo_id) : undefined,
            })
        );
    }
    async function lookup(reference) {
        const { rows } = await pool.query('SELECT * FROM ballooncini_orders WHERE reference=$1', [reference]);
        if (!rows.length) fail('Order not found.', 404);
        return rows[0];
    }
    async function place(body, ip) {
        if (
            typeof body.attempt !== 'string' ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][a-f0-9]{3}-[0-9a-f]{12}$/.test(body.attempt) ||
            body.accepted !== true
        )
            fail('Review and accept the order terms.');
        const cart = cartInput(body);
        if (!cart.delivery || !same(signature(cart, body.quote), body.signature))
            fail('Review the latest delivery total.', 409);
        checkQuote(cart, body.quote);
        const buyer = customerInput(body, cart.delivery);
        const ref =
            'BC-' +
            mac(key, 'order:' + body.attempt)
                .slice(0, 16)
                .toUpperCase();
        const hash = mac(key, JSON.stringify([cart, buyer, body.quote]));
        const q = body.quote;
        await pool.query(
            `INSERT INTO ballooncini_orders(reference,request_hash,items,delivery_day,delivery_slot,shipping,fees,tax,total)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(reference) DO NOTHING`,
            [
                ref,
                hash,
                JSON.stringify(q.items),
                cart.delivery.date,
                cart.delivery.slot,
                q.shipping,
                q.fees,
                q.tax,
                q.total,
            ]
        );
        let row = await lookup(ref);
        if (row.request_hash !== hash)
            fail(
                'Your earlier order is being checked. Please contact the studio before placing another.',
                409
            );
        const result = row.woo_id
            ? await call('status', { reference: ref, wooId: Number(row.woo_id) })
            : await call('order', { ...cart, ...buyer, reference: ref, expected: q.total, ip });
        row = await sync(row, result);
        const response = { ...snapshot(row), proof: proof(ref) };
        if (['pending', 'failed'].includes(row.payment) && result.paymentUrl)
            response.paymentUrl = paymentLink(result);
        return response;
    }
    async function read(ref, token) {
        if (typeof ref !== 'string' || !REF.test(ref) || !same(proof(ref), token))
            fail('Order not found.', 404);
        return snapshot(await refresh(await lookup(ref)));
    }
    async function reconcile() {
        const { rows } =
            await pool.query(`UPDATE ballooncini_orders SET next_check=now()+interval '15 minutes'
            WHERE reference IN (SELECT reference FROM ballooncini_orders WHERE next_check<=now()
                ORDER BY next_check LIMIT 8 FOR UPDATE SKIP LOCKED) RETURNING *`);
        for (const row of rows) {
            try {
                await refresh(row);
            } catch (error) {
                if (error.status === 404 && !row.woo_id && Date.now() - row.created_at.getTime() > 3600000) {
                    await pool.query(
                        "UPDATE ballooncini_orders SET payment='review',next_check=NULL WHERE reference=$1 AND woo_id IS NULL",
                        [row.reference]
                    );
                }
                console.warn('Order sync pending', row.reference, error.status || 503);
            }
        }
    }
    return { place, signature, read, reconcile, refresh, lookup };
}

module.exports = { bridge, orders, cartInput, checkQuote, day, same, REF };
