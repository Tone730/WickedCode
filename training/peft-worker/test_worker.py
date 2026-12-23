"""Dependency-free protocol and input validation tests."""
import importlib.util
import json
import pathlib
import tempfile
import unittest

MODULE = pathlib.Path(__file__).with_name("worker.py")
SPEC = importlib.util.spec_from_file_location("wicked_peft_worker", MODULE)
WORKER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(WORKER)


class WorkerValidationTests(unittest.TestCase):
    def example(self, index):
        return {
            "id": f"example-{index}",
            "prompt": f"Explain a safe programming concept number {index}.",
            "expected": f"Use a clear, testable explanation for concept {index}.",
            "qualityScore": 0.95,
            "source": "approved-synthetic",
        }

    def test_rejects_short_dataset(self):
        with self.assertRaises(ValueError):
            WORKER.validate_examples([self.example(i) for i in range(19)])

    def test_accepts_approved_synthetic_examples(self):
        rows = WORKER.validate_examples([self.example(i) for i in range(20)])
        self.assertEqual(len(rows), 20)

    def test_rejects_low_quality_examples(self):
        rows = [self.example(i) for i in range(20)]
        rows[0]["qualityScore"] = 0.84
        with self.assertRaises(ValueError):
            WORKER.validate_examples(rows)

    def test_rejects_unconsented_contribution(self):
        rows = [self.example(i) for i in range(20)]
        rows[0].update(source="user-contributed-consented", consented=False)
        with self.assertRaises(ValueError):
            WORKER.validate_examples(rows)

    def test_rejects_raw_user_content(self):
        rows = [self.example(i) for i in range(20)]
        rows[0].update(source="raw-user-content")
        with self.assertRaises(ValueError):
            WORKER.validate_examples(rows)

    def test_rejects_secret_and_email(self):
        rows = [self.example(i) for i in range(20)]
        rows[0]["expected"] = "token = ghp_abcdefghijklmnopqrstuvwxyz123456"
        with self.assertRaises(ValueError):
            WORKER.validate_examples(rows)
        rows = [self.example(i) for i in range(20)]
        rows[0]["prompt"] = "Contact person@example.com for help."
        with self.assertRaises(ValueError):
            WORKER.validate_examples(rows)

    def test_rejects_duplicate_examples(self):
        rows = [self.example(i) for i in range(20)]
        rows[1]["prompt"] = rows[0]["prompt"]
        rows[1]["expected"] = rows[0]["expected"]
        with self.assertRaises(ValueError):
            WORKER.validate_examples(rows)


if __name__ == "__main__":
    unittest.main()
