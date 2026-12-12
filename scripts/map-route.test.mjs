import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const s = readFileSync(new URL('../script.js', import.meta.url), 'utf8');
const read = name => s.match(new RegExp('^function '+name+'\\([^\\n]*\\n[\\s\\S]*?^}', 'm'))?.[0];

test('maps keep a valid subject, language and fragment through the history URL', () => {
  const calls = [];
  let location = new URL('https://mapkai.test/categories/04?founder=internal');
  const context = vm.createContext({
    URL, URLSearchParams, window: { get location() { return location; } },
    history: Object.fromEntries(['pushState','replaceState'].map(method => [method, (_, __, href) => {
      calls.push([method,href]);
      location = new URL(href,location);
    }])),
    languageKey:'language', supportedLanguages:['en','zh'], currentLanguage:'en', browserStorage:{setItem(){}},
    categories:[{code:'04'}], mapCodes:()=>['04'], document:{querySelectorAll:()=>[],querySelector:()=>null,body:{classList:{toggle(){}}}},
    pages:[], routeLinks:[], legacyPdcRoutes:{}, getHiddenStoriesRedirectRoute:()=>null, isFounderMode:()=>false, setFounderMode(){},
    closeNavMenu(){}, loadMapChallengeProgress(){}, applyLanguage(){}, updateRouteMeta(){}, renderRouteListing(){},
  });
  vm.runInContext(['normalizeRoute','goToRoute','resolveRequestedMapSubject'].map(read).join('\n'),context);
  context.link = { href:'https://mapkai.test/map?subject=04&lang=zh#details', dataset:{} };
  vm.runInContext('goToRoute("/map", false, link)',context);
  assert.deepEqual(calls, [['pushState','/map?lang=zh&subject=04#details']]);
  assert.equal(vm.runInContext('resolveRequestedMapSubject()',context), '04');
  assert.equal(vm.runInContext('currentLanguage',context), 'zh');
  vm.runInContext('goToRoute("/map", true)',context);
  assert.equal(calls.length, 1);
  location = new URL('https://mapkai.test/map?subject=unknown&lang=en');
  vm.runInContext('goToRoute("/map", true)',context);
  assert.deepEqual(calls.at(-1), ['replaceState','/map?lang=en']);
  assert.equal(vm.runInContext('resolveRequestedMapSubject()',context), '');
});

test('the first route renders only its relevant listing', () => {
  const calls = [];
  const render = name => () => calls.push(name);
  const c = vm.createContext({
    renderCategories:render('categories'), renderStories:render('stories'),
    renderConceptFables:render('fables'), renderField:render('field'),
    renderLearning:render('learning'), renderPassport:render('passport'),
    modulePassports:{path:{}},
  });
  vm.runInContext(read('renderRouteListing'), c);
  for (const route of ['/', '/explore', '/toolbox/pdc', '/map', '/concept-fables/0011-prerequisite-structure']) {
    c.renderRouteListing(route);
  }
  assert.deepEqual(calls, []);
  for (const route of ['/categories','/concept-fables','/learning/foundation']) c.renderRouteListing(route);
  assert.deepEqual(calls,['categories','fables','passport']);
});
