const fs = require('node:fs');
const path = require('node:path');

// Keep images local to Ballooncini. Product IDs, prices and options stay in WooCommerce.
const directory = path.join(__dirname, '../public/images/shop');
const files = new Set(fs.readdirSync(directory));
const photos = new Map();
for (const file of files) {
    const match = /^(\d+)-([a-f0-9]{10})-384\.webp$/.exec(file);
    if (!match) continue;
    const id = Number(match[1]);
    const prefix = match[1] + '-' + match[2] + '-';
    const supplier = files.has(prefix + '600.webp');
    const widths = supplier ? [384, 480, 600] : [384, 704, 1040];
    if (!widths.every((width) => files.has(prefix + width + '.webp'))) continue;
    const src = '/images/shop/' + prefix;
    photos.set(id, {
        image: src + widths[1] + '.webp',
        srcset: widths.map((width) => src + width + '.webp ' + width + 'w').join(', '),
        large: src + widths[2] + '.webp',
        supplier,
    });
}
module.exports = function shopPhotos(item) {
    return photos.has(item.id) ? { ...item, ...photos.get(item.id) } : item;
};
