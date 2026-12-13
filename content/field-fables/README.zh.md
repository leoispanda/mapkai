# MapKAI 正式小学科知识寓言工程

新作和实质重写执行 [MapKAI Story Factory V2.0](../../docs/mapkai-story-factory-v2.md)。知识价值、独立读者反馈和知识迁移与专业 PDC 审查共同支持发布决定。

## 目标

- 覆盖 MapKAI 当前公开的 80 个正式小学科。
- 每个小学科现有 3 个知识点名额。规划或复审时先写出对应的常见本科课程，依据教材或大纲选代表题，并标明现有文章、待补核心题及延伸篇。一个小学科可能涵盖多门课，选题时写清采用的课程范围。[课程选题标准](../../skills/mapkai-article-production-pipeline/references/reader-first-standard.md#怎样选每门课的代表题)
- 每个概念创作一篇中文寓言和一篇严格对应的英文版本，共 240 组双语文章。
- 文章通过审核后，放入对应的正式小学科页面。

## 公开文章结构

每篇文章只显示以下结构，不增加其他解释模块：

1. 学科
2. 标题
3. 寓言故事
4. 揭示的概念
5. 概念解释

图解、映射、边界及反思题可作为读者需要的补充。编辑评论、PDC 审稿内容和盲读记录保留在内部。

## 写作要求

- 按知识和读者选择叙事形式。观察、经历、历史、思想实验、探索、开放式故事、寓言和问题解决案例都可采用。
- 概念名可以在正文中的自然语境出现，解释应让目标读者跟得上。
- 有行动、冲突或转折时，从人物处境和现场证据写起。观察型作品可以靠新细节、不同视角或开放问题推进。
- 按作品选择收束方式。图解、反思题和映射视阅读需要添加。
- 面向好奇的成年人和高阶学生，清晰但不幼稚，研究生读者仍能看见准确的知识结构。
- 中文正文约 400–500 字，优先尝试第一人称的自然讲述。篇幅只作提示，英文按自己的节奏分段，保留事件、发现、事实和论证边界。参照[两篇短稿](../../skills/mapkai-article-production-pipeline/references/short-stories.zh.md)。
- 改写执行[原曲核对](../../docs/mapkai-story-factory-v2.md#改写时保留原曲)。按发布版本查原文和歌词，对照主题曲、全部相关歌曲及已有 MV。保留故事 ID、知识点、路由、原录音和关联类型。
- 分别通读中英文，检查节奏、语气和自然表达。概念解释应简明，并交代必要的理论边界。
- 正文避免“这说明”“真正重要的是”“他终于明白”等总结句，也避免为了文学感制造金句。

## 批次

- 共 16 批，每批 5 个正式小学科、15 组双语文章。
- `topic-plan.tsv` 是唯一选题总表。
- `batches/batch-XXX.json` 保存通过审核的文章。
- `progress.json` 是唯一续跑记录；恢复任务时先读取它，再从首个未完成批次继续。

## 单篇数据字段

```json
{
  "id": "0011-prerequisite-structure",
  "batchId": "batch-001",
  "categoryCode": "00",
  "fieldCode": "0011",
  "fieldTitle": "Basic programmes and qualifications",
  "fieldTitleZh": "基础课程与资格",
  "title": "English title",
  "titleZh": "中文标题",
  "summary": "One-sentence English teaser",
  "summaryZh": "一句中文简介",
  "storyParagraphs": ["English story paragraph 1", "English story paragraph 2"],
  "storyParagraphsZh": ["中文故事第 1 段", "中文故事第 2 段"],
  "conceptName": "Concept name",
  "conceptNameZh": "概念名称",
  "explanationParagraphs": ["English concept explanation"],
  "explanationParagraphsZh": ["中文概念解释"],
  "mode": "concept-fable",
  "status": "approved",
  "qualityGate": {
    "reviewRounds": 3,
    "rewriteRounds": 2,
    "openCritical": 0,
    "openMajor": 0
  }
}
```

## 审核门槛

- 每篇完成 3 轮压缩 PDC 审核和至少 2 次 Rewrite Modify。
- 另行保存独立读者的未提示复述、阅读反馈和新场景迁移答案。证据不足时标为待独立读者审核。
- 批量审核只在内部记录问题状态，不把审稿过程写进网站。
- 检查故事独立性、概念准确性、反转是否成立、抽象雾气、AI 模板感、双语对应、移动端段落长度和公开发布风险。
- 医学、药学、法律、安全等高风险内容必须保持教育性，不给个人诊断、治疗或法律建议；涉及可变或高风险事实时使用权威来源复核。
- 先处理实质性知识错误和 Critical/Major 问题。新稿完成 V2.0 发布决定后，才将 `status` 标为 `approved` 并放入待发布文章数据包。
