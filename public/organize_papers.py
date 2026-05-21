#!/usr/bin/env python3
"""
论文整理脚本
扫描 public/paper 文件夹下的所有 PDF 文件，按顺序重命名为 P001.pdf, P002.pdf...
并提取每篇论文的标题，生成 papers.json 索引文件。
"""

from __future__ import annotations
import os
import sys
import json
import re
from pathlib import Path
from typing import Optional

# 尝试导入 PyMuPDF (fitz)
try:
    import fitz  # PyMuPDF
except ImportError:
    print("错误：需要安装 PyMuPDF 库")
    print("请运行：pip install PyMuPDF")
    sys.exit(1)


def extract_metadata_title(doc: fitz.Document) -> Optional[str]:
    """从 PDF metadata 中提取标题"""
    metadata = doc.metadata
    if metadata and metadata.get("title"):
        title = metadata.get("title", "").strip()
        if title and len(title) > 5:  # 过滤太短的无效标题
            return clean_title(title)
    return None


def clean_title(title: str) -> str:
    """清理标题，去除多余空白和换行"""
    # 替换多个空白为单个空格
    title = re.sub(r'\s+', ' ', title)
    # 去除首尾空白
    title = title.strip()
    # 去除可能的 PDF 残留标记
    title = re.sub(r'^\s*-\s*', '', title)
    return title


def filter_non_title_content(text: str) -> str:
    """过滤掉作者、单位、arXiv 编号、邮箱等非标题内容"""
    lines = text.split('\n')
    filtered_lines = []

    for line in lines:
        line = line.strip()
        if not line:
            continue

        # 跳过包含典型非标题内容的行
        skip_patterns = [
            r'@.*\.',                    # 邮箱
            r'\barXiv\b',                 # arXiv 标识
            r'^\d{4}\.\d{4,5}',          # arXiv 编号格式
            r'\bCornell\b',               # 大学/机构名
            r'\bUniversity\b',
            r'\bInstitute\b',
            r'\bLaboratory\b',
            r'\bDepartment\b',
            r'\bSchool\b',
            r'^\d{1,2},\s*\d{4}$',       # 日期
            r'^\*\*\s*Authors?\s*\*\*',  # 作者标记
            r'^Authors?:',
            r'^\([^)]*\)\s*$',           # 括号内的内容
            r'^\{.*\}$',                 # 花括号内容
            r'^Corresponding',           # 通讯作者
            r'^Equal contribution',      # 同等贡献
        ]

        skip = False
        for pattern in skip_patterns:
            if re.search(pattern, line, re.IGNORECASE):
                skip = True
                break

        if not skip and len(line) > 3:  # 跳过太短的行
            filtered_lines.append(line)

    return '\n'.join(filtered_lines)


def extract_text_title(doc: fitz.Document) -> Optional[str]:
    """从 PDF 第一页文本中提取标题"""
    if len(doc) == 0:
        return None

    page = doc[0]
    text = page.get_text()

    # 尝试按 Abstract/摘要 分割，取之前的部分
    abstract_patterns = [
        r'\bAbstract\b',
        r'\bABSTRACT\b',
        r'摘要',
        r'\bKeywords\b',
        r'\bKEYWORDS\b',
        r'关键词',
        r'\bI\.?\s*INTRODUCTION\b',
        r'\b1\s+INTRODUCTION\b',
        r'^\d+\s+Introduction',
    ]

    title_text = text
    for pattern in abstract_patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            title_text = text[:match.start()]
            break

    # 清理和过滤
    title_text = filter_non_title_content(title_text)

    # 提取最可能的标题行（通常是第一行或前几行）
    lines = [l.strip() for l in title_text.split('\n') if l.strip()]

    if not lines:
        return None

    # 优先取第一行作为标题
    title = lines[0]

    # 如果第一行太短，尝试合并前几行
    if len(title) < 10 and len(lines) > 1:
        # 尝试找到最长的有意义的行
        best_line = title
        for line in lines[:5]:  # 检查前 5 行
            if len(line) > len(best_line) and len(line) > 10:
                best_line = line
        title = best_line

    return clean_title(title) if title else None


