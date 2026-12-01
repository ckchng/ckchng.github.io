---
layout: research
permalink: /publications/
title: Publications
description: Publications and preprints by Chee-Kheng Chng in computer vision, lunar localization, and space domain awareness.
years: [2026, 2025, 2024, 2023, 2022, 2020, 2019, 2017]
nav: true
nav_order: 1
nav_key: publications
---
<div class="wrap section reading">
  <header class="page-intro">
    <h1>Publications</h1>
    <p>Journal articles, conference papers, and preprints.</p>
    <a class="text-link" href="https://scholar.google.com/citations?user=ca90ZhoAAAAJ">Google Scholar</a>
  </header>

  <div class="paper-search" hidden>
    <label for="search-papers">Search publications</label>
    <input type="search" id="search-papers" placeholder="Title, author, venue, or year" autocomplete="off">
    <p role="status" class="search-status"></p>
  </div>
  <div class="paper-archive">
    {% for year in page.years %}
    <section class="paper-year" aria-labelledby="papers-{{ year }}">
      <h2 id="papers-{{ year }}">{{ year }}</h2>
      <div>{% bibliography -f {{ site.scholar.bibliography }} -q @*[year={{ year }}]* %}</div>
    </section>
    {% endfor %}
  </div>
</div>
