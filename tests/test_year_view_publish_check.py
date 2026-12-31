import copy
import gzip
import importlib.util
import json
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("check_year_view_publish", ROOT / "scripts" / "check_year_view_publish.py")
checker = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(checker)

# Output of tpcr scripts/export_year_view_data.py for Tuesday 2027-01-05,
# using real WTI copied from the Mac Mini snapshot of 2026-12-30
# (sha256 07b980b2c9dfb07084c6b052e1193abe0a7150ac5e478e2a5c2708a9ceca4e79).
# Ride peak values in this export came from synthetic forecast input.
FIXTURE = ROOT / "tests" / "fixtures" / "year_view_export_2027-01-05.json.gz"


class RealExporterWeekTest(unittest.TestCase):
    def setUp(self):
        with gzip.open(FIXTURE, "rt") as f:
            self.data = json.load(f)
        self.day = date(2027, 1, 5)

    def check(self, data):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for d in checker.SITE_DIRS:
                (root / d).mkdir(parents=True)
                for park, value in data.items():
                    (root / d / (park + ".json")).write_text(json.dumps(value, separators=(",", ":")))
            return checker.check_data(root, self.day)

    def test_accepts_current_week_starting_before_tuesday(self):
        self.assertIn("2027-01-04", self.data["MK"]["headliner_peaks"])
        self.assertEqual(self.check(self.data), [])

    def test_accepts_current_week_on_wednesday(self):
        day = self.day + timedelta(days=1)
        for park, original in self.data.items():
            data = copy.deepcopy(original)
            data["generated"] = day.isoformat()
            data["days"] = data["days"][1:] + [{"date": (day + timedelta(days=380)).isoformat(), "wti": 10.0}]
            self.assertEqual(checker.check_park(park, data, day), [])

    def test_refuses_weeks_the_exporter_does_not_write(self):
        for week in ["2026-12-28", "2027-01-05", "2027-01-06", "2027-W02-1", "2028-01-24"]:
            with self.subTest(week=week):
                data = copy.deepcopy(self.data)
                rides = next(iter(data["MK"]["headliner_peaks"].values()))
                data["MK"]["headliner_peaks"] = {week: rides}
                errors = self.check(data)
                self.assertTrue(any("outside the forecast window" in e for e in errors), errors)

    def test_refuses_previous_monday_when_current_week_has_too_few_days(self):
        day = date(2027, 1, 7)
        data = copy.deepcopy(self.data["MK"])
        data["generated"] = day.isoformat()
        data["days"] = [{"date": (day + timedelta(days=i)).isoformat(), "wti": 10.0} for i in range(381)]
        errors = checker.check_park("MK", data, day)
        self.assertTrue(any("2027-01-04 outside the forecast window" in e for e in errors), errors)


if __name__ == "__main__":
    unittest.main()
