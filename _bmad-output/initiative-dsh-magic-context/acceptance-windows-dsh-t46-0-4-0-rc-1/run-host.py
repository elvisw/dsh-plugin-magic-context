"""Install one local candidate in a fresh DSH Web profile and run the T46 DSH 0.4.0-rc.1 gate."""
import argparse
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import queue
import re
import shutil
import socket
import subprocess
import tarfile
import tempfile
import threading

HERE = Path(__file__).resolve().parent
PACKAGE = "@elvisw/dsh-magic-context"
PROFILE = "t46"


class SessionFixture(BaseHTTPRequestHandler):
    """A loopback Messages response turns the draft into an active conversation."""

    def do_POST(self):
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        events = [
            {"type": "message_start", "message": {
                "id": "msg_t46", "type": "message", "role": "assistant", "model": request["model"],
                "content": [], "stop_reason": None, "usage": {"input_tokens": 5, "output_tokens": 0},
            }},
            {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}},
            {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "Ready."}},
            {"type": "content_block_stop", "index": 0},
            {"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {"output_tokens": 2}},
            {"type": "message_stop"},
        ]
        body = "".join(f"event: {event['type']}\ndata: {json.dumps(event)}\n\n" for event in events).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
        self.server.replied.set()

    def log_message(self, _format, *_args):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for argument in ("node", "dsh-bin", "playwright", "tarball", "client", "temp-root", "evidence"):
        parser.add_argument(f"--{argument}", required=True, type=Path)
    parser.add_argument("--resume-root", type=Path, help="Reuse a prepared T46 profile after a host startup failure")
    args = parser.parse_args()

    if args.resume_root:
        root = args.resume_root.resolve(strict=True)
        assert root.parent == args.temp_root.resolve() and root.name.startswith("dsh-mc-t46-"), root
    else:
        root = Path(tempfile.mkdtemp(prefix="dsh-mc-t46-", dir=args.temp_root)).resolve()
    workspace = root / "workspace"
    workspace.mkdir(exist_ok=True)
    profile = (root / "dsh-home" / "profiles" / PROFILE).resolve()
    assert profile.is_relative_to(root), profile
    env = {key: value for key, value in os.environ.items()
           if not re.search(r"API_KEY|TOKEN|^DSH_|^NPM_CONFIG_|^PNPM_|PLAYWRIGHT_", key, re.I)}
    for name, subdir in {
        "DSH_HOME": "dsh-home", "HOME": "home", "USERPROFILE": "home",
        "APPDATA": "appdata", "LOCALAPPDATA": "localappdata", "TEMP": "tmp", "TMP": "tmp",
        "XDG_CONFIG_HOME": "config", "XDG_DATA_HOME": "data", "XDG_CACHE_HOME": "cache",
        "XDG_STATE_HOME": "state", "PNPM_HOME": "pnpm-home", "npm_config_cache": "npm-cache",
        "npm_config_store_dir": "pnpm-store",
    }.items():
        directory = root / subdir
        directory.mkdir(exist_ok=True)
        env[name] = str(directory)
    for name in ("userconfig", "globalconfig"):
        config = root / f"{name}.npmrc"
        config.touch()
        env[f"npm_config_{name}"] = str(config)
    env.update(CI="1", DSH_TELEMETRY_MODE="DISABLED", DEEPSEEK_API_KEY="t46-not-a-real-key",
               PATH=str(args.node.parent) + os.pathsep + env["PATH"])
    env["HOMEDRIVE"], env["HOMEPATH"] = os.path.splitdrive(env["USERPROFILE"])
    dsh = [str(args.node), str(args.dsh_bin)]
    npm = shutil.which("npm.cmd", path=env["PATH"])
    pnpm = shutil.which("pnpm.cmd", path=env["PATH"]) or shutil.which("pnpm.exe", path=env["PATH"])
    if not npm or not pnpm:
        raise SystemExit("npm and pnpm are required")
    # Prefer the standalone pnpm directory over the Node-version nvm shim, which
    # reports pnpm as not installed for the active Node version.
    env["PATH"] = str(Path(pnpm).parent) + os.pathsep + env["PATH"]

    def run(command, label, cwd=workspace):
        proc = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True,
                              encoding="utf-8", errors="replace", timeout=180)
        if proc.returncode:
            (root / f"{label}.log").write_text(proc.stdout + proc.stderr, encoding="utf-8")
            raise SystemExit(f"{label} exited {proc.returncode}; see {root}")
        return proc.stdout.strip()

    if not args.resume_root:
        run([*dsh, PROFILE, "--from-default-profile", "web", "--dump-config"], "bootstrap")
    assert (profile / "package.json").is_file(), "bootstrap did not create the isolated profile"
    npm_scope = [npm, "--prefix", str(profile)]
    checks = {"npmPrefix": (run([*npm_scope, "prefix"], "prefix"), profile)}
    for name in ("cache", "userconfig", "globalconfig"):
        checks[f"npm_{name}"] = (run([*npm_scope, "config", "get", name], name), Path(env[f"npm_config_{name}"]))
    store = Path(env["npm_config_store_dir"])
    store_option = ["--store-dir", str(store)]
    pnpm_scope = [pnpm, *store_option]
    checks["pnpm_globalconfig"] = (run([*pnpm_scope, "config", "get", "globalconfig"], "pnpm-config", profile), None)
    checks["pnpm_store_dir"] = (run([*pnpm_scope, "config", "get", "store-dir"], "pnpm-store", profile), store)
    checks["pnpmStorePath"] = (run([*pnpm_scope, "store", "path"], "store", profile), None)
    for name, (actual, expected) in checks.items():
        path = Path(actual).resolve()
        assert path.is_relative_to(root), (name, path)
        if expected is not None:
            assert path == expected, (name, path, expected)
    assert Path(checks["pnpmStorePath"][0]).resolve().is_relative_to(store)

    if not args.resume_root:
        run([*dsh, "plugin", "--profile", PROFILE, "add", str(args.tarball.resolve()), "--ignore-scripts", *store_option],
            "install")
    installed = profile / "node_modules" / PACKAGE / "lib/client.js"
    installed_pkg = profile / "node_modules" / PACKAGE / "package.json"
    assert installed.resolve().is_relative_to(root), "plugin installed outside the isolation root"
    assert installed_pkg.is_file(), "installed package manifest missing"
    client = args.client.read_bytes()
    with tarfile.open(args.tarball, "r:gz") as archive:
        assert archive.extractfile("package/lib/client.js").read() == installed.read_bytes() == client
        tarball_manifest_bytes = archive.extractfile("package/package.json").read()
    installed_manifest_bytes = installed_pkg.read_bytes()
    assert installed_manifest_bytes == tarball_manifest_bytes, "installed package.json does not match candidate tarball"
    package_manifest = json.loads(installed_manifest_bytes.decode("utf-8"))
    package_engines_dsh = package_manifest["engines"]["dsh"]
    assert "0.4.0-rc.1" in [part.strip() for part in package_engines_dsh.split(" || ")], package_engines_dsh
    dsh_version = json.loads((args.dsh_bin.parents[1] / "package.json").read_text(encoding="utf-8"))["version"]
    package_version = package_manifest["version"]
    assert dsh_version == "0.4.0-rc.1", dsh_version
    node_version = run([str(args.node), "--version"], "node")
    parts = tuple(int(part) for part in node_version.lstrip("v").split(".")[:3])
    supported_node = (parts[0] == 24 and parts >= (24, 22, 3)) or (parts[0] == 26 and parts >= (26, 13, 1)) or parts[0] > 26
    assert supported_node, f"node {node_version} does not satisfy ^24.22.3 || >=26.13.1"

    fixture = ThreadingHTTPServer(("127.0.0.1", 0), SessionFixture)
    fixture.replied = threading.Event()
    config = {"dataDir": (root / "plugin-data").as_posix(), "historianEnabled": False,
              "registerCompactionEngine": False, "memory": {"enabled": False},
              "maintenance": {"enabled": False}}
    data_dir = Path(config["dataDir"]).resolve()
    assert data_dir.is_relative_to(root), ("plugin dataDir outside isolation root", data_dir)
    (profile / "cordis.patch.yml").write_text(json.dumps([
        {"id": "magic-context-dsh", "name": PACKAGE, "config": config},
        {"id": "llm-deepseek", "config": {"baseURL": f"http://127.0.0.1:{fixture.server_port}/anthropic"}},
        {"id": "llm-deepseek-account", "disabled": True},
        {"id": "session-title-llm", "disabled": True},
    ]), encoding="utf-8")
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    threading.Thread(target=fixture.serve_forever, daemon=True).start()
    host = subprocess.Popen(
        [*dsh, "--profile", PROFILE, "--no-open", "--host", "127.0.0.1", "--port", str(port)],
        cwd=workspace, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        text=True, encoding="utf-8", errors="replace",
    )
    ready = queue.Queue()

    def watch_host():
        pattern = re.compile(rf"http://127\.0\.0\.1:{port}/\?token=[A-Za-z0-9_.~%+-]+")
        with (root / "host.log").open("w", encoding="utf-8") as log:
            for line in host.stdout:
                match = pattern.search(line)
                if match:
                    ready.put(match.group())
                log.write(re.sub(r"([?&]token=)[^\s\"'&]+", r"\1<redacted>", line))
        ready.put(None)

    watcher = threading.Thread(target=watch_host, daemon=True)
    watcher.start()
    try:
        url = ready.get(timeout=120)
        if url is None:
            raise SystemExit(f"DSH stopped during startup; see {root / 'host.log'}")
        gate_output = root / "ui-gate.json"
        env.update(T46_URL=url, T46_CLIENT=str(installed), T46_PLAYWRIGHT=str(args.playwright.resolve()),
                   T46_EVIDENCE=str(gate_output))
        gate = subprocess.run([str(args.node), str(HERE / "ui-gate.cjs")], cwd=workspace, env=env, timeout=180)
        evidence = json.loads(gate_output.read_text(encoding="utf-8"))
        replied = fixture.replied.is_set()
        isolation = {name: Path(actual).resolve().relative_to(root).as_posix()
                     for name, (actual, _) in checks.items()}
        isolation["pluginDataDir"] = data_dir.relative_to(root).as_posix()
        plugin_db = data_dir / "dsh-magic-context.db"
        if plugin_db.exists():
            plugin_db = plugin_db.resolve()
            assert plugin_db.is_relative_to(root), ("plugin db outside isolation root", plugin_db)
            isolation["pluginDb"] = plugin_db.relative_to(root).as_posix()
        evidence.update({
            "dsh": dsh_version, "node": node_version,
            "package": f"{PACKAGE}@{package_version} (local candidate)",
            "packageEnginesDsh": package_engines_dsh,
            "packageManifestSha256": hashlib.sha256(installed_manifest_bytes).hexdigest(),
            "clientSha256": hashlib.sha256(client).hexdigest(),
            "tarballSha256": hashlib.sha256(args.tarball.read_bytes()).hexdigest(),
            "loopbackSessionFixtureReplied": replied,
            "isolation": isolation,
        })
        exit_code = gate.returncode
        if exit_code == 0 and not replied:
            evidence["passed"] = False
            evidence["failure"] = "loopback model fixture did not reply"
            exit_code = 1
        args.evidence.parent.mkdir(parents=True, exist_ok=True)
        args.evidence.write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
        print(f"Gate exit {exit_code}; evidence at {args.evidence}; isolation root {root}")
        raise SystemExit(exit_code)
    finally:
        host.terminate()
        host.wait(timeout=15)
        watcher.join(timeout=5)
        fixture.shutdown()
        fixture.server_close()


if __name__ == "__main__":
    main()
