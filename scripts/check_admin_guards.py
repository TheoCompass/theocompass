"""Fail when the admin routes in src/index.ts and the guarded-route table disagree.

Usage: `npm run check:admin-guards` (from the repository root).

The table lives in theocompass-api/test/admin-routes.spec.ts and asserts, per
route, that a deployment without ADMIN_CODE answers 503. This script keeps the
table honest: a new `/api/admin/...` branch with no row fails here, a row whose
route no longer exists fails here, and a branch that omits the gate fails here.
Otherwise "every admin route is guarded" would be a code-review habit.
"""

import re
import sys
from pathlib import Path

# Optional: a fake repository root, for the fixture in the review notes.
DEFAULT_ROOT = Path(__file__).resolve().parent.parent
ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else DEFAULT_ROOT
INDEX = ROOT / 'theocompass-api' / 'src' / 'index.ts'
SPEC = ROOT / 'theocompass-api' / 'test' / 'admin-routes.spec.ts'

source = INDEX.read_text(encoding='utf-8')
spec = SPEC.read_text(encoding='utf-8')

# Each branch looks like:  const adminXMatch = /^\/api\/admin\/…$/.exec(url.pathname)
ROUTE_LITERAL = re.compile(r"/\^\\/api\\/admin[^\n]*?\$/[a-z]*\.exec")

routes = []  # (literal, compiled pattern, match variable)
for match in ROUTE_LITERAL.finditer(source):
    raw = match.group(0)
    literal = raw[: raw.rindex('/')][1:].replace('\\/', '/')
    before = source[max(0, match.start() - 120) : match.start()]
    name = re.search(r'const (\w+Match)\s*=\s*$', before)
    routes.append((literal, re.compile(literal), name.group(1) if name else None))

paths = re.findall(r"path:\s*'([^']+)'", spec)

problems = []

for literal, pattern, _ in routes:
    if not any(pattern.match(path) for path in paths):
        problems.append(f'route in src/index.ts has no row in the spec: {literal}')

for path in paths:
    if not any(pattern.match(path) for _, pattern, _ in routes):
        problems.append(f'row in the spec matches no route: {path}')

def is_comment(line):
    """A gate that only exists inside a comment is not a gate."""
    stripped = line.lstrip()
    return stripped.startswith(('//', '*', '/*'))


def live(text):
    return '\n'.join(line for line in text.splitlines() if not is_comment(line))


for literal, _, name in routes:
    if name is None:
        problems.append(f'could not find the match variable for {literal}')
        continue
    opening = source.find(f'if ({name})')
    body = live(source[opening : opening + 400]) if opening != -1 else ''
    if 'adminGate(request, env' not in body and 'adminGateFromBody(' not in body:
        problems.append(f'{name} opens a branch with no adminGate call')

gate_calls = sum(
    1
    for line in source.splitlines()
    if 'adminGate(request, env' in line and not is_comment(line)
)
if gate_calls != len(routes):
    problems.append(f'{gate_calls} adminGate(request, env) calls for {len(routes)} admin routes')

# The regex above only sees the shapes it was taught. A branch written as
# `if (url.pathname === '/api/admin/…')` would otherwise be invisible to all
# three checks above; every admin path literal in the source must be a route.
for literal in re.findall(r"url\.pathname\s*===?\s*'(/api/admin/[^']*)'", source):
    if literal not in [route_literal for route_literal, _, _ in routes]:
        problems.append(f'admin path literal has no route row and no gate check: {literal}')

if problems:
    for problem in problems:
        print(f'❌ {problem}', file=sys.stderr)
    sys.exit(1)

print(f'✅ admin guards: {len(routes)} routes, {len(paths)} table rows, gate on every branch')
