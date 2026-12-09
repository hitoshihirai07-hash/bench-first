// Only the watch guide's production pages belong to its GA4 web stream.
(() => {
  if (location.origin !== 'https://pro-baseball-watch-guide.com' ||
      !location.pathname.startsWith('/bench-first/') || window.BenchAnalytics) return;

  const measurementId = 'G-RKRFYZS2YV';
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  if (!window.__pbwgGa4Configured) {
    window.__pbwgGa4Configured = true;
    window.gtag('js', new Date());
    // One automatic page_view per document, after the game handles entry links.
    window.gtag('config', measurementId);
    if (!document.querySelector('script[src*="googletagmanager.com/gtag/js?id=' + measurementId + '"]')) {
      const script = document.createElement('script');
      script.async = true;
      script.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
      document.head.appendChild(script);
    }
  }

  function send(name, params) {
    window.gtag('event', name, { ...params, send_to: measurementId });
  }
  window.BenchAnalytics = {
    play(name, game, extra) {
      send(name, {
        game_mode: game.daily ? 'daily' : game.scenario === 'custom' ? 'custom' : 'scenario',
        scenario_key: game.scenario,
        ...extra
      });
    }
  };
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if (!link || link.origin !== location.origin || link.pathname.startsWith('/bench-first/')) return;
    const params = { destination_path: link.pathname };
    if (!event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey &&
        !event.altKey && event.button === 0 && (!link.target || link.target === '_self')) {
      event.preventDefault();
      let pending = true;
      const navigate = () => {
        if (!pending) return;
        pending = false;
        location.assign(link.href);
      };
      setTimeout(navigate, 350);
      params.event_callback = navigate;
      params.event_timeout = 300;
    }
    send('game_return_click', params);
  });
})();
