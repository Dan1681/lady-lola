import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch, Mock

SCRIPT=pathlib.Path(__file__).resolve().parents[1]/'scripts'/'update_arpas.py'
SPEC=importlib.util.spec_from_file_location('update_arpas', SCRIPT)
MODULE=importlib.util.module_from_spec(SPEC)
with patch.dict('sys.modules', requests=Mock(), bs4=Mock()):
    SPEC.loader.exec_module(MODULE)

class Refresh(unittest.TestCase):
    def test_same_issue_and_values_keeps_file(self):
        with tempfile.TemporaryDirectory() as temp:
            path=pathlib.Path(temp)/'arpas.json'
            issue={'issued_at':'2026-12-09T08:41:52','fetched_at':'2026-12-09T12:00Z','forecasts':[{'hx_m':1.3}]}
            self.assertTrue(MODULE.save_if_changed(issue,path))
            original=path.read_bytes()
            self.assertFalse(MODULE.save_if_changed({**issue,'fetched_at':'2026-12-09T15:00Z'},path))
            self.assertEqual(original,path.read_bytes())
            self.assertTrue(MODULE.save_if_changed({**issue,'forecasts':[{'hx_m':1.4}]},path))
            self.assertNotEqual(original,path.read_bytes())
            self.assertTrue(MODULE.save_if_changed({**issue,'issued_at':'2026-12-10T08:30:00'},path))

if __name__=='__main__':
    unittest.main()
