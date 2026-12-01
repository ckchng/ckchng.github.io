const interestMap = document.querySelector('.interest-map');
if (interestMap) {
  const plot = interestMap.querySelector('.interest-plot');
  const hint = interestMap.querySelector('#interest-hint');
  const regions = Array.from(plot.querySelectorAll('[data-region]'), shape => {
    const topics = interestMap.querySelector('#topics-' + shape.dataset.region);
    shape.setAttribute('role', 'button');
    shape.setAttribute('tabindex', '0');
    shape.setAttribute('aria-label', topics.querySelector('dt').textContent);
    shape.setAttribute('aria-controls', topics.id);
    return { shape, topics };
  });
  let selected = null;
  let hovered = null;
  let focused = null;

  function updateTopics() {
    const visible = hovered || focused || selected;
    hint.hidden = Boolean(visible);
    for (const { shape, topics } of regions) {
      topics.hidden = shape !== visible;
      shape.classList.toggle('is-active', shape === visible);
      shape.setAttribute('aria-pressed', String(shape === selected));
    }
  }

  function selectRegion(shape) {
    selected = selected === shape ? null : shape;
    hovered = focused = null;
    updateTopics();
  }

  for (const { shape } of regions) {
    shape.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return;
      hovered = shape;
      updateTopics();
    });
    shape.addEventListener('pointerleave', () => {
      hovered = null;
      updateTopics();
    });
    shape.addEventListener('focus', () => {
      focused = shape;
      hovered = null;
      updateTopics();
    });
    shape.addEventListener('blur', () => {
      focused = null;
      updateTopics();
    });
    shape.addEventListener('click', () => selectRegion(shape));
    shape.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) selectRegion(shape);
      } else if (event.key === 'Escape') {
        selected = hovered = focused = null;
        updateTopics();
      }
    });
  }
  updateTopics();
}

const comparison = document.querySelector('[data-comparison]');
if (comparison) {
  const control = comparison.parentElement.querySelector('.compare-control');
  const slider = control.querySelector('input');
  control.hidden = false;
  slider.addEventListener('input', () => {
    comparison.style.setProperty('--split', `${slider.value}%`);
  });
}

for (const control of document.querySelectorAll('.crater-guide-control')) {
  const checkbox = control.querySelector('input');
  const guides = control.closest('.mtl-example').querySelectorAll('.crater-guides');
  function updateInsets() {
    for (const guide of guides) guide.hidden = !checkbox.checked;
  }
  control.hidden = false;
  updateInsets();
  checkbox.addEventListener('change', updateInsets);
}

const search = document.querySelector('.paper-search');
if (search) {
  const field = search.querySelector('input');
  const status = search.querySelector('[role="status"]');
  const years = Array.from(document.querySelectorAll('.paper-year'), section => ({
    section,
    entries: Array.from(section.querySelectorAll('.paper-entry'), article => ({
      item: article.closest('li') || article,
      text: `${section.querySelector('h2').textContent} ${article.querySelector('h3').textContent}
        ${article.querySelector('.paper-authors').textContent} ${article.querySelector('.paper-venue').textContent}`
        .normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    }))
  }));
  search.hidden = false;
  field.addEventListener('input', () => {
    const query = field.value.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    const words = query.split(/\s+/);
    let count = 0;
    for (const { section, entries } of years) {
      let visible = 0;
      for (const { item, text } of entries) {
        const matches = words.every(word => text.includes(word));
        item.hidden = !matches;
        if (matches) visible += 1;
      }
      section.hidden = visible === 0;
      count += visible;
    }
    status.textContent = query ? `${count} matching ${count === 1 ? 'publication' : 'publications'}` : '';
  });
}

const copy = document.querySelector('[data-copy]');
if (copy && navigator.clipboard) {
  const citation = document.getElementById(copy.dataset.copy);
  const status = copy.parentElement.querySelector('[role="status"]');
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(citation.textContent);
      status.textContent = 'BibTeX copied.';
    } catch {
      status.textContent = 'Select the citation text to copy it.';
    }
  });
}

// Older homepage bookmarks referred to project sections that now have their own pages.
if (document.body.classList.contains('home') && !document.getElementById('preview-page')) {
  function openBookmarkedProject() {
    const target = document.getElementById(location.hash.slice(1));
    if (target?.matches('a.project-tile[id], a.legacy-feature')) location.replace(target.href);
  }
  openBookmarkedProject();
  window.addEventListener('hashchange', openBookmarkedProject);
}
