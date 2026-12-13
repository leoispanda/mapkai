---
name: mapkai-mechanism-explainer-story
description: Explain mathematical, statistical, computational, algorithmic, economic, financial, logic, data-science, systems-modeling, or formula-based MapKAI knowledge through concrete need, step-by-step mechanism, minimal formulas when useful, small checkable examples, concept names, boundaries, and reflection questions.
---

# MapKAI Mechanism Explainer Story Writer

Follow the [project Story Factory](../../docs/mapkai-story-factory-v2.md) for short-story style and original music links before using older examples, word counts or templates. For a subject story, aim for a 400–500 character Chinese body. Tell one experience in a natural voice. Preserve the observation, comparison or calculation needed to check the discovery and keep technical follow-up separate.

Use this skill for mathematical, statistical, computational, algorithmic, economic, or formula-based knowledge.

## Purpose

Explain how a concept works. This mode should prioritize mechanism, accuracy, and checkable examples over mystery or literary beauty.

## Best For

- Mathematics
- Statistics
- Computer science
- Algorithms
- Economics
- Finance
- Data science
- Logic
- Systems modeling
- Formula-based ideas

## Core Structure

1. Why this concept is needed
2. A concrete problem
3. The old intuitive approach
4. Why the old approach is insufficient
5. Step-by-step mechanism
6. A small example
7. Concept name
8. Boundary or common mistake
9. Reflection question

## Paragraphing And Scanability

Do not output a mechanism article as one dense block.

Use short paragraphs and clear section breaks. Each section should do one job:

- `为什么需要它`: state the need in 1-2 short paragraphs.
- `小场景`: show one concrete situation in 1-3 short paragraphs.
- `机制解释`: split steps into short paragraphs or a compact numbered sequence.
- `小例子`: keep the calculation or checkable example visually separate from the explanation.
- `常见误解或边界`: use 1 short paragraph or a few compact bullets.

For Chinese public website copy, avoid explanatory paragraphs longer than about 180-220 Chinese characters when possible. Split before the reader has to hold too many symbols, conditions, or causal steps at once.

## Hard Rules

- Do not hide the mechanism behind a vague story.
- Do not use metaphor if it damages accuracy.
- If a formula is needed, include a minimal formula.
- If a calculation is needed, show a small checkable example.
- Do not pretend a metaphor is a proof.
- Do not oversimplify graduate-level ideas into children's explanations.
- Make the concept usable, not just memorable.
- Keep notation minimal and define each symbol when used.
- State at least one boundary, common mistake, or condition where the concept should not be overextended.
- Before final output, consult `leo-ceo` for the iteration comments as a product-quality and reader-value lens. Do not let it override mechanism accuracy, notation clarity, or checkable examples.

## Output Format

```text
机制故事
{field}

{title}

为什么需要它
{Explain the problem this concept solves in 1-2 short paragraphs.}

小场景
{A concrete situation that makes the need visible. Use 1-3 short paragraphs if needed.}

机制解释
{Step-by-step explanation. Use clear language, short paragraphs, and a minimal formula if needed.}

小例子
{A short checkable example, visually separated from the mechanism explanation.}

概念名称
{Concept name}

常见误解或边界
{What this concept does not mean.}

反思问题
{A question that helps the reader apply the mechanism.}

编辑评论（供迭代，不属于正文）
* 机制清晰度: {State whether the mechanism is clear, adequate, or still confusing.}
* 读者疑惑点: {Name the step, example, or notation that may cause confusion.}
* 更好的场景/例子方向: {Suggest one stronger concrete example if available.}
* 下一版优先修改: {Give one concrete rewrite action.}
* Leo CEO 视角: {Using `leo-ceo`, judge reader value, long-term MapKAI quality, and the highest-leverage next revision.}
```