def extract_paper_title(pdf_path: str) -> Optional[str]:
    """提取 PDF 论文的标题"""
    try:
        doc = fitz.open(pdf_path)

        # 优先尝试 metadata
        meta_title = extract_metadata_title(doc)
        if meta_title:
            doc.close()
            return meta_title

        # 尝试从文本提取
        text_title = extract_text_title(doc)
        doc.close()

        if text_title and len(text_title) > 5:
            return text_title

    except Exception as e:
        print(f"  警告：提取标题失败 - {e}")

    return None


def get_pdf_files(directory: str) -> list:
    """获取目录下所有 PDF 文件，按文件名排序"""
    pdf_files = []
    for f in os.listdir(directory):
        if f.lower().endswith('.pdf'):
            pdf_files.append(f)

    # 按文件名排序
    pdf_files.sort()
    return pdf_files


def generate_temp_name(index: int) -> str:
    """生成临时文件名"""
    return f"_temp_{index:04d}.pdf"


def organize_papers(paper_dir: str) -> list:
    """整理论文文件并返回论文信息列表"""
    print(f"扫描目录：{paper_dir}")

    pdf_files = get_pdf_files(paper_dir)

    if not pdf_files:
        print("警告：未找到 PDF 文件")
        return []

    print(f"找到 {len(pdf_files)} 个 PDF 文件")

    # 第一步：所有文件先重命名为临时名称，避免冲突
    print("\n步骤 1: 重命名为临时文件...")
    temp_mapping = {}  # temp_name -> original_name

    for i, original_name in enumerate(pdf_files):
        temp_name = generate_temp_name(i)
        original_path = os.path.join(paper_dir, original_name)
        temp_path = os.path.join(paper_dir, temp_name)

        if original_name != temp_name:
            os.rename(original_path, temp_path)
            temp_mapping[temp_name] = original_name
            print(f"  {original_name} -> {temp_name}")
        else:
            temp_mapping[temp_name] = original_name

    # 第二步：从临时文件重命名为 P001.pdf 格式，并提取标题
    print("\n步骤 2: 重命名为正式名称并提取标题...")
    papers = []

    sorted_temp_files = sorted(temp_mapping.keys())

    for i, temp_name in enumerate(sorted_temp_files):
        new_name = f"P{i+1:03d}.pdf"
        temp_path = os.path.join(paper_dir, temp_name)
        new_path = os.path.join(paper_dir, new_name)

        # 重命名
        os.rename(temp_path, new_path)

        # 提取标题
        print(f"  处理：{new_name}")
        title = extract_paper_title(new_path)

        if title:
            print(f"    标题：{title}")
        else:
            # 如果无法提取标题，使用原始文件名（不含扩展名）
            original_name = temp_mapping[temp_name]
            title = os.path.splitext(original_name)[0]
            print(f"    警告：无法提取标题，使用：{title}")

        papers.append({
            "id": new_name.replace(".pdf", ""),
            "file": new_name,
            "title": title
        })

    return papers


def save_json(papers: list, output_path: str):
    """保存论文信息到 JSON 文件"""
    with open(output_path, 'w', encoding='utf-8') as f:
        json.dump(papers, f, ensure_ascii=False, indent=2)
    print(f"\n已保存论文索引到：{output_path}")


def main():
    # 获取脚本所在目录
    script_dir = os.path.dirname(os.path.abspath(__file__))
    paper_dir = script_dir
    output_json = os.path.join(paper_dir, "papers.json")

    print("=" * 60)
    print("DeepfakePaperScout - 论文整理工具")
    print("=" * 60)

    # 整理论文
    papers = organize_papers(paper_dir)

    if papers:
        # 保存 JSON
        save_json(papers, output_json)

        print("\n" + "=" * 60)
        print(f"整理完成！共处理 {len(papers)} 篇论文")
        print("=" * 60)

        # 打印摘要
        print("\n论文列表:")
        for p in papers:
            print(f"  {p['id']}: {p['title'][:60]}{'...' if len(p['title']) > 60 else ''}")
    else:
        print("\n没有论文文件需要整理")


if __name__ == "__main__":
    main()
