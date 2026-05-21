# DeepfakePaperScout - 开发指南

## 项目概述

DeepfakePaperScout 是一个面向计算机视觉硕士生的本地论文库检索与相关性整理 Agent MVP。

**长期目标**：帮助用户从本地论文库中快速找到与研究问题相关的论文，并输出相关性判断、综述分类、可支撑观点和导出结果。

**当前阶段**：
- 数据来源：`public/paper/papers.json`
- 检索范围：仅基于 `title` 字段做关键词匹配
- 核心流程：搜索页输入条件 → 读取 papers.json → 基于 title 检索 → 结果页展示 → Tab 筛选 → 查看详情 → 导出 Excel

**后续可扩展**：大模型相关性判断、自动分类、自动生成推荐理由、PDF 内容解析。

---

## 不可破坏功能

- [ ] 搜索页输入和跳转正常
- [ ] 不填关键词会提示错误
- [ ] 结果页能展示论文列表
- [ ] Tab 筛选（全部 / 强相关 / 扩展阅读）正常
- [ ] 详情弹窗正常
- [ ] Excel 导出正常
- [ ] 无匹配或接口失败时必须回退 mockPapers
- [ ] 页面不能显示 0 篇论文的空结果状态
- [ ] 页面不能无限 loading

---

## 数据源规则

**当前数据来源**：`public/paper/papers.json`

```json
[
  {
    "id": "P001",
    "file": "P001.pdf",
    "title": "Spatial-Frequency Collaborative Learning for Deepfake Detection"
  }
]
```

**规则**：
- 当前阶段只读取 `public/paper/papers.json`
- PDF 链接格式：`/paper/{file}`
- `arxivLink` 字段复用为 PDF 路径
- 当前阶段检索仅基于 `title` 字段
- 不从 PDF 文件名推断标题
- 不解析 PDF 正文
- 不请求外部网站
- 不显示 "arXiv" 相关数据来源文案

**数据来源文案**：
- 本地检索成功：`数据来源：本地 PDF 论文库`
- 回退 mock 数据：`数据来源：本地模拟数据`

---

## Fallback 规则

触发条件（满足任意一项）：
- `papers.json` 不存在、为空、格式错误
- 无匹配结果
- PDF 文件缺失
- API 报错

Fallback 行为：
- 使用 `data/mockPapers.ts`
- 显示 "数据来源：本地模拟数据"
- 不显示 0 篇论文

---

## 开发约束

- 每次只做一个明确任务
- 不要重构无关代码
- 不要删除已有功能
- 不要随意移动或重命名文件
- 不要修改 `package.json`，除非任务明确要求
- 不要引入新 UI 框架
- 如已有实现则跳过，不要重复生成
- 修复错误优先最小修改

---

## 项目结构

```
app/
├── page.tsx                          # 搜索页
├── results/page.tsx                  # 结果页
└── api/local-papers/search/route.ts  # 本地检索 API

components/
├── Navbar.tsx
├── SearchForm.tsx
├── ResultSummary.tsx
├── PaperCard.tsx
├── PaperDetailModal.tsx
└── ExportButton.tsx

data/
└── mockPapers.ts                     # 兜底数据

types/
└── paper.ts                          # Paper 类型

lib/
├── storage.ts
├── exportExcel.ts
└── localPapers.ts

public/
└── paper/
    ├── papers.json
    └── *.pdf
```

---

## 验收方式

每次开发完成后执行：
```bash
npm run dev
npm run build
```

检查清单：
- [ ] 搜索页正常
- [ ] 结果页正常
- [ ] 本地 papers.json 检索正常
- [ ] 无匹配时回退 mockPapers
- [ ] Tab 筛选正常
- [ ] 详情弹窗正常
- [ ] Excel 导出正常
- [ ] 没有 arXiv 相关展示
- [ ] 没有 TypeScript 报错
