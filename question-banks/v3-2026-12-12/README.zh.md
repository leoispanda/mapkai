# MapKAI 双语题库 v3

2026 年 12 月 12 日。按 [MapKAI 命题原则](https://github.com/leoispanda/mapkai/blob/e6bba0ab2486ee4347aeca8be22d18a0e886633f/docs/mapkai-question-bank-principles.zh.md) 新编，供编辑审阅和试答。

| 题库 | 数量 | 本轮用途 |
| --- | ---: | --- |
| Explore | 20 | 8 道调查线索题、12 道任务选择题。每题四项，允许跳过。记录本轮选择及其可选机会 |
| Map | 132 | 11 个领域各 12 道，每题三选一。用题干给定条件完成计算、比较、判断证据或应用概念 |

[直接打开离线试答页](tryout.html)。可切换中英文和 Map 学科，作答保存在当前页面。Map 作答后可看本题解析。Explore 完成后分开显示调查与任务结果。

## 阅读与接入

- [Explore 双语题目](explore-20.zh-en.md) · [逐选项映射和理由](editorial-explore.json) · [导入数据](explore-20.json)
- [Map 双语题目](map-132.zh-en.md) · [双语答案与解析](map-132-answers.zh-en.md) · [逐题编辑记录](editorial-knowledge.json) · [导入数据](map-132.json)
- [命题蓝图](blueprint.zh.md) · [编辑复核](review/quality-review.zh.md) · [完整机器核查](review/metrics.json) · [版本和哈希](manifest.json)

## 这一版的变化

- Explore 从包裹认领、字幕、夜间练习室等具体情境入手。要判断的是自己想查什么或愿意做哪一项。每个方向在调查题有 2–3 次机会，在任务题有 4–5 次机会。全部题合计，同一个方向在任一字母位置最多出现两次。
- Map 增加了公告例外、课堂测量、历史材料、数据关联、工程公差、服务覆盖等操作。例如看到三家媒体报道同一个数字，先沿引用关系查究竟发生了几次独立清点。解析把这次判断用到的证据和可迁移的方法说清楚。
- 后续可用 [本轮试答记录单](review/tryout-notes.zh.md) 收集反馈。当前已做编辑与机械核查，尚未真人试答。

## 版本边界

正式站的默认题库采用本目录的 132 道知识题和 20 道探索题，476 个选项有稳定 ID。地图挑战按题库版本保存首答，可通过页面上的旧版入口继续原有进度。Explore 答题使用页面内存。本批的 sourceId 使用本题 ID，表示没有对应的旧版本前身。难度属于编辑估计。数值、日期、相对路径或其他有教学意义的顺序标在编辑记录里。

在完整项目根目录运行 `python3 question-banks/v3-2026-12-12/assemble.py` 可以重建。生成器读取本目录作者原稿，并以项目保留的 v1 参考和 v2 候选作重复比对。可单独分发 [离线试答页](tryout.html) 或双语题目文档。
