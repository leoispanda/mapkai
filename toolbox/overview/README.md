# Content overview

The compact header shows three live progress strips. Story progress counts ready current versions against all 240 planned stories; the remainder needs conversion. Music and video progress count covered fields against all 80 fields, with uncovered fields shown as needed. Shared songs count by field coverage, and available video previews count without implying full review approval. An unavailable video directory shows unverified counts and an indeterminate bar rather than zero or a fabricated shortfall. The collection totals (introductions, recordings, subject videos and music-video works) remain in the expandable resource notes. These global progress counts do not change when filtering the map.

`/toolbox/overview/` and `/toolbox/overview/en/` open on the complete radial atlas: MapKAI at the centre, all 11 subjects, all 80 fields, 240 resource lights and 240 individual story lights inside the initial canvas. There is no initial cropped reading mode. Selecting a subject, field or story zooms into its details; Show all, Home and the root restore the complete overview. Other fields stay expanded while zooming.

Each field has two compact rows: its name, then three resource markers in Music / Video / Stories order followed by three individual story circles. Music and video markers are squares; the story resource indicator and individual stories are circles. Individual story markers have no visible version text; current available stories are green and earlier available stories are yellow. The canvas key explains this fixed order. There are no version labels or coloured character boxes. The complete view uses the available screen area; label sizes adapt to the viewport, with larger text on desktop and tap-to-zoom detail on small screens. Small screens use short category headings; all 80 field names remain intact.

The locally served, pinned D3 7.9.0 bundle (`vendor/`, ISC licence included) provides the camera. `graph.js` places subjects around the central hub, then packs upright field-label rectangles near their radial branches while avoiding overlaps and respecting the canvas bounds. It reduces spacing and typography only when the complete layout requires it. The full layout is cached by viewport size; filters and later resource updates retain stable positions. The minimap appears while zoomed and stays hidden in the full overview so it cannot cover any fields. Drag, wheel, phone pan/pinch, zoom controls, keyboard navigation and fullscreen remain available. Fullscreen includes the resource/story detail panel.

For resource markers, green means available, red means needed, and hollow grey dashed means unverified. For individual story circles, available current material is green and available earlier material is yellow; missing material stays red regardless of version. All six markers remain present for every field. The story resource indicator reports availability, while the three individual circles carry version colour. Detail-panel circles follow the same colour rule, and full version information remains in accessible labels.

Prepared drafts are labelled separately from readable articles; hidden story bodies are not exported or linked. Shared group songs, recordings, creative video versions and quality options remain separate counts. Retired courses are excluded from this directory. The server continues to return HTTP 410 for their former URLs.

`scripts/build-content-overview.mjs` derives title-only metadata from the canonical taxonomy, story visibility gate and song catalogue. The page refreshes songs from the current public static song catalogue and reads the existing public subject-video catalogue and music-video projection. Failed video reads remain unverified and video-dependent filters stay disabled. No media bytes or private factory records are exported.

Search covers both languages, concepts and song names. Filters cover all fields, complete resource sets, missing music/video, available videos/shared songs and earlier story versions. The optional subjects-only view is temporary; reset and reload restore the complete 80-field atlas. Explanatory notes sit below the map in an expandable legend.

`node scripts/build-content-overview.mjs` rebuilds this directory alone. Full Toolbox/public UI builds include it automatically and copy an explicit public-file allowlist.

After a story release, rebuild the overview and article previews from the same revision and verify both against the public reader before committing.

    node scripts/build-content-overview.mjs
    node scripts/build-article-share.mjs
    node --test scripts/content-consistency.test.mjs scripts/content-share.test.mjs scripts/retired-courses.test.mjs
