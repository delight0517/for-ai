import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import for_ai_ephemeral_memory as memory


class EphemeralMemoryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.env = patch.dict(os.environ, {"FOR_AI_EPHEMERAL_CACHE_DIR": self.tmp.name})
        self.env.start()
        self.addCleanup(self.env.stop)

    def test_expiration_and_source_isolation(self):
        source = Path(self.tmp.name) / "source.json"
        source.write_text('{"keep": true}')
        memory.put("one", "temporary", ttl_seconds=60, now=100)
        self.assertEqual(len(memory.search(now=159)), 1)
        self.assertEqual(memory.search(now=160), [])
        self.assertTrue(source.exists())

    def test_priority_and_matching(self):
        memory.put("a", "travel route", priority=1, now=100)
        memory.put("b", "travel plan", priority=5, now=101)
        memory.put("c", "unrelated", priority=5, now=102)
        self.assertEqual([r["key"] for r in memory.search("travel", now=103)], ["b", "a"])

    def test_limits_and_overwrite(self):
        with self.assertRaises(ValueError):
            memory.put("a", "x", ttl_seconds=10)
        with self.assertRaises(ValueError):
            memory.put("a", "x" * 2001)
        memory.put("a", "old", now=100)
        memory.put("a", "new", now=101)
        self.assertEqual(memory.search(now=102)[0]["summary"], "new")

    def test_purge_ignores_foreign_files(self):
        foreign = Path(self.tmp.name) / ("a" * 64 + ".json")
        foreign.write_text('{"expires": 1}')
        self.assertEqual(memory.purge_expired(now=100), 0)
        self.assertTrue(foreign.exists())


if __name__ == "__main__":
    unittest.main()
