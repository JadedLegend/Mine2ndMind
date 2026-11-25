from contextlib import redirect_stdout
import importlib.util
import io
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location('build_indexes', ROOT / 'build_indexes.py')
builder = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(builder)


class IndexTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        (self.root/'Projects').mkdir()

    def build(self):
        with redirect_stdout(io.StringIO()): builder.build_area_index(self.root,'Projects')
        return (self.root/'Projects/_index.md').read_text(encoding='utf-8')

    def test_file_targets_are_encoded_and_table_cells_preserve_content(self):
        p=self.root/'Projects/An idea (v2) #1.md'
        source='---\nstatus: proposed\nsummary: "A | B"\n---\n\nThe original wording.\n'
        p.write_text(source,encoding='utf-8')
        rendered=self.build()
        self.assertIn('An%20idea%20%28v2%29%20%231.md',rendered)
        self.assertIn('A \\| B',rendered)
        self.assertEqual(p.read_text(encoding='utf-8'),source)

    def test_folded_summary_and_quoted_scalars_are_read(self):
        meta=builder.parse_frontmatter('---\nproject: "A \\"quoted\\" project"\nsummary: >-\n  First thought.\n  Second thought.\nstatus: proposed\n---\n')
        self.assertEqual(meta['summary'],'First thought. Second thought.')
        self.assertEqual(meta['project'],'A "quoted" project')

    def test_check_reports_staleness_without_writing(self):
        (self.root/'Projects/Note.md').write_text('A source.',encoding='utf-8')
        result=subprocess.run([sys.executable,str(ROOT/'build_indexes.py'),'--root',str(self.root),'--check'],cwd=self.root,capture_output=True,text=True)
        self.assertEqual(result.returncode,1,result.stderr)
        self.assertFalse((self.root/'Projects/_index.md').exists())

    def test_root_works_from_another_project_and_check_then_passes(self):
        (self.root/'Projects/Note.md').write_text('A source.',encoding='utf-8')
        with tempfile.TemporaryDirectory() as other:
            result=subprocess.run([sys.executable,str(ROOT/'build_indexes.py'),'--root',str(self.root)],cwd=other,capture_output=True,text=True)
            self.assertEqual(result.returncode,0,result.stderr)
        self.assertTrue((self.root/'Projects/_index.md').exists())
        check=subprocess.run([sys.executable,str(ROOT/'build_indexes.py'),'--root',str(self.root),'--check'],capture_output=True,text=True)
        self.assertEqual(check.returncode,0,check.stderr)

    def test_missing_area_is_not_recreated(self):
        with redirect_stdout(io.StringIO()): builder.build_area_index(self.root,'Personal')
        self.assertFalse((self.root/'Personal').exists())

    def test_unchanged_index_is_not_rewritten(self):
        (self.root/'Projects/Note.md').write_text('A source.',encoding='utf-8')
        self.build();p=self.root/'Projects/_index.md';stamp=p.stat().st_mtime_ns
        self.build()
        self.assertEqual(p.stat().st_mtime_ns,stamp)


if __name__=='__main__': unittest.main()
