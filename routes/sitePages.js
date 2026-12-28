const express = require('express');
const fs = require('node:fs');
const path = require('node:path');

// Serve a complete menu on the first paint, including when the customer has
// cached an older version of the site script. Keep the shop unlinked in preview.
module.exports = function sitePages(live) {
    const router = express.Router();
    const load = (name) => fs.readFileSync(path.join(__dirname, '../public', name, 'index.html'), 'utf8');
    const home = load('');
    const overlay = home.slice(home.indexOf('<div class="mob-backdrop"'), home.indexOf('<!-- Hero Section -->'))
        .replaceAll('href="#', 'href="/#').replaceAll('src="images/', 'src="/images/');
    for (const page of ['', 'contact', 'privacy-policy-2']) {
        const prefix = page ? '/' + page + '/' : '/';
        let html = (page ? load(page) : home).replace('<!-- mobile-navigation -->', overlay);
        if (!live) html = html.replace(/<!-- shop -->[\s\S]*?<!-- \/shop -->/g, '');
        router.get([prefix, prefix + 'index.html'], (req, res) => {
            res.set('Cache-Control', 'no-cache').type('html').send(html);
        });
    }
    return router;
};
