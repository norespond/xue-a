type TrackPayload = {
  name: string;
  src: string;
  cover?: string;
  source?: string;
  available?: boolean;
};

type Playlist = {
  gameId: string;
  title: string;
  cover?: string;
  tracks: TrackPayload[];
};

type StoredState = {
  playlist: Playlist | null;
  index: number;
  time: number;
  visible: boolean;
};

const STORAGE_KEY = 'xuehua-player-v1';

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

function readPlaylist(section: HTMLElement): Playlist | null {
  const raw = section.dataset.playlist;
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Playlist;
    return parsed && Array.isArray(parsed.tracks) ? parsed : null;
  } catch {
    return null;
  }
}

class Player {
  private root = document.querySelector<HTMLElement>('[data-player]');
  private audio = document.querySelector<HTMLAudioElement>('[data-player-audio]');
  private fab = document.querySelector<HTMLButtonElement>('[data-player-fab]');
  private fabDot = document.querySelector<HTMLElement>('[data-player-fab-dot]');

  private playlist: Playlist | null = null;
  private index = -1;
  private visible = false;
  private restoreTime: number | null = null;
  private lastSave = 0;
  private playToken = 0;

  constructor() {
    if (!this.root || !this.audio) return;

    this.bindControls();
    this.bindAudio();
    this.bindDelegates();
    this.restore();
    this.adoptPage();
    this.syncRows();
    this.render();
  }

  /* ---------------------------------------------- 外部接口 */

  loadPlaylist(playlist: Playlist) {
    if (this.playlist?.gameId === playlist.gameId) {
      if (JSON.stringify(this.playlist.tracks) === JSON.stringify(playlist.tracks)) return;

      // 同一收藏的曲目数据可能已更新（例如修正媒体链接），刷新列表但保留当前曲目。
      const current = this.track();
      this.playlist = playlist;
      const bySrc = current ? playlist.tracks.findIndex((track) => track.src === current.src) : -1;
      const byName = current ? playlist.tracks.findIndex((track) => track.name === current.name) : -1;
      this.index = bySrc >= 0 ? bySrc : byName;
      this.render();
      this.syncRows();
      this.persist();
      return;
    }

    this.playlist = playlist;
    this.index = -1;
    this.root!.classList.remove('is-playing');
    this.render();
    this.syncRows();
    this.persist();
  }

  async play(index: number, resumeTime?: number) {
    const track = this.playlist?.tracks[index];
    if (!track || !this.playlist) return;

    if (track.available === false || !track.src) {
      this.showError('这首曲目暂时没有可用的音频文件。');
      return;
    }

    const token = ++this.playToken;
    this.index = index;
    this.showError('');
    this.setVisible(true);
    this.render();
    this.syncRows();

    try {
      if (this.audio!.getAttribute('src') !== track.src) {
        this.audio!.src = track.src;
      }
      await this.audio!.play();
      if (token !== this.playToken) return;
      this.root!.classList.add('is-playing');
      this.syncRows();
      this.persist();
    } catch (error) {
      if (token !== this.playToken) return;
      console.warn('[player] 播放失败', error);
      this.root!.classList.remove('is-playing');
      this.showError('播放失败，请检查音频地址或网络连接。');
      this.syncRows();
    }

    if (typeof resumeTime === 'number' && resumeTime > 0) {
      this.restoreTime = resumeTime;
      if (this.audio!.readyState >= 1) this.applyResume();
    }
  }

  toggle() {
    if (!this.playlist || this.playlist.tracks.length === 0) return;

    if (this.index < 0) {
      void this.play(0);
      return;
    }

    if (this.audio!.paused) {
      void this.play(this.index);
    } else {
      this.audio!.pause();
    }
  }

  next() {
    this.step(1);
  }

  prev() {
    this.step(-1);
  }

  setVisible(visible: boolean) {
    if (!this.root) return;
    this.visible = visible;
    this.root.classList.toggle('is-open', visible);

    if (this.fab) {
      this.fab.hidden = visible || this.index < 0;
    }

    this.persist();
  }

  syncRows() {
    const playing = !this.audio?.paused;

    document.querySelectorAll<HTMLElement>('[data-tracks]').forEach((section) => {
      const sameCollection = this.playlist?.gameId === section.dataset.gameId;

      section.querySelectorAll<HTMLElement>('[data-track]').forEach((row) => {
        const active = sameCollection && Number(row.dataset.index) === this.index;
        row.classList.toggle('is-active', active);
        row.classList.toggle('is-playing', active && playing);

        const button = row.querySelector<HTMLButtonElement>('[data-track-play]');
        if (!button) return;

        const name = row.querySelector('.track__name')?.textContent?.trim() || '曲目';
        button.setAttribute('aria-label', `${active && playing ? '暂停' : '播放'} ${name}`);
      });
    });
  }

