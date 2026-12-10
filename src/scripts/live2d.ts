type ModelKey = 'aoi02' | 'kur01';

const MODELS: Record<ModelKey, string> = {
  aoi02: '/live2d/aoi02-psd2live/aoi02.model3.json',
  kur01: '/live2d/kur-01-psd2live/kur-01.model3.json',
};

const CUBISM_CORE = 'https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js';
const MODEL_STORAGE = 'xuehua-live2d-model';
const HIDDEN_STORAGE = 'xuehua-live2d-hidden';
const HIT_MOTIONS = ['Nod', 'Shake', 'Cheer', 'Shy', 'HeadTilt', 'Sway', 'WeightShift'];

const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* 忽略存储失败 */
    }
  },
};

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`加载失败: ${src}`)), { once: true });
      if ((window as any).Live2DCubismCore) resolve();
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener('error', () => reject(new Error(`加载失败: ${src}`)), { once: true });
    document.head.appendChild(script);

    window.setTimeout(() => {
      if ((window as any).Live2DCubismCore) resolve();
    }, 1500);
  });
}

async function initLive2D() {
  const root = document.querySelector<HTMLElement>('[data-live2d]');
  if (!root || root.dataset.state === 'loading' || root.dataset.state === 'ready') return;
  if (!window.matchMedia('(min-width: 901px)').matches) return;
  if ((navigator as any).connection?.saveData) return;

  const canvas = root.querySelector<HTMLCanvasElement>('[data-live2d-canvas]');
  const stage = root.querySelector<HTMLElement>('[data-live2d-stage]');
  const status = root.querySelector<HTMLElement>('[data-live2d-status]');
  const select = root.querySelector<HTMLSelectElement>('[data-live2d-model]');
  const bubble = root.querySelector<HTMLElement>('[data-live2d-bubble]');
  if (!canvas || !stage) return;

  const setStatus = (state: string, message: string) => {
    root.dataset.state = state;
    if (status) {
      status.textContent = message;
      status.hidden = state === 'ready';
    }
  };

  root.dataset.state = 'loading';
  setStatus('loading', '正在加载看板…');

  try {
    await loadScript(CUBISM_CORE);
    if (!(window as any).Live2DCubismCore) throw new Error('Cubism Core 未能加载');

    const PIXI: any = await import('pixi.js');
    (window as any).PIXI = PIXI;

    const { Live2DModel }: any = await import('pixi-live2d-display/cubism4');
    Live2DModel.registerTicker(PIXI.Ticker);

    const app = new PIXI.Application({
      view: canvas,
      backgroundAlpha: 0,
      antialias: true,
      autoStart: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });

    let model: any = null;
    let bubbleTimer = 0;

    const fit = () => {
      if (!model) return;
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      if (width <= 0 || height <= 0) return;

      app.renderer.resize(width, height);
      const naturalWidth = model.internalModel?.originalWidth || model.width || 1024;
      const naturalHeight = model.internalModel?.originalHeight || model.height || 1024;
      const scale = Math.min(width / naturalWidth, height / naturalHeight) * 1.16;

      model.anchor.set(0.5, 1);
      model.scale.set(scale);
      model.x = width / 2;
      model.y = height + Math.max(8, height * 0.03);
    };

    const showBubble = (message: string) => {
      if (!bubble) return;
      bubble.textContent = message;
      bubble.hidden = false;
      window.clearTimeout(bubbleTimer);
      bubbleTimer = window.setTimeout(() => {
        bubble.hidden = true;
      }, 4200);
    };

    const playRandomMotion = () => {
      const groups = model?.internalModel?.motionManager?.groups ?? {};
      const available = HIT_MOTIONS.filter((name) => groups[name]);
      if (available.length === 0) return;
      const motion = available[Math.floor(Math.random() * available.length)];
      try {
        model.motion(motion);
      } catch {
        /* 动作播放失败时保持静止 */
      }
    };

    const loadModel = async (key: ModelKey) => {
      const url = MODELS[key] ?? MODELS.aoi02;
      setStatus('loading', '正在加载看板…');

      if (model) {
        app.stage.removeChild(model);
        model.destroy({ children: true, texture: false, baseTexture: false });
        model = null;
      }

      model = await Live2DModel.from(url, {
        autoInteract: false,
        idleMotionGroup: 'Idle',
      });

      app.stage.addChild(model);
      fit();
      setStatus('ready', '');

      model.on('hit', (areas: string[]) => {
        showBubble(areas.length ? `这里是「${areas.join('、')}」，互动内容还在制作中。` : '在摸我吗？互动内容还在制作中。');
        playRandomMotion();
      });
    };

    const saved = storage.get(MODEL_STORAGE);
    const initial: ModelKey = saved === 'kur01' ? 'kur01' : 'aoi02';
    if (select) {
      select.value = initial;
      select.addEventListener('change', () => {
        const key: ModelKey = select.value === 'kur01' ? 'kur01' : 'aoi02';
        storage.set(MODEL_STORAGE, key);
        void loadModel(key).catch(() => setStatus('error', '看板模型加载失败'));
      });
    }

    root.querySelector('[data-live2d-hide]')?.addEventListener('click', () => {
      root.classList.add('is-hidden');
      storage.set(HIDDEN_STORAGE, '1');
    });

    root.querySelector('[data-live2d-open]')?.addEventListener('click', () => {
      root.classList.remove('is-hidden');
      storage.set(HIDDEN_STORAGE, '0');
      fit();
    });

    if (storage.get(HIDDEN_STORAGE) === '1') root.classList.add('is-hidden');

    canvas.addEventListener('pointermove', (event) => {
      if (!model?.focus) return;
      try {
        model.focus(event.clientX, event.clientY);
      } catch {
        /* 不支持视线跟踪时忽略 */
      }
    });

    canvas.addEventListener('click', (event) => {
      if (!model?.tap) return;
      try {
        model.tap(event.clientX, event.clientY);
      } catch {
        /* ignore */
      }
    });

    const observer = new ResizeObserver(() => fit());
    observer.observe(stage);

    await loadModel(initial);
  } catch (error) {
    console.warn('[live2d] 看板初始化失败', error);
    setStatus('error', '看板加载失败，点击重试');
    root.addEventListener('click', (event) => {
      if ((event.target as Element | null)?.closest('[data-live2d-status]')) {
        root.dataset.state = '';
        void initLive2D();
      }
    });
  }
}

function schedule() {
  const start = () => {
    if ('requestIdleCallback' in window) {
      (window as any).requestIdleCallback(() => void initLive2D(), { timeout: 4000 });
    } else {
      window.setTimeout(() => void initLive2D(), 1200);
    }
  };

  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });

  window.matchMedia('(min-width: 901px)').addEventListener('change', (event) => {
    if (event.matches) void initLive2D();
  });
}

schedule();

export {};
