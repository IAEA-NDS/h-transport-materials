"""Writes a made-up database release, for the browser tests of the dashboard

The switch between a release and main can then be tested whatever the state of
the database. The release is the development build less one record, with one
changed, one that main no longer has and one deprecated. It is never published.

    python dashboard/scripts/test_release.py _site <folder>
    python pages/build.py --out _site --releases <folder>
"""
import json
import sys
from pathlib import Path

VERSION = "2000.1"
NAMED = "htm:W-D-H-frauenfelder1969"  # the tests look for this one by name


def main(site, folder):
    db = json.loads((Path(site) / "data" / "dev" / "htm-data.json").read_text(encoding="utf-8"))
    others = [r for r in db["records"] if r["id"] != NAMED]
    added, changed, removed = others[:3]
    deprecated = next(r for r in others[3:] if r["id"].startswith("htm:W-D-H-"))
    deprecated["curation"]["deprecated"] = {
        "reason": "Deprecated for the tests.", "date": "2000-01-01", "replaced_by": NAMED,
    }
    db["data_version"] = VERSION
    db["records"].remove(added)
    changed["note"] = "Changed for the tests."
    db["records"].append({**removed, "id": f"{removed['id']}-removed"})
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"htm-data-{VERSION}.json").write_text(json.dumps(db, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main(*sys.argv[1:])
