/**
 * ============================================================================
 * SINCRONÍA PODCAST - APP.JS
 * Vanilla JavaScript ES6+ (Mobile-First, Media Session API, LocalStorage, A11y)
 * ============================================================================
 */

(() => {
  'use strict';

  // Constantes de configuración
  const STORAGE_KEY = 'vengan_de_a_uno_podcast_state';
  const PODCAST_NAME = 'Vengan De a Uno';
  const COVER_ART_URL = 'cover.png';

  // Estado global de la aplicación
  const state = {
    episodes: [],
    filteredEpisodes: [],
    currentEpisode: null,
    isPlaying: false,
    isBuffering: false,
    sortOrder: 'asc', // 'asc' (más antiguos por defecto) | 'desc' (más recientes)
    selectedSeason: '8', // Temporada seleccionada ('8', '3', 'all')
    searchQuery: '',
    isScrubbing: false,
    lastSavedTime: 0
  };

  // Referencias a elementos del DOM (se inicializan en initDom)
  const dom = {};

  function initDom() {
    // Audio nativo
    dom.audio = document.getElementById('native-audio');

    // Búsqueda y Filtros
    dom.searchInput = document.getElementById('search-input');
    dom.searchClearBtn = document.getElementById('search-clear-btn');
    dom.seasonSelect = document.getElementById('season-select');
    dom.sortToggleBtn = document.getElementById('sort-toggle-btn');
    dom.sortLabel = document.getElementById('sort-label');
    dom.episodesCount = document.getElementById('episodes-count');
    dom.episodesList = document.getElementById('episodes-list');
    dom.emptyState = document.getElementById('empty-state');
    dom.resetSearchBtn = document.getElementById('reset-search-btn');

    // Sticky Player
    dom.bottomPlayer = document.getElementById('bottom-player');
    dom.playerLoadingIndicator = document.getElementById('player-loading-indicator');
    dom.playerCoverImg = document.getElementById('player-cover-img');
    dom.playerTrackEpisode = document.getElementById('player-track-episode');
    dom.playerTrackTitle = document.getElementById('player-track-title');
    dom.playingWaveIndicator = document.getElementById('playing-wave-indicator');

    // Controles Player
    dom.playPauseBtn = document.getElementById('player-play-pause-btn');
    dom.iconPlay = document.getElementById('icon-play');
    dom.iconPause = document.getElementById('icon-pause');
    dom.rewindBtn = document.getElementById('player-rewind-btn');
    dom.forwardBtn = document.getElementById('player-forward-btn');

    // Timeline & Scrubbing
    dom.playerProgress = document.getElementById('player-progress');
    dom.timeCurrent = document.getElementById('player-time-current');
    dom.timeTotal = document.getElementById('player-time-total');

    // Volumen
    dom.muteBtn = document.getElementById('player-mute-btn');
    dom.iconVolumeHigh = document.getElementById('icon-volume-high');
    dom.iconVolumeMuted = document.getElementById('icon-volume-muted');
    dom.volumeRange = document.getElementById('player-volume');

    // Notificaciones
    dom.toastContainer = document.getElementById('toast-container');

    // Pestañas de Navegación
    dom.tabBtnEpisodios = document.getElementById('tab-btn-episodios');
    dom.tabBtnAbout = document.getElementById('tab-btn-about');
    dom.viewEpisodios = document.getElementById('view-episodios');
    dom.viewAbout = document.getElementById('view-about');
  }

  /* ==========================================================================
     UTILIDADES
     ========================================================================== */

  /**
   * Formatea segundos a formato 'mm:ss' o 'hh:mm:ss'
   */
  function formatTime(seconds) {
    if (isNaN(seconds) || seconds < 0) return '00:00';
    const totalSeconds = Math.floor(seconds);
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;

    const pad = (num) => String(num).padStart(2, '0');

    if (hrs > 0) {
      return `${hrs}:${pad(mins)}:${pad(secs)}`;
    }
    return `${pad(mins)}:${pad(secs)}`;
  }

  /**
   * Formatea fecha ISO (YYYY-MM-DD) a formato legible en español
   */
  function formatDate(isoString) {
    try {
      const [year, month, day] = isoString.split('-').map(Number);
      const date = new Date(year, month - 1, day);
      return date.toLocaleDateString('es-ES', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      });
    } catch (err) {
      return isoString;
    }
  }

  /**
   * Normaliza texto para búsqueda insensible a acentos y mayúsculas
   */
  function normalizeText(text) {
    return (text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  /**
   * Notificación Toast accesible y auto-descartable
   */
  function showToast(message, duration = 3000) {
    if (!dom.toastContainer) return;

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.innerHTML = `
      <svg class="toast-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M20 6L9 17l-5-5"></path>
      </svg>
      <span>${message}</span>
    `;

    dom.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('toast-exit');
      toast.addEventListener('animationend', () => toast.remove());
    }, duration);
  }

  /* ==========================================================================
     CARGA DE DATOS & RENDERIZADO
     ========================================================================== */

  /**
   * Carga inicial del archivo JSON de episodios (con fallback para protocolo file://)
   */
  function loadEpisodes() {
    function processData(data) {
      state.episodes = Array.isArray(data) ? data : [];
      applyFilters();

      // Procesar URL query params o reanudar de localStorage
      handleInitialRoute();
    }

    function loadFromEmbeddedFallback() {
      const embeddedScript = document.getElementById('initial-episodes');
      if (embeddedScript && embeddedScript.textContent.trim()) {
        try {
          const fallbackData = JSON.parse(embeddedScript.textContent);
          processData(fallbackData);
          return true;
        } catch (err) {
          console.warn('Error leyendo fallback embebido:', err);
        }
      }
      return false;
    }

    // Si se abrió localmente con doble click (protocolo file:)
    if (window.location.protocol === 'file:') {
      if (loadFromEmbeddedFallback()) return;
    }

    // Intentar fetch convencional
    fetch('episodios.json')
      .then((response) => {
        if (!response.ok) {
          throw new Error('Error HTTP: ' + response.status);
        }
        return response.json();
      })
      .then(processData)
      .catch((error) => {
        console.warn('Fallo fetch de episodios.json, intentando fallback embebido:', error);
        if (!loadFromEmbeddedFallback()) {
          dom.episodesList.innerHTML = `
            <div class="empty-state">
              <h3>No se pudieron cargar los episodios</h3>
              <p>Ocurrió un error al leer episodios.json. Verifica la conexión o el archivo local.</p>
            </div>
          `;
        }
      });
  }

  /**
   * Obtiene el número de temporada de un episodio como string
   */
  function getEpisodeSeason(ep) {
    if (!ep) return '';
    if (ep.temporada !== undefined && ep.temporada !== null) {
      return String(ep.temporada);
    }
    const parts = String(ep.numero || '').toLowerCase().split('x');
    return parts.length > 1 ? parts[0].trim() : '';
  }

  /**
   * Aplica filtros de temporada, búsqueda y orden
   */
  function applyFilters() {
    const query = normalizeText(state.searchQuery.trim());

    // Filtrar por temporada y luego por título, descripción o número
    state.filteredEpisodes = state.episodes.filter((ep) => {
      if (state.selectedSeason !== 'all' && getEpisodeSeason(ep) !== state.selectedSeason) {
        return false;
      }
      if (!query) return true;
      const titleMatch = normalizeText(ep.titulo).includes(query);
      const descMatch = normalizeText(ep.descripcion).includes(query);
      const numMatch = normalizeText(ep.numero).includes(query);
      return titleMatch || descMatch || numMatch;
    });

    // Ordenar por fecha o número de episodio de forma natural
    state.filteredEpisodes.sort((a, b) => {
      // Priorizar fecha si está disponible
      if (a.fecha && b.fecha) {
        const dateA = new Date(a.fecha).getTime() || 0;
        const dateB = new Date(b.fecha).getTime() || 0;
        if (dateA !== dateB) {
          return state.sortOrder === 'desc' ? dateB - dateA : dateA - dateB;
        }
      }
      return state.sortOrder === 'desc'
        ? String(b.numero).localeCompare(String(a.numero), undefined, { numeric: true })
        : String(a.numero).localeCompare(String(b.numero), undefined, { numeric: true });
    });

    renderEpisodes();
    updateEpisodesCount();
  }

  /**
   * Renderiza las tarjetas de episodios en el DOM
   */
  function renderEpisodes() {
    const list = dom.episodesList;
    list.innerHTML = '';

    if (state.filteredEpisodes.length === 0) {
      dom.emptyState.classList.remove('hidden');
      return;
    }

    dom.emptyState.classList.add('hidden');

    const fragment = document.createDocumentFragment();

    state.filteredEpisodes.forEach((ep) => {
      const isCurrent = state.currentEpisode && state.currentEpisode.id === ep.id;
      const isCurrentlyPlaying = isCurrent && state.isPlaying;

      const hasCover = Boolean(ep.portada);
      const card = document.createElement('article');
      card.className = `episode-card ${hasCover ? 'has-cover' : ''} ${isCurrent ? 'is-active' : ''} ${isCurrentlyPlaying ? 'is-playing' : ''}`;
      card.id = `card-${ep.id}`;
      card.dataset.id = ep.id;
      card.dataset.numero = ep.numero;

      const coverMarkup = hasCover
        ? `<div class="episode-cover-wrapper">
             <img 
               src="${ep.portada}" 
               alt="Portada del episodio ${ep.numero}: ${ep.titulo}" 
               class="episode-cover" 
               width="170" 
               height="170" 
               loading="lazy"
               onerror="this.parentElement.style.display='none'"
             >
           </div>`
        : '';

      const bodyContent = `
        <div class="card-meta-row">
          <div class="meta-badges">
            <span class="episode-badge-number">EP ${ep.numero}</span>
            <time class="episode-date" datetime="${ep.fecha}">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
              ${formatDate(ep.fecha)}
            </time>
          </div>

          <button 
            type="button" 
            class="btn-share" 
            data-share-num="${ep.numero}" 
            title="Copiar enlace directo al episodio ${ep.numero}"
            aria-label="Compartir episodio ${ep.numero}"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
            </svg>
          </button>
        </div>

        <h2 class="card-title">${ep.titulo}</h2>
        <p class="card-description">${ep.descripcion}</p>

        <div class="card-footer">
          <button 
            type="button" 
            class="btn-play-episode" 
            data-action="play-toggle" 
            data-id="${ep.id}"
            aria-label="${isCurrentlyPlaying ? 'Pausar episodio ' + ep.numero : 'Reproducir episodio ' + ep.numero}"
          >
            ${isCurrentlyPlaying 
              ? `<div class="card-equalizer" aria-hidden="true"><span></span><span></span><span></span></div>
                 <span class="play-state-label">Pausar</span>`
              : `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                   <polygon points="5 3 19 12 5 21 5 3"></polygon>
                 </svg>
                 <span class="play-state-label">${isCurrent ? 'Reanudar' : 'Reproducir'}</span>`
            }
          </button>

          <span class="episode-duration">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            ${ep.duracion || '00:00'}
          </span>
        </div>
      `;

      card.innerHTML = hasCover
        ? `${coverMarkup}<div class="episode-card-body">${bodyContent}</div>`
        : bodyContent;

      fragment.appendChild(card);
    });

    list.appendChild(fragment);
  }

  /**
   * Actualiza el contador de episodios mostrados
   */
  function updateEpisodesCount() {
    const seasonTotal = state.episodes.filter((ep) =>
      state.selectedSeason === 'all' || getEpisodeSeason(ep) === state.selectedSeason
    ).length;
    const current = state.filteredEpisodes.length;

    if (seasonTotal === 0) {
      dom.episodesCount.textContent = '0 episodios';
      return;
    }

    if (state.searchQuery.trim()) {
      dom.episodesCount.textContent = `Mostrando ${current} de ${seasonTotal} episodios`;
    } else {
      dom.episodesCount.textContent = `${seasonTotal} episodio${seasonTotal > 1 ? 's' : ''}`;
    }
  }

  /* ==========================================================================
     LÓGICA DEL REPRODUCTOR DE AUDIO
     ========================================================================== */

  /**
   * Carga y selecciona un episodio en el reproductor
   */
  function selectEpisode(episode, autoPlay = true, startAtTime = 0) {
    if (!episode) return;

    const isSameEpisode = state.currentEpisode && state.currentEpisode.id === episode.id;

    if (isSameEpisode) {
      togglePlayPause();
      return;
    }

    state.currentEpisode = episode;

    // Actualizar UI del Sticky Player
    const epCover = episode.portada || COVER_ART_URL;
    if (dom.playerCoverImg) {
      dom.playerCoverImg.src = epCover;
    }
    dom.playerTrackEpisode.textContent = `EP ${episode.numero}`;
    dom.playerTrackTitle.textContent = episode.titulo;
    dom.playerTrackTitle.title = episode.titulo;
    dom.timeTotal.textContent = episode.duracion || '00:00';
    dom.timeCurrent.textContent = formatTime(startAtTime);
    dom.playerProgress.value = 0;
    updateProgressFill(0);

    // Revelar player y añadir padding al body
    dom.bottomPlayer.classList.remove('hidden');
    document.body.classList.add('has-active-player');

    // Asignar source al elemento de audio
    dom.audio.src = episode.audioUrl;
    dom.audio.currentTime = startAtTime;

    // Media Session
    updateMediaSession(episode);

    if (autoPlay) {
      dom.audio.play().catch((err) => {
        console.warn('Reproducción automática bloqueada por el navegador:', err);
        setPlayState(false);
      });
    } else {
      setPlayState(false);
    }

    renderEpisodes();
  }

  /**
   * Alterna entre Play y Pausa
   */
  function togglePlayPause() {
    if (!state.currentEpisode) {
      if (state.filteredEpisodes.length > 0) {
        selectEpisode(state.filteredEpisodes[0], true);
      }
      return;
    }

    if (dom.audio.paused) {
      dom.audio.play().catch((err) => {
        console.error('Error al reanudar audio:', err);
      });
    } else {
      dom.audio.pause();
    }
  }

  /**
   * Salto de tiempo relativo (+30s o -15s)
   */
  function seekRelative(seconds) {
    if (!dom.audio.src) return;
    const newTime = Math.max(0, Math.min(dom.audio.duration || Infinity, dom.audio.currentTime + seconds));
    dom.audio.currentTime = newTime;
    saveCurrentState();
  }

  /**
   * Actualiza el estado visual de Play/Pausa
   */
  function setPlayState(playing) {
    state.isPlaying = playing;

    if (playing) {
      dom.iconPlay.classList.add('hidden');
      dom.iconPause.classList.remove('hidden');
      dom.playPauseBtn.setAttribute('aria-label', 'Pausar');
      dom.playingWaveIndicator.classList.remove('hidden');
    } else {
      dom.iconPlay.classList.remove('hidden');
      dom.iconPause.classList.add('hidden');
      dom.playPauseBtn.setAttribute('aria-label', 'Reproducir');
      dom.playingWaveIndicator.classList.add('hidden');
    }

    // Actualizar metadata de media session
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    }

    // Reflejar estado en las tarjetas de episodios
    updateCardsPlayState();
  }

  /**
   * Actualiza las clases y botones de las tarjetas sin volver a pintar todo el DOM
   */
  function updateCardsPlayState() {
    const cards = dom.episodesList.querySelectorAll('.episode-card');
    cards.forEach((card) => {
      const cardId = card.dataset.id;
      const isCurrent = state.currentEpisode && state.currentEpisode.id === cardId;
      const isPlaying = isCurrent && state.isPlaying;

      card.classList.toggle('is-active', Boolean(isCurrent));
      card.classList.toggle('is-playing', Boolean(isPlaying));

      const playBtn = card.querySelector('.btn-play-episode');
      if (playBtn) {
        playBtn.setAttribute(
          'aria-label',
          isPlaying ? `Pausar episodio ${card.dataset.numero}` : `Reproducir episodio ${card.dataset.numero}`
        );

        if (isPlaying) {
          playBtn.innerHTML = `
            <div class="card-equalizer" aria-hidden="true"><span></span><span></span><span></span></div>
            <span class="play-state-label">Pausar</span>
          `;
        } else {
          playBtn.innerHTML = `
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
              <polygon points="5 3 19 12 5 21 5 3"></polygon>
            </svg>
            <span class="play-state-label">${isCurrent ? 'Reanudar' : 'Reproducir'}</span>
          `;
        }
      }
    });
  }

  /**
   * Indicador visual de relleno del slider
   */
  function updateProgressFill(percentage) {
    const pct = Math.max(0, Math.min(100, percentage));
    dom.playerProgress.style.background = `linear-gradient(to right, var(--accent-primary) ${pct}%, rgba(255, 255, 255, 0.15) ${pct}%)`;
  }

  /* ==========================================================================
     MEDIA SESSION API
     ========================================================================== */

  function updateMediaSession(episode) {
    if (!('mediaSession' in navigator)) return;

    try {
      const artSrc = episode.portada || COVER_ART_URL;
      const artType = artSrc.endsWith('.webp') ? 'image/webp' : 'image/png';
      navigator.mediaSession.metadata = new MediaMetadata({
        title: episode.titulo,
        artist: PODCAST_NAME,
        album: `Episodio ${episode.numero}`,
        artwork: [
          { src: artSrc, sizes: '96x96', type: artType },
          { src: artSrc, sizes: '128x128', type: artType },
          { src: artSrc, sizes: '256x256', type: artType },
          { src: artSrc, sizes: '512x512', type: artType }
        ]
      });

      // Registrar acciones
      const actionHandlers = [
        ['play', () => togglePlayPause()],
        ['pause', () => togglePlayPause()],
        ['seekbackward', (details) => seekRelative(-(details.seekOffset || 15))],
        ['seekforward', (details) => seekRelative(details.seekOffset || 30)],
        [
          'seekto',
          (details) => {
            if (details.seekTime !== undefined && dom.audio.duration) {
              dom.audio.currentTime = details.seekTime;
            }
          }
        ],
        ['previoustrack', () => playAdjacentEpisode(-1)],
        ['nexttrack', () => playAdjacentEpisode(1)]
      ];

      actionHandlers.forEach(([action, handler]) => {
        try {
          navigator.mediaSession.setActionHandler(action, handler);
        } catch (err) {
          // Algunos navegadores no soportan todas las acciones
        }
      });
    } catch (e) {
      console.warn('MediaSession API no disponible o falló:', e);
    }
  }

  function playAdjacentEpisode(direction) {
    const pool = state.filteredEpisodes.length > 0 ? state.filteredEpisodes : state.episodes;
    if (!state.currentEpisode || pool.length === 0) return;
    const currentIndex = pool.findIndex((ep) => ep.id === state.currentEpisode.id);
    if (currentIndex === -1) return;

    const nextIndex = currentIndex + direction;
    if (nextIndex >= 0 && nextIndex < pool.length) {
      selectEpisode(pool[nextIndex], true);
    }
  }

  /* ==========================================================================
     PERSISTENCIA EN LOCALSTORAGE & DEEP LINKING
     ========================================================================== */

  /**
   * Guarda el episodio y tiempo actual en localStorage con throttle
   */
  function saveCurrentState() {
    if (!state.currentEpisode || !dom.audio) return;

    const now = Math.floor(dom.audio.currentTime || 0);
    // Guardar si ha cambiado al menos 2 segundos
    if (Math.abs(now - state.lastSavedTime) >= 2) {
      state.lastSavedTime = now;
      const data = {
        episodeId: state.currentEpisode.id,
        episodeNum: state.currentEpisode.numero,
        time: now,
        timestamp: Date.now()
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch (e) {
        console.warn('No se pudo guardar en localStorage:', e);
      }
    }
  }

  /**
   * Maneja enlace profundo (?ep=XX) o restaura último episodio guardado
   */
  function handleInitialRoute() {
    const params = new URLSearchParams(window.location.search);
    const epParam = params.get('ep');

    // 1. Prioridad: Query param ?ep=12
    if (epParam) {
      const targetEp = state.episodes.find(
        (ep) => String(ep.numero) === String(epParam) || String(ep.id) === String(epParam)
      );

      if (targetEp) {
        // Sincronizar selector de temporada con el episodio compartido
        const epSeason = getEpisodeSeason(targetEp);
        if (epSeason && state.selectedSeason !== 'all' && state.selectedSeason !== epSeason) {
          state.selectedSeason = epSeason;
          if (dom.seasonSelect) dom.seasonSelect.value = epSeason;
          applyFilters();
        }

        // Cargar en el reproductor (listo para reproducir al click del usuario)
        selectEpisode(targetEp, false);
        showToast(`Cargado Episodio ${targetEp.numero}: ${targetEp.titulo}`);

        // Scroll suave hacia la tarjeta
        setTimeout(() => {
          const cardEl = document.getElementById(`card-${targetEp.id}`);
          if (cardEl) {
            cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 300);
        return;
      }
    }

    // 2. Persistencia en LocalStorage
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && saved.episodeId) {
          const savedEp = state.episodes.find((ep) => ep.id === saved.episodeId);
          if (savedEp) {
            const savedSeason = getEpisodeSeason(savedEp);
            if (savedSeason && state.selectedSeason !== 'all' && state.selectedSeason !== savedSeason) {
              state.selectedSeason = savedSeason;
              if (dom.seasonSelect) dom.seasonSelect.value = savedSeason;
              applyFilters();
            }
            const startAt = saved.time || 0;
            selectEpisode(savedEp, false, startAt);
            if (startAt > 5) {
              showToast(`Continuar Episodio ${savedEp.numero} desde ${formatTime(startAt)}`);
            }
          }
        }
      }
    } catch (e) {
      console.warn('Error leyendo localStorage:', e);
    }
  }

  /**
   * Copia enlace con parámetro ?ep=XX al portapapeles
   */
  function shareEpisode(episodeNum) {
    const url = new URL(window.location.href);
    url.searchParams.set('ep', episodeNum);
    const shareUrl = url.toString();

    function onCopied() {
      showToast(`Enlace del Episodio ${episodeNum} copiado al portapapeles`);
    }

    function fallbackCopy() {
      try {
        const textArea = document.createElement('textarea');
        textArea.value = shareUrl;
        textArea.style.position = 'fixed';
        textArea.style.left = '-9999px';
        document.body.appendChild(textArea);
        textArea.select();
        const successful = document.execCommand('copy');
        document.body.removeChild(textArea);
        if (successful) {
          onCopied();
        } else {
          prompt('Copia este enlace para compartir el episodio:', shareUrl);
        }
      } catch (err) {
        prompt('Copia este enlace para compartir el episodio:', shareUrl);
      }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(shareUrl)
        .then(onCopied)
        .catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  }

  /* ==========================================================================
     EVENT LISTENERS & BINDINGS
     ========================================================================== */

  function setupEventListeners() {
    const audio = dom.audio;

    // Eventos del Audio Nativo
    audio.addEventListener('play', () => setPlayState(true));
    audio.addEventListener('pause', () => setPlayState(false));

    audio.addEventListener('waiting', () => {
      state.isBuffering = true;
      dom.playerLoadingIndicator.classList.remove('hidden');
    });

    audio.addEventListener('canplay', () => {
      state.isBuffering = false;
      dom.playerLoadingIndicator.classList.add('hidden');
    });

    audio.addEventListener('playing', () => {
      state.isBuffering = false;
      dom.playerLoadingIndicator.classList.add('hidden');
      setPlayState(true);
    });

    audio.addEventListener('timeupdate', () => {
      if (!state.isScrubbing && audio.duration) {
        const progress = (audio.currentTime / audio.duration) * 100;
        dom.playerProgress.value = progress;
        updateProgressFill(progress);
        dom.timeCurrent.textContent = formatTime(audio.currentTime);
      }
      saveCurrentState();
    });

    audio.addEventListener('loadedmetadata', () => {
      if (audio.duration && !isNaN(audio.duration)) {
        dom.timeTotal.textContent = formatTime(audio.duration);
      }
    });

    audio.addEventListener('ended', () => {
      setPlayState(false);
      dom.playerProgress.value = 100;
      updateProgressFill(100);
      playAdjacentEpisode(1); // Auto reproducir el siguiente episodio si existe
    });

    audio.addEventListener('error', (e) => {
      console.error('Error en reproducción de audio:', e);
      state.isBuffering = false;
      dom.playerLoadingIndicator.classList.add('hidden');
      setPlayState(false);
      showToast('Error cargando el archivo de audio');
    });

    // Controles Sticky Player
    dom.playPauseBtn.addEventListener('click', togglePlayPause);
    dom.rewindBtn.addEventListener('click', () => seekRelative(-15));
    dom.forwardBtn.addEventListener('click', () => seekRelative(30));

    // Scrubbing en la barra de progreso
    dom.playerProgress.addEventListener('input', (e) => {
      state.isScrubbing = true;
      const pct = parseFloat(e.target.value);
      updateProgressFill(pct);
      if (audio.duration) {
        dom.timeCurrent.textContent = formatTime((pct / 100) * audio.duration);
      }
    });

    dom.playerProgress.addEventListener('change', (e) => {
      const pct = parseFloat(e.target.value);
      if (audio.duration) {
        audio.currentTime = (pct / 100) * audio.duration;
      }
      state.isScrubbing = false;
      saveCurrentState();
    });

    // Control de volumen
    dom.volumeRange.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      audio.volume = val;
      audio.muted = val === 0;
      updateVolumeIcon(val === 0);
    });

    dom.muteBtn.addEventListener('click', () => {
      audio.muted = !audio.muted;
      updateVolumeIcon(audio.muted);
      if (!audio.muted && audio.volume === 0) {
        audio.volume = 0.5;
        dom.volumeRange.value = 0.5;
      }
    });

    function updateVolumeIcon(isMuted) {
      if (isMuted) {
        dom.iconVolumeHigh.classList.add('hidden');
        dom.iconVolumeMuted.classList.remove('hidden');
        dom.muteBtn.setAttribute('aria-label', 'Activar sonido');
      } else {
        dom.iconVolumeHigh.classList.remove('hidden');
        dom.iconVolumeMuted.classList.add('hidden');
        dom.muteBtn.setAttribute('aria-label', 'Silenciar');
      }
    }

    // Delegación de eventos en la lista de episodios
    dom.episodesList.addEventListener('click', (e) => {
      // 1. Botón Play/Pausa de tarjeta
      const playBtn = e.target.closest('[data-action="play-toggle"]');
      if (playBtn) {
        const episodeId = playBtn.dataset.id;
        const targetEpisode = state.episodes.find((ep) => ep.id === episodeId);
        if (targetEpisode) {
          selectEpisode(targetEpisode, true);
        }
        return;
      }

      // 2. Botón Compartir
      const shareBtn = e.target.closest('[data-share-num]');
      if (shareBtn) {
        const num = shareBtn.dataset.shareNum;
        shareEpisode(num);
      }
    });

    // Búsqueda en tiempo real
    dom.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      if (state.searchQuery.trim().length > 0) {
        dom.searchClearBtn.classList.remove('hidden');
      } else {
        dom.searchClearBtn.classList.add('hidden');
      }
      applyFilters();
    });

    dom.searchClearBtn.addEventListener('click', () => {
      dom.searchInput.value = '';
      state.searchQuery = '';
      dom.searchClearBtn.classList.add('hidden');
      dom.searchInput.focus();
      applyFilters();
    });

    dom.resetSearchBtn.addEventListener('click', () => {
      dom.searchInput.value = '';
      state.searchQuery = '';
      dom.searchClearBtn.classList.add('hidden');
      applyFilters();
    });

    // Selector de Temporada
    if (dom.seasonSelect) {
      dom.seasonSelect.addEventListener('change', (e) => {
        state.selectedSeason = e.target.value;
        applyFilters();
      });
    }

    // Toggle Ordenamiento
    dom.sortToggleBtn.addEventListener('click', () => {
      state.sortOrder = state.sortOrder === 'desc' ? 'asc' : 'desc';
      dom.sortLabel.textContent = state.sortOrder === 'desc' ? 'Más recientes' : 'Más antiguos';
      applyFilters();
    });

    // Navegación por Pestañas (Episodios / Quiénes somos)
    function switchTab(tabName) {
      const isAbout = tabName === 'about' || tabName === 'quienes-somos';

      if (dom.tabBtnEpisodios && dom.tabBtnAbout) {
        dom.tabBtnEpisodios.classList.toggle('is-active', !isAbout);
        dom.tabBtnEpisodios.setAttribute('aria-selected', !isAbout ? 'true' : 'false');

        dom.tabBtnAbout.classList.toggle('is-active', isAbout);
        dom.tabBtnAbout.setAttribute('aria-selected', isAbout ? 'true' : 'false');
      }

      if (dom.viewEpisodios && dom.viewAbout) {
        dom.viewEpisodios.classList.toggle('hidden', isAbout);
        dom.viewAbout.classList.toggle('hidden', !isAbout);
      }
    }

    if (dom.tabBtnEpisodios) {
      dom.tabBtnEpisodios.addEventListener('click', () => {
        window.location.hash = 'episodios';
        switchTab('episodios');
      });
    }

    if (dom.tabBtnAbout) {
      dom.tabBtnAbout.addEventListener('click', () => {
        window.location.hash = 'quienes-somos';
        switchTab('about');
      });
    }

    window.addEventListener('hashchange', () => {
      const hash = window.location.hash.replace('#', '');
      if (hash === 'quienes-somos' || hash === 'about') {
        switchTab('about');
      } else if (hash === 'episodios') {
        switchTab('episodios');
      }
    });

    // Detectar hash al cargar la página
    if (window.location.hash === '#quienes-somos' || window.location.hash === '#about') {
      switchTab('about');
    }

    // Atajos de Teclado Accesibles (Accesibilidad Global)
    window.addEventListener('keydown', (e) => {
      // Ignorar si el usuario está escribiendo en el buscador
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        return;
      }

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          togglePlayPause();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          seekRelative(-15);
          break;
        case 'ArrowRight':
          e.preventDefault();
          seekRelative(30);
          break;
      }
    });
  }

  // Inicialización de la aplicación
  function init() {
    initDom();
    if (dom.seasonSelect && dom.seasonSelect.value) {
      state.selectedSeason = dom.seasonSelect.value;
    }
    setupEventListeners();
    loadEpisodes();
  }

  // Ejecutar cuando el DOM esté listo
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
