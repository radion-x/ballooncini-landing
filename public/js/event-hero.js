(() => {
    const scene = document.querySelector('.bc-scene');
    if (!scene) return;
    const controls = scene.querySelector('.bc-choices');
    const portfolio = scene.querySelector('.bc-portfolio');
    const toggle = scene.querySelector('.bc-rotation');
    const photos = [...scene.querySelectorAll('.bc-install > img')];
    const buttons = controls.querySelectorAll('button');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let current = 0;
    let paused = motion.matches;
    let visible = false;
    let hovering = false;
    let timer;

    function show(index) {
        if (index === current) return;
        scene.toggleAttribute('data-manual', paused);
        // Keep a fully opaque photo underneath while the new one fades in.
        photos.forEach((photo, i) => {
            photo.classList.toggle('bc-previous', i === current);
            photo.classList.toggle('bc-enter', i === index);
            photo.setAttribute('aria-hidden', String(i !== index));
            buttons[i].setAttribute('aria-pressed', String(i === index));
        });
        current = index;
    }

    function advance() {
        const next = (current + 1) % photos.length;
        const photo = photos[next];
        if (photo.complete && photo.naturalWidth) show(next);
        else if (photo.complete) {
            // Skip a failed image, but allow a slow connection time to finish.
            const other = photos.findIndex((item, i) => i !== current && item.complete && item.naturalWidth);
            if (other !== -1) show(other);
        }
        schedule();
    }

    function schedule() {
        clearTimeout(timer);
        if (visible && !paused && !hovering && !document.hidden) {
            timer = setTimeout(advance, 8000);
        }
    }

    function setPaused(value) {
        paused = value;
        scene.toggleAttribute('data-paused', paused);
        toggle.setAttribute('aria-label', paused ? 'Play event slideshow' : 'Pause event slideshow');
        schedule();
    }

    buttons.forEach((button, index) => {
        button.addEventListener('click', () => {
            setPaused(true);
            show(index);
        });
    });
    toggle.addEventListener('click', () => setPaused(!paused));
    scene.addEventListener('focusin', event => {
        if (event.target.matches(':focus-visible')) setPaused(true);
    });
    portfolio.addEventListener('pointerenter', event => {
        hovering = event.pointerType === 'mouse';
        schedule();
    });
    portfolio.addEventListener('pointerleave', () => {
        hovering = false;
        schedule();
    });
    motion.addEventListener('change', () => setPaused(true));
    document.addEventListener('visibilitychange', schedule);
    new IntersectionObserver(([entry]) => {
        visible = entry.intersectionRatio >= .35;
        schedule();
    }, { threshold: .35 }).observe(scene);
    setPaused(paused);
    toggle.hidden = false;
    controls.hidden = false;
})();
