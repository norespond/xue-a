const THEME_KEY = 'xuehua-theme';
const SNOW_KEY = 'xuehua-snow';

type Theme = 'dark' | 'light';

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function readTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* 忽略存储失败 */
  }
  syncToggles();
}

/* ---------------------------------------------------------- 飘雪 */

type Flake = {
  x: number;
  y: number;
  radius: number;
  speed: number;
  drift: number;
  opacity: number;
  phase: number;
  crystal: boolean;
};

class Snowfall {
  private canvas = document.querySelector<HTMLCanvasElement>('[data-snow]');
  private ctx = this.canvas?.getContext('2d') ?? null;
  private flakes: Flake[] = [];
  private frame: number | null = null;
  private enabled = false;
  private ratio = Math.min(window.devicePixelRatio || 1, 2);

  constructor() {
    if (!this.canvas || !this.ctx) return;

    let stored: string | null = null;
    try {
      stored = localStorage.getItem(SNOW_KEY);
    } catch {
      stored = null;
    }

    this.enabled = stored ? stored === '1' : !prefersReducedMotion();
    this.apply();

    window.addEventListener('resize', () => {
      this.resize();
      this.start();
    });
    document.addEventListener('visibilitychange', () => this.start());
  }

  toggle() {
    this.enabled = !this.enabled;
    try {
      localStorage.setItem(SNOW_KEY, this.enabled ? '1' : '0');
    } catch {
      /* 忽略存储失败 */
    }
    this.apply();
  }

  private apply() {
    const canvas = this.canvas;
    if (!canvas) return;

    canvas.dataset.enabled = String(this.enabled);
    this.resize();

    if (this.enabled) this.start();
    else this.stop();

    syncToggles();
  }

  private resize() {
    const canvas = this.canvas;
    const ctx = this.ctx;
    if (!canvas || !ctx) return;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const count = Math.min(110, Math.max(24, Math.round((width * height) / 16000)));

    canvas.width = Math.round(width * this.ratio);
    canvas.height = Math.round(height * this.ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);

    this.flakes = Array.from({ length: count }, () => this.createFlake(width, height));
  }

  private createFlake(width: number, height: number, fromTop = false): Flake {
    return {
      x: Math.random() * width,
      y: fromTop ? -10 : Math.random() * height,
      radius: Math.random() * 2 + 0.8,
      speed: Math.random() * 0.55 + 0.25,
      drift: Math.random() * 0.5 - 0.25,
      opacity: Math.random() * 0.45 + 0.25,
      phase: Math.random() * Math.PI * 2,
      crystal: Math.random() > 0.82,
    };
  }

  private start() {
    if (!this.enabled || this.frame !== null || document.hidden) return;
    const ctx = this.ctx;
    if (!ctx) return;

    const step = () => {
      this.draw(ctx);
      this.frame = window.requestAnimationFrame(step);
    };

    this.frame = window.requestAnimationFrame(step);
  }

  private stop() {
    if (this.frame === null) return;
    window.cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  private draw(ctx: CanvasRenderingContext2D) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    ctx.clearRect(0, 0, width, height);

    for (const flake of this.flakes) {
      flake.phase += 0.012;
      flake.x += flake.drift + Math.sin(flake.phase) * 0.24;
      flake.y += flake.speed;

      if (flake.y > height + 8) {
        Object.assign(flake, this.createFlake(width, height, true));
        continue;
      }
      if (flake.x < -8) flake.x = width + 8;
      if (flake.x > width + 8) flake.x = -8;

      ctx.save();
      ctx.translate(flake.x, flake.y);
      ctx.strokeStyle = `rgba(255,255,255,${flake.opacity})`;
      ctx.fillStyle = `rgba(255,255,255,${flake.opacity})`;

      if (flake.crystal) {
        ctx.lineWidth = Math.max(0.6, flake.radius * 0.3);
        ctx.lineCap = 'round';
        for (let arm = 0; arm < 6; arm += 1) {
          ctx.rotate(Math.PI / 3);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, flake.radius * 2.1);
          ctx.stroke();
        }
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, flake.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }
}

/* ---------------------------------------------------------- 按钮状态 */

const snowfall = new Snowfall();

function syncToggles() {
  document.querySelectorAll<HTMLElement>('[data-theme-toggle]').forEach((button) => {
    const theme = readTheme();
    button.setAttribute('aria-pressed', String(theme === 'light'));
    button.setAttribute('aria-label', theme === 'light' ? '切换到深色模式' : '切换到浅色模式');
    button.setAttribute('title', theme === 'light' ? '切换到深色模式' : '切换到浅色模式');
  });

  document.querySelectorAll<HTMLElement>('[data-snow-toggle]').forEach((button) => {
    const pressed = document.querySelector<HTMLCanvasElement>('[data-snow]')?.dataset.enabled === 'true';
    button.setAttribute('aria-pressed', String(pressed));
    button.setAttribute('aria-label', pressed ? '关闭飘雪效果' : '开启飘雪效果');
    button.setAttribute('title', pressed ? '关闭飘雪效果' : '开启飘雪效果');
  });
}

document.addEventListener('click', (event) => {
  const target = event.target as Element | null;
  if (!target) return;

  if (target.closest('[data-theme-toggle]')) {
    applyTheme(readTheme() === 'light' ? 'dark' : 'light');
    return;
  }

  if (target.closest('[data-snow-toggle]')) {
    snowfall.toggle();
  }
});

document.addEventListener('astro:page-load', syncToggles);
syncToggles();

/* ---------------------------------------------------------- 图片兜底 */

const markBroken = (img: HTMLImageElement) => {
  const host = img.closest<HTMLElement>('.gallery__item, .card__media, .track__art, .detail__cover');
  if (host) host.classList.add('is-broken');
};

const watchImages = () => {
  document.querySelectorAll<HTMLImageElement>('.gallery__item img, .card__media img, .track__art img, .detail__cover img').forEach((img) => {
    if (img.dataset.fallbackBound === '1') return;
    img.dataset.fallbackBound = '1';

    if (img.complete && img.naturalWidth === 0) {
      markBroken(img);
      return;
    }

    img.addEventListener('error', () => markBroken(img), { once: true });
  });
};

document.addEventListener('astro:page-load', watchImages);
window.addEventListener('load', watchImages);
watchImages();

export {};