  /* ---------------------------------------------- 内部实现 */

  private bindControls() {
    this.root!.querySelector('[data-player-toggle]')?.addEventListener('click', () => this.toggle());
    this.root!.querySelector('[data-player-prev]')?.addEventListener('click', () => this.prev());
    this.root!.querySelector('[data-player-next]')?.addEventListener('click', () => this.next());
    this.root!.querySelector('[data-player-hide]')?.addEventListener('click', () => this.setVisible(false));

    this.fab?.addEventListener('click', () => {
      this.setVisible(true);
      this.render();
    });

    const range = this.root!.querySelector<HTMLInputElement>('[data-player-range]');
    range?.addEventListener('input', () => {
      const duration = this.audio!.duration;
      if (!Number.isFinite(duration) || duration <= 0) return;
      this.audio!.currentTime = (Number(range.value) / 1000) * duration;
      this.renderProgress();
    });
  }

  private bindAudio() {
    const audio = this.audio!;

    audio.addEventListener('loadedmetadata', () => {
      this.applyResume();
      this.renderProgress();
    });

    audio.addEventListener('timeupdate', () => {
      this.renderProgress();
      this.saveTime();
    });

    audio.addEventListener('play', () => {
      this.root!.classList.add('is-playing');
      this.renderProgress();
      this.syncRows();
      this.persist();
    });

    audio.addEventListener('pause', () => {
      this.root!.classList.remove('is-playing');
      this.renderProgress();
      this.syncRows();
      this.persist();
    });

    audio.addEventListener('ended', () => this.next());

    audio.addEventListener('error', () => {
      if (!audio.currentSrc) return;
      this.root!.classList.remove('is-playing');
      this.showError('音频加载失败，请稍后再试。');
      this.syncRows();
    });
  }

  private bindDelegates() {
    document.addEventListener('click', (event) => {
      const target = event.target as Element | null;
      if (!target) return;

      const playButton = target.closest<HTMLElement>('[data-track-play]');
      if (playButton) {
        const section = playButton.closest<HTMLElement>('[data-tracks]');
        const playlist = section ? readPlaylist(section) : null;
        const index = Number(playButton.dataset.index);

        if (playlist && Number.isInteger(index)) {
          void this.selectPlaylistAndPlay(playlist, index);
        }
        return;
      }

      const playAll = target.closest<HTMLElement>('[data-play-all]');
      if (playAll) {
        const section = playAll.closest<HTMLElement>('[data-tracks]');
        const playlist = section ? readPlaylist(section) : null;
        const first = playlist?.tracks.findIndex((track) => track.available !== false && track.src) ?? -1;

        if (playlist) void this.selectPlaylistAndPlay(playlist, Math.max(first, 0));
      }
    });

    document.addEventListener('astro:page-load', () => {
      this.adoptPage();
      this.syncRows();
      this.render();
    });
  }

  private async selectPlaylistAndPlay(playlist: Playlist, index: number) {
    const current = this.playlist?.tracks[this.index];
    const target = playlist.tracks[index];

    if (
      this.playlist?.gameId === playlist.gameId &&
      this.index === index &&
      current?.src === target?.src
    ) {
      this.toggle();
      return;
    }

    this.loadPlaylist(playlist);
    await this.play(index);
  }

  private step(direction: 1 | -1) {
    const tracks = this.playlist?.tracks;
    if (!tracks || tracks.length === 0) return;

    let next = this.index;
    for (let attempt = 0; attempt < tracks.length; attempt += 1) {
      next = (next + direction + tracks.length) % tracks.length;
      if (tracks[next]?.src && tracks[next]?.available !== false) {
        void this.play(next);
        return;
      }
    }
  }

  /** 首次进入收藏页时把曲目表挂到播放器上，但不打断正在播放的其他收藏。 */
  private adoptPage() {
    const section = document.querySelector<HTMLElement>('[data-tracks]');
    const playlist = section ? readPlaylist(section) : null;
    if (!playlist) return;

    if (this.playlist) {
      // 同一收藏的页面数据可能已更新，刷新列表；其他收藏保持当前播放不变。
      if (this.playlist.gameId === playlist.gameId) this.loadPlaylist(playlist);
      return;
    }

    this.playlist = playlist;
    this.render();
    this.persist();
  }

