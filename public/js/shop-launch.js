(() => {
    const gallery = document.querySelector('.launch-gallery');
    if (!gallery) return;

    const fan = gallery.querySelector('.launch-fan');
    const cards = Array.from(fan.children);
    const caption = gallery.querySelector('.launch-caption');
    const number = gallery.querySelector('.launch-number');
    const toggle = gallery.querySelector('.launch-toggle');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const timer = gallery.querySelector('.launch-progress').animate(
        [{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }], { duration: 6500 }
    );
    let index = 0;
    let paused = motion.matches;
    let visible = false;
    let hovering = false;
    let start;

    function sync() {
        toggle.toggleAttribute('data-paused', paused);
        toggle.setAttribute('aria-label', paused ? 'Play slideshow' : 'Pause slideshow');
        caption.parentElement.setAttribute('aria-live', paused ? 'polite' : 'off');
        if (visible && !document.hidden && !paused && !hovering && !start) timer.play();
        else timer.pause();
    }
    function stop() {
        paused = true;
        sync();
    }
    function move(step) {
        index = (index + step + cards.length) % cards.length;
        cards.forEach((card, i) => {
            const offset = (i - index + cards.length) % cards.length;
            card.dataset.slot = offset > cards.length / 2 ? offset - cards.length : offset;
            card.tabIndex = offset ? -1 : 0;
            card.setAttribute('aria-hidden', String(offset !== 0));
        });
        caption.href = cards[index].href;
        caption.textContent = cards[index].querySelector('img').alt;
        number.textContent = [index + 1, cards.length].map(n => String(n).padStart(2, '0')).join(' / ');
        timer.currentTime = 0;
        sync();
    }
    function choose(step) {
        stop();
        const focused = document.activeElement === cards[index];
        move(step);
        if (focused) cards[index].focus({ preventScroll: true });
    }

    timer.onfinish = () => move(1);
    toggle.onclick = () => {
        paused = !paused;
        hovering = false;
        sync();
    };
    gallery.querySelector('.launch-prev').onclick = () => choose(-1);
    gallery.querySelector('.launch-next').onclick = () => choose(1);
    gallery.querySelectorAll('button').forEach(button => { button.hidden = false; });
    gallery.addEventListener('keydown', e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            choose(e.key === 'ArrowLeft' ? -1 : 1);
        }
    });
    gallery.addEventListener('focusin', e => {
        if (e.target.matches(':focus-visible')) stop();
    });
    gallery.addEventListener('pointerenter', e => {
        if (e.pointerType === 'mouse') {
            hovering = true;
            sync();
        }
    });
    gallery.addEventListener('pointerleave', () => {
        hovering = false;
        sync();
    });
    fan.addEventListener('click', e => {
        const card = e.target.closest('.launch-card');
        if (card && card !== cards[index]) {
            e.preventDefault();
            choose(Number(card.dataset.slot));
        }
    });
    fan.addEventListener('touchstart', e => {
        start = e.touches.length === 1 ? e.touches[0] : null;
        sync();
    }, { passive: true });
    fan.addEventListener('touchcancel', () => {
        start = null;
        sync();
    });
    fan.addEventListener('touchend', e => {
        if (!start) return;
        const dx = e.changedTouches[0].clientX - start.clientX;
        const dy = e.changedTouches[0].clientY - start.clientY;
        start = null;
        if (Math.abs(dx) > Math.max(38, Math.abs(dy))) {
            e.preventDefault();
            choose(dx < 0 ? 1 : -1);
        } else sync();
    }, { passive: false });

    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', stop);
    sync();
    new IntersectionObserver(([entry]) => {
        visible = entry.intersectionRatio >= .2;
        sync();
    }, { threshold: .2 }).observe(gallery);
})();
