const shopPhotos = require('./shopPhotos');

// Midnight in Sydney after the last day of the launch campaign.
const ends = Date.parse('2027-02-01T00:00:00+11:00');
const designs = [
    [31824, 'Chrome birthday bouquet'],
    [1036, 'Organic half arch'],
    [31643, 'Engagement bouquet'],
    [26080, 'Organic balloon garland'],
    [34415, 'Black and silver birthday'],
    [30185, 'Baby girl bubble bouquet'],
    [1099, 'Rainbow balloon arch'],
    [964, 'Five helium balloons'],
];

function render(home) {
    const cards = designs.map(([id, name], index) => {
        const photo = shopPhotos({ id });
        const slot = index === designs.length - 1 ? -1 : index;
        return `<a class="launch-card" data-slot="${slot}" href="/shop/?design=${id}" ${index ? 'tabindex="-1" aria-hidden="true"' : ''}>
            <img src="${photo.image}" srcset="${photo.srcset}" sizes="(max-width: 760px) 59vw, (max-width: 1360px) 26vw, 352px"
                width="704" height="704" alt="${name}" draggable="false" fetchpriority="${index ? Math.abs(slot) === 1 ? 'auto' : 'low' : 'high'}">
        </a>`;
    }).join('\n');
    const arrow = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h18m-7-7 7 7-7 7"/></svg>';
    const section = `<section class="shop-launch" aria-label="Online shop launch">
        <div class="launch-inner">
            <div class="launch-copy">
                <p class="launch-kicker">Just launched</p>
                <h2>Our shop is <em>now online.</em></h2>
                <p class="launch-intro">Choose a balloon bouquet or arch, pick your colours and book delivery across Sydney.</p>
                <a class="launch-shop" href="/shop/">Explore the shop ${arrow}</a>
            </div>
            <div class="launch-gallery" role="group" aria-roledescription="carousel" aria-label="Featured designs">
                <button class="launch-toggle" aria-label="Pause slideshow" hidden>
                    <svg aria-hidden="true" width="40" height="40" viewBox="0 0 40 40" fill="currentColor">
                        <circle class="launch-progress" cx="20" cy="20" r="18" fill="none" stroke="currentColor" stroke-width="1.6" pathLength="1"/>
                        <path class="launch-pause" d="M15 14h3.5v12H15zm6.5 0H25v12h-3.5z"/>
                        <path class="launch-play" d="M16 13v14l11-7z"/>
                    </svg>
                </button>
                <div class="launch-fan">${cards}</div>
                <div class="launch-controls">
                    <button class="launch-prev" aria-label="Previous design" hidden>${arrow}</button>
                    <div aria-live="off" aria-atomic="true">
                        <a class="launch-caption" href="/shop/?design=${designs[0][0]}">${designs[0][1]}</a>
                        <span class="launch-number">01 / 0${designs.length}</span>
                    </div>
                    <button class="launch-next" aria-label="Next design" hidden>${arrow}</button>
                </div>
            </div>
        </div>
    </section>`;
    return home.replace('</head>', '    <link rel="stylesheet" href="/css/shop-launch.css">\n    <script defer src="/js/shop-launch.js"></script>\n</head>')
        .replace('<!-- Hero Section -->', section + '\n    <!-- Hero Section -->');
}

module.exports = { ends, render };
