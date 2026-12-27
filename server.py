#!/usr/bin/env python3
"""TokenView CLI entrypoint.

Kept thin so launchd (see `contrib/launchd/com.tokenview.server.plist.example`) and `./run.sh` keep the exact
same command line while all logic lives cleanly under `tokenview/`.
"""

from tokenview.http_server import main

if __name__ == "__main__":
    main()
