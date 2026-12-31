import gzip
import importlib.util
import json
import subprocess
import tempfile
import unittest
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("check_year_view_publish", ROOT / "scripts" / "check_year_view_publish.py")
checker = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(checker)
FIXTURE = ROOT / "tests" / "fixtures" / "year_view_export_2027-01-05.json.gz"


class FileSafetyTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        with gzip.open(FIXTURE, "rt") as f:
            data = json.load(f)
        for d in checker.SITE_DIRS:
            (self.root / d).mkdir(parents=True)
            for park, value in data.items():
                (self.root / d / (park + ".json")).write_text(json.dumps(value, separators=(",", ":")))
        self.git("init", "-q", "-b", "master")
        self.git("config", "user.name", "test")
        self.git("config", "user.email", "test@example.com")
        self.git("add", "-A")
        self.git("commit", "-qm", "base")
        self.base = self.git("rev-parse", "HEAD")
        self.path = self.root / "theme-park-crowd-report/year-view-data/MK.json"

    def git(self, *args):
        return subprocess.run(
            ["git", "-C", str(self.root), *args], check=True, capture_output=True, text=True
        ).stdout.strip()

    def assert_refused(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "change")
        head = self.git("rev-parse", "HEAD")
        self.assertTrue(checker.check_diff(self.root, self.base, head), "diff check accepted bad file")
        self.assertTrue(checker.check_data(self.root, date(2027, 1, 5)), "data check accepted bad file")

    def test_accepts_regular_files_at_limit(self):
        size = self.path.stat().st_size
        padded = self.path.read_bytes() + b" " * (64 * 1024 - size)
        self.path.write_bytes(padded)
        (self.root / "year-view-data/MK.json").write_bytes(padded)
        self.git("add", "-A")
        self.git("commit", "-qm", "at limit")
        self.assertEqual(checker.check_diff(self.root, self.base, self.git("rev-parse", "HEAD")), [])
        self.assertEqual(checker.check_data(self.root, date(2027, 1, 5)), [])

    def test_refuses_oversize_file(self):
        padded = self.path.read_bytes() + b" " * (5 * 1024 * 1024)
        self.path.write_bytes(padded)
        (self.root / "year-view-data/MK.json").write_bytes(padded)
        self.assert_refused()

    def test_refuses_executable_bit(self):
        self.path.chmod(0o755)
        self.assert_refused()

    def test_refuses_symlink(self):
        self.path.unlink()
        self.path.symlink_to("../../year-view-data/MK.json")
        self.assert_refused()

    def test_refuses_symlinked_directory(self):
        directory = self.root / "year-view-data"
        directory.rename(self.root / "saved-data")
        directory.symlink_to("saved-data", target_is_directory=True)
        self.assertTrue(checker.check_data(self.root, date(2027, 1, 5)))


if __name__ == "__main__":
    unittest.main()
