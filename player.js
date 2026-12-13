import { videoSource, range, clock } from './common.js';
const $ = id => document.getElementById(id);
let player, timer, config, stopped = false, resetting = false;
const status = text => { $('status').textContent = text; };
function checkBoundary() {
  if (!player || stopped || resetting || player.getPlayerState() !== 1) return;
  const time = player.getCurrentTime();
  if (time >= config.end || time < config.start - 0.5) {
    if ($('loop').checked) restart();
    else { stopped = true; player.pauseVideo(); player.seekTo(config.end, true); status('Trecho concluído. Clique em Reproduzir trecho para assistir novamente.'); }
  }
}
function restart() {
  if (resetting) return;
  stopped = false;
  resetting = true;
  player.seekTo(config.start, true);
  player.playVideo();
  setTimeout(() => { resetting = false; }, 500);
}
try {
  const params = new URLSearchParams(location.search);
  config = { video: videoSource(params.get('video') || ''), ...range(params.get('start') ?? '0', params.get('end') ?? '') };
  $('title').textContent = params.get('title')?.slice(0, 120) || 'Estudo em loop';
  document.title = $('title').textContent;
  $('range').textContent = `${clock(config.start)} → ${clock(config.end)} · ${Math.round((config.end - config.start) * 100) / 100} s`;
  $('loop').checked = params.get('loop') !== '0';
  if (config.video.startsWith('https://')) prepareFile();
  else prepareCover();
  $('play').onclick = () => {
    if (!player) return $('player').click();
    if (stopped || player.getCurrentTime() < config.start || player.getCurrentTime() >= config.end) restart();
    else player.playVideo();
  };
  $('pause').onclick = () => player.pauseVideo();
  $('restart').onclick = restart;
  window.addEventListener('pagehide', () => clearInterval(timer));
  window.addEventListener('pageshow', event => { if (event.persisted && timer) timer = setInterval(checkBoundary, 100); });
} catch (error) { $('range').textContent = 'Link inválido'; status(error.message + ' Use o gerador para criar outro link.'); }

function prepareFile() {
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'metadata';
  $('player').replaceWith(video);
  player = {
    getPlayerState: () => video.paused ? 2 : 1,
    getCurrentTime: () => video.currentTime,
    seekTo: time => { video.currentTime = time; },
    playVideo: () => video.play().catch(() => status('Clique em Reproduzir trecho para tentar novamente.')),
    pauseVideo: () => video.pause()
  };
  video.onloadedmetadata = () => {
    if (config.end > video.duration) return status('O fim escolhido ultrapassa a duração do vídeo.');
    video.currentTime = config.start;
    ['play', 'pause', 'restart'].forEach(id => { $(id).disabled = false; });
    video.onclick = () => video.paused ? $('play').click() : video.pause();
    status('Clique em Reproduzir trecho para começar.');
    timer = setInterval(checkBoundary, 50);
  };
  video.onplaying = () => status('Reproduzindo.');
  video.onpause = () => { if (!stopped) status('Pausado.'); };
  video.onended = () => {
    if ($('loop').checked) restart();
    else { stopped = true; status('Trecho concluído.'); }
  };
  video.onerror = () => {
    clearInterval(timer);
    ['play', 'pause', 'restart'].forEach(id => { $(id).disabled = true; });
    status('Não foi possível abrir o arquivo. Verifique o link direto e o formato.');
  };
  video.src = config.video;
}

function prepareCover() {
  const cover = document.createElement('button');
  cover.id = 'player';
  cover.className = 'cover';
  cover.setAttribute('aria-label', 'Reproduzir trecho do YouTube');
  cover.innerHTML = '<span aria-hidden="true">▶</span>';
  cover.style.backgroundImage = 'url(https://i.ytimg.com/vi/' + config.video + '/hqdefault.jpg)';
  $('player').replaceWith(cover);
  $('play').disabled = false;
  status('Clique para reproduzir o trecho.');
  cover.onclick = () => {
    $('play').disabled = cover.disabled = true;
    status('Carregando YouTube…');
    loadYoutube();
  };
  $('youtube').href = `https://www.youtube.com/watch?v=${config.video}&t=${Math.floor(config.start)}s`;
  $('youtube').hidden = false;
}

function loadYoutube() {
  const sound = document.createElement('button');
  sound.textContent = 'Ativar som';
  sound.hidden = true;
  sound.onclick = () => {
    player.unMute();
    sound.hidden = true;
  };
  $('pause').after(sound);
  let starting = true;
  let retried = false;
  window.onYouTubeIframeAPIReady = () => {
    const mount = document.createElement('div');
    mount.id = 'player';
    $('player').replaceWith(mount);
    player = new window.YT.Player('player', {
      width: '100%', height: '100%', videoId: config.video,
      playerVars: { playsinline: 1, controls: 0, iv_load_policy: 3, rel: 0, start: Math.floor(config.start), origin: location.origin },
      events: {
        onReady: () => {
          const duration = player.getDuration();
          if (duration > 0 && config.end > duration) { status('O fim escolhido ultrapassa a duração do vídeo. Crie outro link com tempos válidos.'); return; }
          ['play', 'pause', 'restart'].forEach(id => { $(id).disabled = false; });
          player.playVideo();
          timer = setInterval(checkBoundary, 100);
        },
        onStateChange: event => {
          if (event.data === 0 && !stopped) {
            if ($('loop').checked) restart();
            else { stopped = true; status('Trecho concluído.'); }
          }
          if (event.data === 1) {
            starting = false;
            sound.hidden = !player.isMuted();
            if (stopped) restart();
            else status('Reproduzindo. A repetição segue a opção acima.');
          }
        },
        onError: event => { clearInterval(timer); ['play', 'pause', 'restart'].forEach(id => { $(id).disabled = true; }); status(`Não foi possível reproduzir (código ${event.data}). O vídeo pode estar indisponível ou bloquear incorporação. Tente o link do YouTube abaixo.`); },
        onAutoplayBlocked: () => {
          if (starting && !retried) {
            retried = true;
            player.mute();
            sound.hidden = false;
            player.playVideo();
            return;
          }
          status('O navegador bloqueou a reprodução. Clique em Reproduzir trecho.');
        }
      }
    });
  };
  const api = document.createElement('script'); api.src = 'https://www.youtube.com/iframe_api';
  api.onerror = () => status('Não foi possível carregar o YouTube. Verifique sua conexão e os bloqueadores do navegador.');
  document.head.append(api);
}
