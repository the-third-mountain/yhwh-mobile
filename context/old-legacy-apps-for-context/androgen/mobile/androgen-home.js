import { isNote, recentMobileFiles } from './quick-find.js';
import './androgen.css';

const homeView = 'androgen-home';

export function installGardenHome(app, storage, sheets) {
  app.addFocusView({
    id: homeView,
    title: 'Home',
    mount(host) {
      const panel = document.createElement('section');
      panel.className = 'androgen-home';
      panel.innerHTML = `
        <div class="androgen-home-content">
          <header><h1>Androgen</h1></header>
          <div class="androgen-home-actions">
            <button type="button" class="primary" data-command="mobile-write-note">New note</button>
            <button type="button" data-command="mobile-daily-note">Today’s note</button>
          </div>
          <section class="androgen-recent" aria-label="Recent notes" hidden>
            <h2>Recent notes</h2>
            <ul></ul>
          </section>
        </div>`;
      host.append(panel);
      const recent = panel.querySelector('.androgen-recent');
      const list = recent.querySelector('ul');
      const paths = recentMobileFiles().filter(isNote).slice(0, 6);
      let disposed = false;
      void Promise.all(paths.map(async path =>
        (await storage.stat(path).catch(() => null))?.directory === false ? path : null
      )).then(results => {
        if (disposed) return;
        const notes = results.filter(Boolean).slice(0, 4);
        for (const path of notes) {
          const entry = document.createElement('li');
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = path.slice(path.lastIndexOf('/') + 1).replace(/\.(?:md|markdown)$/i, '');
          button.title = path;
          button.onclick = () => sheets.openNote(path).catch(error => app.notice(error.message));
          entry.append(button);
          list.append(entry);
        }
        recent.hidden = !notes.length;
      });
      return () => { disposed = true; };
    },
  });
  return {
    isOpen: tab => tab?.focusView === homeView,
    open: () => app.showFocusView(homeView),
  };
}
