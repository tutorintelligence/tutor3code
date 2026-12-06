"""Check the Linux release executable against a socket retained by its supervisor."""

import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
from urllib.error import URLError
from urllib.request import urlopen


def check_listener(executable: str, home: str, matching: bool) -> None:
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        port = listener.getsockname()[1]
        assert listener.fileno() == 3, "the first systemd descriptor must be 3"
        env = {**os.environ, "HOME": home, "T3CODE_HOME": home, "LISTEN_FDS": "1"}
        process = subprocess.Popen(
            ["bash", "-c", 'export LISTEN_PID=$$; exec "$@"', "t3-socket-test",
             executable, "serve", "--host", "127.0.0.1" if matching else "0.0.0.0",
             "--port", str(port), "--no-browser"],
            cwd=home, env=env, pass_fds=(3,),
        )
        try:
            if not matching:
                assert process.wait(timeout=90) != 0, "T3 accepted a mismatched listener"
                return
            deadline = time.monotonic() + 90
            while time.monotonic() < deadline:
                assert process.poll() is None, "T3 exited before accepting its inherited listener"
                try:
                    with urlopen(f"http://127.0.0.1:{port}/api/auth/session", timeout=1) as response:
                        assert json.load(response)["authenticated"] is False
                    break
                except (OSError, URLError):
                    continue
            else:
                raise AssertionError("T3 did not serve the inherited listener")
            fields = Path(f"/proc/{process.pid}/fdinfo/3").read_text().splitlines()
            flags = next(line.split()[1] for line in fields if line.startswith("flags:"))
            assert int(flags, 8) & os.O_CLOEXEC, "listener would survive exec into another program"
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=15)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


if __name__ == "__main__":
    binary = str(Path(sys.argv[1]).resolve(strict=True))
    for matching_address in (True, False):
        with tempfile.TemporaryDirectory() as directory:
            check_listener(binary, directory, matching_address)
