'use strict';
const $ = (id) => document.getElementById(id);
const text = (tag, value) => {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
};
const aud = (n) => (n / 100).toLocaleString('en-AU', { style: 'currency', currency: 'AUD' });
const local = (t) =>
    t ? new Date(t).toLocaleString('en-AU', { timeZone: 'Australia/Sydney' }) : 'Awaiting sync';
let password = '';
$('reference').value = location.hash.slice(1);
async function load(reference, refresh = false) {
    $('results').textContent = 'Checking orders…';
    $('orders').replaceChildren();
    try {
        const response = await fetch('/api/shop/admin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-admin-password': password },
            body: JSON.stringify({ reference, refresh }),
        });
        if (!response.ok)
            throw new Error(
                response.status === 401
                    ? 'Check your dashboard password.'
                    : 'Orders unavailable. Check WooCommerce.'
            );
        const rows = await response.json();
        $('login').hidden = true;
        $('tools').hidden = false;
        $('results').textContent = rows.length
            ? 'Sydney time · Open WooCommerce for fulfilment, invoices and refunds.'
            : 'No matching orders.';
        for (const row of rows) {
            const box = text('article', '');
            box.className = 'panel';
            box.append(
                text('h2', row.reference),
                text(
                    'strong',
                    row.payment.replaceAll('_', ' ') +
                        ' · ' +
                        aud(row.total) +
                        (row.refunded ? ' · Refunded ' + aud(row.refunded) : '')
                ),
                text('p', 'Delivery ' + row.delivery_day + ' · ' + row.delivery_slot),
                text('p', 'Placed ' + local(row.created_at))
            );
            for (const line of row.items)
                box.append(
                    text('p', [line.qty + ' × ' + line.name, ...line.options, aud(line.amount)].join(' · '))
                );
            box.append(
                text(
                    'p',
                    'Courier ' + aud(row.shipping) + ' · Fees ' + aud(row.fees) + ' · Tax ' + aud(row.tax)
                )
            );
            if (row.transaction_id) box.append(text('p', 'Eway transaction ' + row.transaction_id));
            if (row.woo_id) {
                const woo = text('a', 'Balloon Inflation #' + row.woo_id + ' · ' + row.woo_status);
                woo.href =
                    'https://ballooninflation.com.au/wp-admin/post.php?post=' + row.woo_id + '&action=edit';
                box.append(woo);
            }
            box.append(text('p', 'Last check · ' + local(row.synced_at)));
            const sync = text('button', 'Refresh from WooCommerce');
            sync.className = 'secondary';
            sync.onclick = () => {
                $('reference').value = row.reference;
                load(row.reference, true);
            };
            box.append(sync);
            $('orders').append(box);
        }
    } catch (err) {
        $('results').textContent = err.message;
    }
}
$('login').onsubmit = (e) => {
    e.preventDefault();
    password = $('password').value;
    $('password').value = '';
    load($('reference').value || null);
};
$('tools').querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    load($('reference').value.toUpperCase() || null);
};
$('all').onclick = () => {
    $('reference').value = '';
    load(null);
};
$('logout').onclick = () => {
    password = '';
    location.reload();
};
