(() => {
    const controls = document.querySelector('.bc-choices');
    if (!controls) return;
    const photos = document.querySelectorAll('.bc-install > img');
    const buttons = controls.querySelectorAll('button');

    buttons.forEach((button, index) => {
        button.addEventListener('click', () => {
            buttons.forEach((item, i) => {
                item.setAttribute('aria-pressed', String(i === index));
                photos[i].setAttribute('aria-hidden', String(i !== index));
            });
        });
    });
    controls.hidden = false;
})();
