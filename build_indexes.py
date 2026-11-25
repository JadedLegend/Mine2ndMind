from pathlib import Path
import argparse
import html
import json
import re
import sys
from urllib.parse import quote

AREAS = [
    "Projects",
    "Skills & AI",
    "Writing & Worlds",
    "Music",
    "Ideas & Research",
    "Personal",
]

FM_RE = re.compile(r"^---\s*\n(.*?)\n---\s*\n", re.DOTALL)

def parse_frontmatter(text: str) -> dict:
    match = FM_RE.match(text)
    if not match:
        return {}
    data = {}
    lines = match.group(1).splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        i += 1
        if line.startswith((' ', '\t', '#')) or ':' not in line:
            continue
        k, v = line.split(':', 1)
        v = v.strip()
        if v in ('>', '>-', '>+', '|', '|-', '|+'):
            block = []
            while i < len(lines) and (not lines[i].strip() or lines[i].startswith((' ', '\t'))):
                block.append(lines[i].strip())
                i += 1
            data[k.strip()] = (' ' if v.startswith('>') else '\n').join(block).strip()
        elif v.startswith('"') and v.endswith('"'):
            try:
                data[k.strip()] = json.loads(v)
            except json.JSONDecodeError:
                data[k.strip()] = v[1:-1]
        elif v.startswith("'") and v.endswith("'"):
            data[k.strip()] = v[1:-1].replace("''", "'")
        else:
            data[k.strip()] = None if v in ('null', '~') else v
    return data


def table_cell(value):
    return html.escape(str(value), quote=False).replace('\\', '\\\\').replace('|', '\\|').replace('\n', '<br>').replace('\r', '')


def build_area_index(root: Path, area: str, check: bool = False):
    area_dir = root / area
    if not area_dir.exists():
        return False

    grouped = {}
    for md in sorted(area_dir.rglob("*.md")):
        if md.name == "_index.md":
            continue
        meta = parse_frontmatter(md.read_text(encoding="utf-8-sig"))
        project = meta.get("project", "none") or "none"
        status = meta.get("status") or "reference"
        summary = meta.get("summary") or "(no summary yet)"
        rel_path = md.relative_to(area_dir).as_posix()
        grouped.setdefault(project, []).append((status, md.stem, rel_path, summary))

    lines = [f"# {area} — Index\n"]
    for project in sorted(grouped.keys(), key=lambda x: (x == "none", x.lower())):
        heading = "General" if project == "none" else project
        lines.append(f"\n## {html.escape(str(heading)).replace(chr(10), ' ')}\n")
        lines.append("| Note | Status | Summary |")
        lines.append("|---|---|---|")
        for status, title, rel_path, summary in grouped[project]:
            label = table_cell(title).replace('[', '\\[').replace(']', '\\]').replace('`', '\\`')
            lines.append(f"| [{label}]({quote(rel_path, safe='/')}) | {table_cell(status)} | {table_cell(summary)} |")

    target = area_dir / '_index.md'
    rendered = '\n'.join(lines) + '\n'
    if target.exists() and target.read_text(encoding='utf-8-sig') == rendered:
        print(f"Current {area}/_index.md")
        return False
    if check:
        print(f"Stale {area}/_index.md")
        return True
    target.write_text(rendered, encoding='utf-8')
    print(f"Built {area}/_index.md ({sum(len(v) for v in grouped.values())} notes)")
    return True

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description='Refresh derived area indexes without modifying source notes.')
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument('--check', action='store_true', help='Report stale indexes without writing; exit 1 when stale.')
    args = parser.parse_args()
    try:
        changed = [build_area_index(args.root.resolve(), area, args.check) for area in AREAS]
    except (OSError, UnicodeError) as exc:
        print(str(exc), file=sys.stderr)
        raise SystemExit(2)
    raise SystemExit(1 if args.check and any(changed) else 0)
