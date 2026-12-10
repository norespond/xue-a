function initGalleries() {
  document.querySelectorAll<HTMLDialogElement>('[data-lightbox]').forEach((dialog) => {
    if (dialog.dataset.bound === '1') return;

    const section = dialog.closest('section');
    const image = dialog.querySelector<HTMLImageElement>('[data-lightbox-image]');
    const counter = dialog.querySelector<HTMLElement>('[data-lightbox-counter]');
    const items = Array.from(section?.querySelectorAll<HTMLElement>('[data-gallery-item]') ?? []);
    if (!section || !image || items.length === 0) return;

    dialog.dataset.bound = '1';
    let index = 0;

    const preload = (target: number) => {
      const item = items[(target + items.length) % items.length];
      const src = item?.dataset.src;
      if (!src) return;
      const img = new Image();
      img.src = src;
    };

    const show = (target: number) => {
      index = (target + items.length) % items.length;
      const src = items[index]?.dataset.src ?? '';
      image.src = src;
      image.alt = items[index]?.querySelector('img')?.alt || `图片 ${index + 1}`;
      if (counter) counter.textContent = `${index + 1} / ${items.length}`;
      preload(index + 1);
      preload(index - 1);
    };

    const open = (target: number) => {
      show(target);
      dialog.showModal();
      document.documentElement.classList.add('is-locked');
    };

    items.forEach((item, itemIndex) => {
      item.addEventListener('click', () => {
        if (item.classList.contains('is-broken')) return;
        open(itemIndex);
      });
    });

    dialog.querySelector('[data-lightbox-close]')?.addEventListener('click', () => dialog.close());
    dialog.querySelector('[data-lightbox-prev]')?.addEventListener('click', () => show(index - 1));
    dialog.querySelector('[data-lightbox-next]')?.addEventListener('click', () => show(index + 1));

    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });

    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        show(index - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        show(index + 1);
      }
    });

    dialog.addEventListener('close', () => {
      document.documentElement.classList.remove('is-locked');
      image.removeAttribute('src');
    });

    // 触摸设备上的左右滑动
    let startX = 0;
    dialog.addEventListener('touchstart', (event) => {
      startX = event.touches[0]?.clientX ?? 0;
    }, { passive: true });

    dialog.addEventListener('touchend', (event) => {
      const delta = (event.changedTouches[0]?.clientX ?? 0) - startX;
      if (Math.abs(delta) < 45) return;
      show(index + (delta < 0 ? 1 : -1));
    }, { passive: true });
  });
}

document.addEventListener('astro:page-load', initGalleries);
initGalleries();

export {};
