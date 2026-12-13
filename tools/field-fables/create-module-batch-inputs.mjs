import fs from "node:fs";
import path from "node:path";
import { readRelease } from "./story-music.mjs";

const args = process.argv.slice(2);
const ref = args[0] === "--base" ? args.splice(0, 2)[1] : "origin/main";
const [outputName, ...ids] = args;
if (!ref || !outputName || path.basename(outputName) !== outputName || !ids.length || new Set(ids).size !== ids.length) {
  throw new Error("Usage: node create-module-batch-inputs.mjs [--base <release-commit>] <output-name> <story-id...>");
}

const root = path.resolve(import.meta.dirname, "../..");
const { commit, stories } = readRelease(ref);
const articles = ids.map((id) => {
  const row = stories.get(id);
  if (!row) throw new Error(`Unknown story id in ${commit}: ${id}`);
  // Keep the batch schema. The browser bundle also includes duplicate display strings.
  const { storyBody, storyBodyZh, explanation, explanationZh, collection, ...article } = row.article;
  return article;
});

const payload = {
  purpose: "MapKAI full Module upgrade batch",
  editorialStandard: "MapKAI Story Factory V2.0 (docs/mapkai-story-factory-v2.md)",
  sourceCommit: commit,
  musicByStory: Object.fromEntries(ids.map(id => [id, stories.get(id).music])),
  musicReview: "改写前逐首核对链接中的完整原词，记下与原文共享的场景、关键意象和知识点。保留主题曲的情节呼应、相关歌曲的共同原理和已有 MV。英文及每轮审改后复核。资料不足标待核。原来无曲则留空。保留原故事 ID、原录音、角色和路由。配乐清单和核对记录只供编辑使用，不进正文或盲读材料。",
  writer: "Ordinary ChatGPT with Extra High reasoning. Produce compact but developed public-facing articles; do not expose editorial reasoning in article fields.",
  nonNegotiableProcess: [
    "Before drafting, state why the discovery is worth a reader's time, which other situation it can illuminate, and what boundary keeps it accurate.",
    "Choose an appropriate creative form and draft the story with its own pacing.",
    "Complete a separate Story Round: ask and answer ‘故事性是否达到了？’, then return a complete revised story.",
    "Complete a separate Logic and Structure Round: ask and answer ‘逻辑和结构没问题了吗？’, test the strongest alternate explanation, then return a complete revised story.",
    "Leave the final release decision to the editorial review. A real or independent simulated reader gets the title and story before the concept brief, answers in their own words, and responds to a transfer task in a new setting. Use the existing professional PDC reviews and rewrites to recheck factual and reader issues.",
    "Use real, citable primary or authoritative scholarly sources. Never invent a citation, author, DOI, URL, or source claim."
  ],
  outputRequirements: {
    language: "Chinese article and faithful, idiomatic English in separate outputs. Let the two versions use natural paragraph breaks. Keep facts, intent and boundaries aligned.",
    story: "中文正文约 400–500 字，按内容调整。像给朋友讲一件亲身经历的事，优先试第一人称，史实不虚构。给人继续听的理由，简介别泄底。用自然对话、动作和代价带出一个发现。读顺因果，少讲一遍已经懂的事，别逐句断行。自然收住，简短知识说明另写。避免相邻故事套用同一开头和结局。",
    module: "Provide a brief intro, the relevant boundary and verifiable references. Use diagram steps with matching notes, mapping and a closing question when they help readers.",
    tone: "Concrete, warm, serious and readable. Let scenes, evidence or choices carry the discovery. Use technical language where it helps and explain it where needed."
  },
  articles
};

const outputDir = path.join(root, "review", "module-batches");
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, `${outputName}.json`), `${JSON.stringify(payload, null, 2)}\n`);
console.log(`Prepared ${ids.length} stories from ${commit}. Check the source release and lyrics before drafting.`);
