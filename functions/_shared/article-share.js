import articles from './article-share-data.js';
import pages from './search-pages.js';
import { escape } from './work-share.js';

export function articleShareMeta(response, url) {
  const path = url.pathname.replace(/\/$/, '');
  const article = articles[path];
  const page = pages[path];
  if ((!article && !page) || !response.ok || !response.headers.get('Content-Type')?.includes('text/html')) return response;
  const lang = url.searchParams.get('lang') === 'zh' ? 'zh' : 'en';
  const entry = article ? article[lang] : page;
  const canonical = 'https://www.mapkai.com' + path + (article ? '?lang=' + lang : '');
  const title = article ? entry.title + ' · MapKAI' : entry.title;
  // Retain the common share image from the HTML. The homepage graph only describes /.
  const rewriter = new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(title); } })
    .on('link[rel="canonical"]', { element(el) { el.setAttribute('href', canonical); } })
    .on('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]', { element(el) { el.setAttribute('content', entry.description); } })
    .on('meta[property="og:title"], meta[name="twitter:title"]', { element(el) { el.setAttribute('content', title); } })
    .on('meta[property="og:url"]', { element(el) { el.setAttribute('content', canonical); } })
    .on('script[type="application/ld+json"]', { element(el) { el.remove(); } });
  if (article) {
    rewriter
      .on('meta[property="og:type"]', { element(el) { el.setAttribute('content', 'article'); } })
      .on('html', { element(el) { el.setAttribute('lang', lang === 'zh' ? 'zh-CN' : 'en'); } })
      .on('head', { element(el) { el.append(`<meta name="mapkai:article" content="${escape(url.pathname)}">`, { html: true }); } });
  }
  return rewriter.transform(response);
}
