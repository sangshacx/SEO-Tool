import csv
import tempfile
import unittest
from pathlib import Path
from engine import analyze


class EngineTest(unittest.TestCase):
    def run_rows(self, rows, source="gsc"):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "input.csv"
            with path.open("w", encoding="utf-8-sig", newline="") as file:
                csv.writer(file).writerows(rows)
            return analyze(path, source=source, site="example.com", period="test period")

    def test_gsc_dedupe_ctr_and_candidate(self):
        report = self.run_rows([
            ["Top queries", "Clicks", "Impressions", "Position"],
            ["Roller Chain", 5, 100, 8],
            [" roller chain ", 5, 100, 8],
            ["chain size", 1, 20, 25],
        ])
        self.assertEqual(report["valid_rows"], 2)
        self.assertEqual(report["duplicate_rows"], 1)
        self.assertEqual(report["opportunities"][0]["ctr"], .05)
        self.assertEqual(report["groups"][0]["word_frequency"][0], ("chain", 2))
        self.assertIsNone(report["records"][0]["search_volume"])
        self.assertEqual(report["actual_cost_usd"], 0)

    def test_markets_and_pages_not_collapsed(self):
        r = self.run_rows([["keyword", "country", "page"], ["chain", "US", "/A"],
                           ["chain", "US", "/a"], ["chain", "GB", "/a"]])
        self.assertEqual(len(r["groups"]), 2)
        self.assertEqual(r["valid_rows"], 3)

    def test_missing_invalid_and_zero(self):
        r = self.run_rows([["keyword", "clicks", "impressions", "position"],
                           ["chain", 0, 0, "NaN"], ["", 1, 1, 1]])
        self.assertIsNone(r["records"][0]["ctr"])
        self.assertIsNone(r["records"][0]["position"])
        self.assertEqual(r["invalid_rows"], 1)
        self.assertEqual(r["warnings"]["position_invalid"], 1)

    def test_no_gsc_inference_for_other_source(self):
        r = self.run_rows([["Keyword", "Search Volume", "Position", "Impressions"],
                           ["chain", 1200, 8, 500]], "dataforseo")
        self.assertEqual(r["records"][0]["search_volume"], 1200)
        self.assertEqual(r["opportunities"], [])
        self.assertIsNone(r["records"][0]["ctr"])

    def test_chinese_header(self):
        r = self.run_rows([["关键词", "点击次数", "展示次数", "平均排名"],
                           ["链条", 2, 200, 9]])
        self.assertEqual(r["opportunities"][0]["keyword"], "链条")

    def test_invalid_header(self):
        with self.assertRaises(ValueError):
            self.run_rows([["wrong"], ["chain"]])


if __name__ == "__main__":
    unittest.main()
