import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("audit", ROOT / "browser-platform/audit-api-routes.py")
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class RouteAuditTest(unittest.TestCase):
    def test_dispatch_comparisons_and_prefixes(self):
        source = """
def helper(action):
    if action == 'not-dispatch': pass
def dispatch(method, action, body):
    if action == 'health': pass
    if action in ('register', 'login'): pass
    if action.startswith('mail/'): pass
    if action != 'not-a-route': pass
    if action == 'query?secret': pass
"""
        routes, prefixes = audit.server_routes(source)
        self.assertEqual(routes, {"health", "register", "login"})
        self.assertEqual(prefixes, {"mail/"})

    def test_literal_local_names(self):
        self.assertEqual(audit.local_routes(
            "if(action==='health'||action === \"login\"){}; if(action===variable){}"),
            {"health", "login"})


if __name__ == "__main__":
    unittest.main(verbosity=2)
