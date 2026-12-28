const express = require('express');
const shopPhotos = require('../services/shopPhotos');
const { isIP } = require('node:net');
const { bridge, orders, cartInput, checkQuote, day, same, REF } = require('../services/balloonShop');

module.exports = function shop(pool, env = process.env, remote) {
    const router = express.Router();
    const key = env.BALLOONCINI_STORE_KEY;
    const enabled =
        /^[a-f0-9]{64}$/.test(key || '') && ['preview', 'live'].includes(env.BALLOONCINI_STORE_MODE);
    const live = enabled && env.BALLOONCINI_STORE_MODE === 'live';
    router.live = live;
    const call = remote || bridge(key);
    const service = orders(pool, call, key);
    const cache = new Map(),
        limits = new Map();
    const source = (req) => {
        // Coolify's app port is private. Trust the outer proxy's client address only
        // when running behind Cloudflare, never the browser's X-Forwarded-For list.
        const ip = req.get('cf-connecting-ip');
        return env.NODE_ENV === 'production' && isIP(ip) ? ip : req.ip;
    };

    router.use((req, res, next) => {
        res.set('Cache-Control', 'no-store');
        if (!enabled) return res.sendStatus(404);
        if (req.method !== 'GET' && !req.is('application/json')) return res.sendStatus(415);
        if (
            req.get('Sec-Fetch-Site') === 'cross-site' ||
            (req.get('Origin') &&
                env.NODE_ENV === 'production' &&
                req.get('Origin') !== 'https://ballooncini.com.au')
        )
            return res.sendStatus(403);
        const writes = req.path === '/orders' || req.path === '/admin';
        const bucket = [source(req), writes ? 'write' : 'read', Math.floor(Date.now() / 60000)].join(':');
        const count = (limits.get(bucket) || 0) + 1;
        limits.set(bucket, count);
        if (limits.size > 10000) limits.delete(limits.keys().next().value);
        if (count > (writes ? 10 : 70))
            return res.status(429).json({ error: 'Please wait a minute and try again.' });
        next();
    });
    router.use(express.json({ limit: '48kb', strict: true }));
    const api = (fn) => async (req, res, next) => {
        try {
            res.json(await fn(req));
        } catch (error) {
            next(error);
        }
    };
    async function cached(name, seconds, fn) {
        const prev = cache.get(name);
        if (prev && prev.until > Date.now()) return prev.task;
        const task = fn().catch((error) => {
            cache.delete(name);
            throw error;
        });
        if (cache.size > 220) cache.delete(cache.keys().next().value);
        cache.set(name, { until: Date.now() + seconds * 1000, task });
        return task;
    }
    router.get(
        '/config',
        api(() => ({ live }))
    );
    router.get(
        '/catalogue',
        api(async () => ({
            ...(await cached('catalogue', 180, async () => {
                const source = await call('catalogue');
                return { ...source, items: source.items.map(shopPhotos) };
            })),
            live,
        }))
    );
    router.get(
        '/product/:id(\\d{1,8})',
        api((req) => cached(req.params.id, 300, () => call('details', { id: Number(req.params.id) })))
    );
    router.get(
        '/slots/:date',
        api((req) => call('slots', { date: day(req.params.date) }))
    );
    router.post(
        '/quote',
        api(async (req) => {
            const cart = cartInput(req.body);
            const quote = await call('quote', cart);
            checkQuote(cart, quote);
            return { quote, signature: service.signature(cart, quote) };
        })
    );
    router.post(
        '/orders',
        (req, res, next) =>
            live
                ? next()
                : res.status(403).json({ error: 'Preview only. No payment or order has been taken.' }),
        api((req) => service.place(req.body, source(req)))
    );
    router.post(
        '/status',
        api((req) => service.read(req.body.reference, req.body.proof))
    );
    router.post(
        '/admin',
        (req, res, next) =>
            same(env.ADMIN_DASHBOARD_PASSWORD, req.get('x-admin-password')) ? next() : res.sendStatus(401),
        api(async (req) => {
            const ref = req.body.reference;
            if (ref && !REF.test(ref)) return [];
            if (ref && req.body.refresh === true) await service.refresh(await service.lookup(ref));
            const result = await pool.query(
                `SELECT reference,woo_id,items,delivery_day::text,delivery_slot,shipping,fees,tax,total,
                payment,woo_status,transaction_id,refunded,created_at,synced_at FROM ballooncini_orders
                WHERE ($1::text IS NULL OR reference=$1) ORDER BY created_at DESC LIMIT 100`,
                [ref || null]
            );
            return result.rows;
        })
    );
    router.use((err, req, res, next) => {
        const status = [400, 404, 409, 413, 422].includes(err.status) ? err.status : 503;
        if (status === 503) console.error('Shop request failed', req.route?.path, err.code || err.name);
        res.status(status).json({
            error: [404, 409, 422].includes(status)
                ? err.message
                : status === 503
                  ? 'Please try again or call the studio on (02) 9716 7600.'
                  : 'Check the form and try again.',
        });
    });
    if (enabled) {
        const timer = setInterval(
            () => service.reconcile().catch(() => console.error('Order sync unavailable')),
            60000
        );
        timer.unref();
    }
    return router;
};