  private applyResume() {
    if (this.restoreTime === null) return;
    const duration = this.audio!.duration;
    const time = this.restoreTime;
    this.restoreTime = null;
    if (Number.isFinite(duration) && duration > 0) this.audio!.currentTime = Math.min(time, duration - 0.4);
  }

  private track() {
    return this.index >= 0 ? this.playlist?.tracks[this.index] ?? null : null;
  }

  private render() {
    if (!this.root) return;

    const track = this.track();
    const cover = this.root.querySelector<HTMLImageElement>('[data-player-cover]');
    const title = this.root.querySelector<HTMLElement>('[data-player-title]');
    const source = this.root.querySelector<HTMLElement>('[data-player-source]');

    if (cover) {
      const src = track?.cover || this.playlist?.cover || '';
      if (src) {
        cover.hidden = false;
        if (cover.getAttribute('src') !== src) cover.src = src;
      } else {
        cover.hidden = true;
        cover.removeAttribute('src');
      }
      cover.alt = track?.name || this.playlist?.title || '';
    }

    if (title) {
      title.textContent = track?.name || this.playlist?.title || '未在播放';
    }

    if (source) {
      source.textContent =
        track?.source || (this.playlist ? `${this.playlist.title} · ${this.playlist.tracks.length} 首曲目` : '从收藏页选择一首曲目');
    }

    this.renderProgress();

    if (this.fab) {
      this.fab.hidden = this.visible || this.index < 0;
    }

    if (this.fabDot) {
      this.fabDot.hidden = !(this.index >= 0 && !this.audio?.paused);
    }
  }

  private renderProgress() {
    const audio = this.audio;
    if (!audio || !this.root) return;

    const duration = audio.duration;
    const current = audio.currentTime;
    const ratio = Number.isFinite(duration) && duration > 0 ? Math.min(current / duration, 1) : 0;

    const fill = this.root.querySelector<HTMLElement>('[data-player-fill]');
    const range = this.root.querySelector<HTMLInputElement>('[data-player-range]');
    const currentLabel = this.root.querySelector<HTMLElement>('[data-player-current]');
    const totalLabel = this.root.querySelector<HTMLElement>('[data-player-total]');
    const playButton = this.root.querySelector<HTMLElement>('[data-player-toggle]');

    if (fill) fill.style.width = `${ratio * 100}%`;
    if (range && document.activeElement !== range) range.value = String(Math.round(ratio * 1000));
    if (currentLabel) currentLabel.textContent = formatTime(current);
    if (totalLabel) totalLabel.textContent = formatTime(duration);

    if (playButton) {
      const playing = !audio.paused && !audio.ended;
      playButton.setAttribute('aria-label', playing ? '暂停' : '播放');
      playButton.setAttribute('title', playing ? '暂停' : '播放');
    }
  }

  private showError(message: string) {
    const box = this.root?.querySelector<HTMLElement>('[data-player-error]');
    if (!box) return;
    box.textContent = message;
    box.hidden = !message;
  }

  private saveTime() {
    const now = Date.now();
    if (now - this.lastSave < 2000) return;
    this.lastSave = now;
    this.persist();
  }

  persist() {
    try {
      const state: StoredState = {
        playlist: this.playlist,
        index: this.index,
        time: this.audio?.currentTime || 0,
        visible: this.visible,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* 存储不可用时忽略 */
    }
  }

  private restore() {
    let state: StoredState | null = null;

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      state = raw ? (JSON.parse(raw) as StoredState) : null;
    } catch {
      state = null;
    }

    if (!state?.playlist?.tracks?.length) return;

    this.playlist = state.playlist;
    this.index = Number.isInteger(state.index) ? Math.min(Math.max(state.index, -1), state.playlist.tracks.length - 1) : -1;

    const track = this.track();
    if (track?.src) {
      this.audio!.src = track.src;
      this.restoreTime = typeof state.time === 'number' ? state.time : null;
    }

    this.visible = Boolean(state.visible) && this.index >= 0;
    this.root!.classList.toggle('is-open', this.visible);
    this.render();
    this.syncRows();
  }
}

declare global {
  interface Window {
    XHPlayer?: Player;
  }
}

if (!window.XHPlayer) {
  window.XHPlayer = new Player();
}

window.addEventListener('pagehide', () => {
  window.XHPlayer?.persist();
});

export {};
