// Reading progress bar (blog posts)
const progressBar = document.getElementById('progress');
if (progressBar) {
  addEventListener('scroll', () => {
    const h = document.documentElement;
    progressBar.style.width = (h.scrollTop / (h.scrollHeight - h.clientHeight) * 100) + '%';
  }, { passive: true });
}

// "On this page" rail for long posts (shown on wide screens via CSS)
const tocRail = document.querySelector('.toc-rail');
if (tocRail && tocRail.dataset.toc !== 'false') {
  const MIN_SECTIONS = 4;
  // toclevels: 1 = h2 only, 2 = h2 + h3 (default), 3 = down to h4
  const levels = Math.min(Math.max(parseInt(tocRail.dataset.tocLevels, 10) || 2, 1), 3);
  const selector = ['h2', 'h3', 'h4'].slice(0, levels).map(h => `article.prose ${h}[id]`).join(', ');
  const headings = [...document.querySelectorAll(selector)];
  const sections = headings.filter(h => h.tagName === 'H2').length;
  if (sections >= MIN_SECTIONS || (tocRail.dataset.toc === 'true' && headings.length)) {
    const list = tocRail.querySelector('ul');
    const links = new Map();
    headings.forEach(h => {
      const li = document.createElement('li');
      li.className = 'level-' + (h.tagName[1] - 1);
      const a = document.createElement('a');
      a.href = '#' + h.id;
      a.textContent = h.textContent.trim();
      li.appendChild(a);
      list.appendChild(li);
      links.set(h, a);
    });
    tocRail.hidden = false;

    // Highlight the last heading that has scrolled past the top of the viewport
    let current = null;
    const setActive = () => {
      const line = 120;
      let active = headings[0];
      for (const h of headings) {
        if (h.getBoundingClientRect().top <= line) active = h; else break;
      }
      if (active === current) return;
      if (current) links.get(current).classList.remove('active');
      links.get(active).classList.add('active');
      // Keep the active link visible when the rail itself scrolls (very long posts)
      const nav = tocRail.querySelector('.toc-rail-inner');
      const link = links.get(active);
      if (link.offsetTop < nav.scrollTop || link.offsetTop + link.offsetHeight > nav.scrollTop + nav.clientHeight) {
        nav.scrollTop = link.offsetTop - nav.clientHeight / 2;
      }
      current = active;
    };
    let ticking = false;
    addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { setActive(); ticking = false; });
    }, { passive: true });
    setActive();
  }
}

// Images that link to an image file open full screen (fslightbox, loaded after this script)
document.querySelectorAll('.imageblock a.image').forEach(a => {
  if (/\.(png|jpe?g|gif|webp|svg)$/i.test(a.getAttribute('href'))) a.dataset.fslightbox = 'images';
});

// Search (Pagefind) — homepage only
const searchInput = document.getElementById('search');
if (searchInput) {
  const box = document.querySelector('.search-box');
  const serverList = document.getElementById('post-list');
  const countEl = document.getElementById('post-count');
  const noResults = document.getElementById('no-results');
  const section = serverList.closest('section');
  const sectionTitle = document.getElementById('section-title');
  const paginator = section && section.querySelector('.paginator');
  const allPosts = section && section.querySelector('.all-posts');

  // Insert Pagefind results list after the server-rendered list
  const resultsList = document.createElement('ul');
  resultsList.className = 'post-list';
  resultsList.id = 'search-results';
  resultsList.hidden = true;
  serverList.insertAdjacentElement('afterend', resultsList);

  let pagefind = null;
  let pagefindFailed = false;
  let debounceTimer;

  async function loadPagefind() {
    if (pagefind || pagefindFailed) return;
    try {
      pagefind = await import('/pagefind/pagefind.js');
    } catch {
      pagefindFailed = true;
    }
  }

  function parseDateFromUrl(url) {
    const m = url.match(/\/(\d{4})\/(\d{2})\/(\d{2})\//);
    if (!m) return '';
    return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric'
    });
  }

  function setSearching(on) {
    document.body.classList.toggle('searching', on);
    box.classList.toggle('has-value', on);
    serverList.hidden = on;
    resultsList.hidden = !on;
    if (paginator) paginator.hidden = on;
    if (allPosts) allPosts.hidden = on;
    if (sectionTitle) sectionTitle.textContent = on ? 'Search results' : 'Recent posts';
    if (!on) {
      noResults.style.display = 'none';
      if (countEl) countEl.textContent = countEl.dataset.original;
    }
  }

  async function runSearch(q) {
    if (!pagefind) return;
    const { results } = await pagefind.search(q);
    const data = await Promise.all(results.slice(0, 20).map(r => r.data()));
    resultsList.innerHTML = '';
    if (data.length === 0) {
      noResults.style.display = 'block';
      noResults.querySelector('b').textContent = q;
      if (countEl) countEl.textContent = `0 results for "${q}"`;
    } else {
      noResults.style.display = 'none';
      if (countEl) countEl.textContent = `${data.length} result${data.length === 1 ? '' : 's'} for "${q}"`;
      data.forEach(r => {
        const date = parseDateFromUrl(r.url);
        const title = (r.meta.title || '').replace(' - Wim Deblauwe', '');
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = r.url;
        a.innerHTML = `<span class="date">${date}</span><span class="title">${title}</span><span class="summary">${r.excerpt}</span>`;
        li.appendChild(a);
        resultsList.appendChild(li);
      });
    }
  }

  if (countEl) countEl.dataset.original = countEl.textContent;

  // Pre-load Pagefind on first focus so it's ready by the time the user types
  searchInput.addEventListener('focus', loadPagefind, { once: true });

  searchInput.addEventListener('input', () => {
    const q = searchInput.value.trim();
    setSearching(q.length > 0);
    if (!q) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(async () => {
      await loadPagefind();
      await runSearch(q);
    }, 150);
  });

  document.addEventListener('keydown', e => {
    const active = document.activeElement;
    const editing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable;
    // Space activates buttons/links and scrolls the page; don't steal it
    const interactive = ['A', 'BUTTON', 'SUMMARY'].includes(active.tagName);
    if (e.key === '/' && !editing) {
      e.preventDefault();
      searchInput.focus();
    } else if (e.key === 'Escape' && active === searchInput) {
      searchInput.value = '';
      searchInput.dispatchEvent(new Event('input'));
      searchInput.blur();
    } else if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey && !editing && !interactive) {
      searchInput.focus();
    }
  });
}
