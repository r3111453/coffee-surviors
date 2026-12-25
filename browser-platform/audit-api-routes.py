"""Compare literal API route names; this is a static gap inventory, not parity."""
import argparse
import ast
from pathlib import Path
import re
import subprocess

ROUTE = re.compile(r"[a-z][a-z0-9_-]*(?:/[a-z0-9_-]+)*")


def server_routes(source):
    dispatch = next((node for node in ast.parse(source).body
                     if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
                     and node.name == "dispatch"), None)
    if dispatch is None:
        raise ValueError("dispatch function not found")
    literals, prefixes = set(), set()
    for node in ast.walk(dispatch):
        if isinstance(node, ast.Compare) and isinstance(node.left, ast.Name) and node.left.id == "action":
            for op, rhs in zip(node.ops, node.comparators):
                if isinstance(op, ast.Eq):
                    values = [rhs]
                elif isinstance(op, ast.In) and isinstance(rhs, (ast.List, ast.Tuple, ast.Set)):
                    values = rhs.elts
                else:
                    continue
                for value in values:
                    if isinstance(value, ast.Constant) and isinstance(value.value, str) and ROUTE.fullmatch(value.value):
                        literals.add(value.value)
        if (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
                and isinstance(node.func.value, ast.Name) and node.func.value.id == "action"
                and node.func.attr == "startswith" and len(node.args) == 1
                and isinstance(node.args[0], ast.Constant) and isinstance(node.args[0].value, str)):
            value = node.args[0].value
            if value.endswith("/") and ROUTE.fullmatch(value[:-1]):
                prefixes.add(value)
    return literals, prefixes


def local_routes(source):
    # Conservative estimate: names checked by a literal strict equality.
    # Matched names may still be conditional, partial, or unsupported for some methods.
    return {value for value in re.findall(r"\baction\s*===\s*['\"]([a-z0-9_/-]+)['\"]", source)
            if ROUTE.fullmatch(value)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tracked", action="store_true", help="Read the server source from HEAD in a sparse checkout")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    if args.tracked:
        server = subprocess.check_output(["git", "show", "HEAD:standalone.py"], cwd=root).decode("utf-8")
    else:
        server = (root / "standalone.py").read_text(encoding="utf-8")
    local = (root / "browser-platform/local-api.mjs").read_text(encoding="utf-8")
    literals, prefixes = server_routes(server)
    recognized = local_routes(local)
    print("Static route-name inventory (NOT gameplay or method parity)")
    print(f"Original literal names: {len(literals)}; mentioned by local adapter: {len(literals & recognized)}")
    print("Mentioned:", ", ".join(sorted(literals & recognized)) or "(none)")
    print("Not matched:", ", ".join(sorted(literals - recognized)) or "(none)")
    print("Dynamic prefixes requiring separate review:", ", ".join(sorted(prefixes)) or "(none)")
    print("Local-only names:", ", ".join(sorted(recognized - literals)) or "(none)")
    print("This report does not inspect media, runtime requests, endpoint bodies, or game rules.")


if __name__ == "__main__":
    main()
