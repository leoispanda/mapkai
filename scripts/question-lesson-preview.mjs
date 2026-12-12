// The preview builder embeds this single reviewed link only in v2 Map trials.
export const lesson = {
  concept: 'prerequisite-structure',
  storyId: '0011-prerequisite-structure',
  bankVersion: 'v2-2026-10-03',
  questionId: '00-q8',
  direction: 'B',
  reason: {
    zh: '想看看漏掉一个步骤会怎样吗？',
    en: 'What happens if one step is missing?',
  },
};

// Self-contained so the preview can run as a static page, without accounts,
// telemetry, extra API requests, or access to the Map Challenge score store.
export function installPreviewLesson({ document, observe, route, language, mapping, bank, mirror, escape }) {
  const story = '/concept-fables/' + mapping.storyId;
  const question = bank?.version === mapping.bankVersion && bank.map?.find(q => q.id === mapping.questionId);
  const mirrorRoot = document.getElementById('quickMirror');
  const reader = document.getElementById('conceptFableReader');
  if (!question || !mirrorRoot || !reader) return;
  let read = false;
  let selected = null;
  let revealed = false;

  function recommend() {
    const card = mirrorRoot.querySelector('.quick-mirror-card.is-result');
    if (!card || card.querySelector('[data-lesson-browse]')) return;
    const link = card.querySelector('a[data-route="' + story + '"]');
    const chosen = mirror(mapping.direction);
    const lang = language();
    if (link && chosen) {
      link.href = story + '?lang=' + lang;
      const reason = document.createElement('p');
      reason.textContent = (lang === 'zh' ? '你选了「' + chosen + '」。' : 'You chose “' + chosen + '”. ') + mapping.reason[lang];
      link.before(reason);
    }
    const browse = document.createElement('a');
    browse.dataset.lessonBrowse = '';
    browse.href = browse.dataset.route = '/categories';
    browse.textContent = lang === 'zh' ? '看看其他学科' : 'Browse other fields';
    card.append(browse);
  }

  function showPractice() {
    const anchor = reader.querySelector('.concept-fable-knowledge-box');
    if (route() !== story || !anchor || reader.querySelector('[data-lesson-practice]')) return;
    const panel = document.createElement('section');
    panel.className = 'challenge-card';
    panel.dataset.lessonPractice = question.id;
    anchor.after(panel);
    function paint() {
      const t = question[language()];
      const zh = language() === 'zh';
      const correct = selected === question.answerOptionId;
      const status = !selected ? (zh ? '查看解析' : 'Explanation') : correct
        ? (zh ? '答对了' : 'Correct') : (zh ? '再看看每一步的前提' : 'Check what each step requires');
      panel.innerHTML = `
        <p class="lesson-heading">${zh ? '换个情境试一试 · 练习不计入地图挑战' : 'Try a new setting · No Map Challenge points'}</p>
        <label><input type="checkbox" data-lesson-read ${read ? 'checked' : ''}>
          ${zh ? '我已读过（仅本页）' : 'Mark as read on this page'}</label>
        <h2 class="challenge-question">${escape(t.question)}</h2>
        <div class="answer-grid">${question.optionIds.map((id, i) => {
          const cls = revealed && id === question.answerOptionId ? 'is-correct' : id === selected ? 'is-wrong' : '';
          return `<button class="${cls}" type="button" data-lesson-option="${escape(id)}" ${revealed ? 'disabled' : ''}>${escape(t.options[i])}</button>`;
        }).join('')}</div>
        ${revealed ? `<div class="challenge-result" role="status" tabindex="-1">
          <strong>${status}</strong><p>${escape(t.explanation)}</p>
          <p>${zh ? '试着用自己的话说说，为什么不能先学图表？' : 'In your own words, why can’t you start with charts?'}</p>
        </div>` : ''}
        <div class="hero-actions">
          <button type="button" class="button secondary" data-lesson-reveal>
            ${revealed ? (zh ? '再试一次' : 'Try again') : (zh ? '查看解析' : 'Show explanation')}</button>
          <a class="button secondary" data-route="/categories/00" href="/categories/00">${zh ? '继续阅读' : 'Keep reading'}</a>
          <a class="button secondary" data-route="/map" data-map-subject="00" href="/map?subject=00">${zh ? '查看地图' : 'View map'}</a>
          <a class="button secondary" data-route="/explore" href="/explore#quickMirror" data-lesson-return>
            ${mirror(mapping.direction) ? (zh ? '返回我的结果' : 'Back to my choices') : (zh ? '去探索' : 'Explore')}</a>
        </div>`;
    }
    panel.addEventListener('change', event => {
      if (event.target.matches('[data-lesson-read]')) read = event.target.checked;
    });
    panel.addEventListener('click', event => {
      if (event.target.closest('[data-lesson-return]')) {
        requestAnimationFrame(() => mirrorRoot.scrollIntoView({ block: 'start' }));
        return;
      }
      const option = event.target.closest('[data-lesson-option]');
      if (option && !revealed && question.optionIds.includes(option.dataset.lessonOption)) {
        selected = option.dataset.lessonOption;
        revealed = true;
      } else if (event.target.closest('[data-lesson-reveal]')) {
        selected = null;
        revealed = !revealed;
      } else return;
      paint();
      panel.querySelector(revealed ? '[role="status"]' : '[data-lesson-option]')?.focus();
    });
    paint();
  }
  // Existing routes and language switches replace the contents of these two
  // roots. Observe their direct children only, including delayed story loads.
  observe(mirrorRoot, recommend);
  observe(reader, showPractice);
  recommend();
  showPractice();
}
