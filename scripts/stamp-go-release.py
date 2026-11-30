#!/usr/bin/env python3
"""Keep Go's main-module metadata compatible with the Smart Stage updater."""

import os
from pathlib import Path
import re
import subprocess
import sys


tool, *arguments = sys.argv[1:]
if (Path(tool).stem == "link" and "-importcfg" in arguments
        and os.environ.get("TOOLEXEC_IMPORTPATH") == "smartstage/cmd/smartstage"):
    version = os.environ["SMARTSTAGE_BUILD_RELEASE_TAG"].encode("ascii")
    config = Path(arguments[arguments.index("-importcfg") + 1])
    # Go quotes the linker's modinfo line. Keep the package name, dependencies,
    # and VCS provenance unchanged while replacing the main module version.
    original = config.read_bytes()
    stamped, count = re.subn(
        rb"(\\nmod\\tsmartstage\\t)[^\\]+(\\t\\n)",
        lambda match: match[1] + version + match[2],
        original,
    )
    if count != 1:
        sys.exit("Expected one Smart Stage main module in the Go linker configuration")
    config.write_bytes(stamped)

if os.name == "nt":
    sys.exit(subprocess.call([tool, *arguments]))
os.execv(tool, [tool, *arguments])
