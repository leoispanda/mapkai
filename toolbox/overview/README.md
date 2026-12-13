# Content Overview

The English entry points are /toolbox/overview/ and /toolbox/overview/en/. The Chinese version is /toolbox/overview/zh/. The complete radial map opens with 11 subjects and 80 fields. Select a subject or field to zoom and inspect its resources. Each field has three large dots for field songs, a video preview and three readable stories, followed by three smaller story links. Amber marks missing resources, a dashed outline means unverified and a hollow green story marks an earlier version. Search hits use blue outlines.

## Counts

The header keeps global totals while the map is filtered. A progress bar describes the denominator in its accessible label and tooltip.

- Stories counts readable field stories. Subject introductions are separate. A current story has both language modules.
- With music counts each readable story once, whether it has a theme song, related songs or both. The theme and related-only groups are mutually exclusive. A story may have a music video as well.
- Recordings includes alternate versions. Field coverage follows the reader's actual song buttons. Group songs are tracked separately and do not imply a field or story association.
- Video previews counts public directory entries including subject overviews. Field coverage only counts the matching fields. These previews are under review. Video filters stay disabled if the directory cannot be verified.
- Music videos groups creative versions by title, ignoring trailing draft numbers. Quality variants do not add works or versions.

Search accepts words in either language, field codes, story identifiers, concepts and recording numbers. The panel links directly to the results. The map keeps nonmatching fields in place for context. Filters count fields, including fields with at least one story without a song. Use the story collection for the count and names of individual stories. The expandable collections are independent of map filters and render their rows on demand. Recording and music video entries link back to stories when the reader explicitly associates them.

The URL preserves the query, filter and selected subject, field or story, including when switching languages. The Home key, zoom controls, minimap, pan, pinch and full screen remain available. Reset the map by selecting its central hub.

## Build and verification

Run the following from the repository root. The overview generator writes the public allowlist, source and public catalogues, plus all three page variants. The revision is derived from the catalogue, client, layout, styling and both language inputs. A story release must also regenerate article previews from the same revision.

    node scripts/build-content-overview.mjs
    node scripts/build-article-share.mjs
    node --test scripts/content-consistency.test.mjs scripts/content-share.test.mjs scripts/retired-courses.test.mjs scripts/field-song-placement.test.mjs scripts/overview-*.test.mjs

The build projects public recording and film identifiers, titles and concepts only. No audio, video files, private storage paths or unpublished story bodies are included. The browser refreshes the public recording directory and requests both video directories independently. The bundled recording snapshot remains available if a refresh fails.

