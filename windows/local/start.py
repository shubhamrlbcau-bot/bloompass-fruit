"""Windows bootstrap. Only the private BloomPass virtual environment is modified."""
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import venv

HERE = Path(__file__).resolve().parent
REQUIREMENTS = HERE / "requirements.txt"

def setup(folder):
    exe = folder / "Scripts" / "python.exe"
    marker = folder / "bloompass-installed.txt"
    wanted = REQUIREMENTS.read_bytes()
    if exe.exists() and marker.exists() and marker.read_bytes() == wanted:
        return exe
    print("\nFirst use downloads several GB of Python packages and SAM 3 weights.")
    print("Python packages will go in", folder)
    print("Model files use the standard Hugging Face cache. Allow about 15 GB of free space.")
    print("Your other Python environments and your NVIDIA driver stay as they are.")
    if input("Set up BloomPass now? [Y/N] ").strip().lower() not in ("y","yes"):
        print("Setup cancelled.")
        return None
    if not exe.exists():
        print("Creating the BloomPass environment...")
        venv.EnvBuilder(with_pip=True).create(folder)
    print("Installing GPU packages. The first download can take several minutes...", flush=True)
    subprocess.run([str(exe), "-I", "-m", "pip", "--disable-pip-version-check",
                    "install", "--only-binary=:all:", "--timeout", "120", "--retries", "5",
                    "--extra-index-url", "https://download.pytorch.org/whl/cu124",
                    "-r", str(REQUIREMENTS)], check=True)
    subprocess.run([str(exe), "-I", "-m", "pip", "check"],check=True)
    marker.write_bytes(wanted)
    return exe

def main():
    print("BloomPass Fruit  |  SAM 3 for Windows\n")
    if os.name != "nt" or sys.version_info[:2] != (3,13) or struct.calcsize('P') != 8:
        raise RuntimeError("Use 64-bit Python 3.13 on Windows.")
    if not (HERE / "app.py").exists() or not REQUIREMENTS.exists():
        raise RuntimeError("Right-click the ZIP and choose Extract All. Keep the local folder beside the launcher.")
    print("Python", sys.version.split()[0], "(64-bit)")
    gpu = shutil.which("nvidia-smi.exe")
    if gpu:
        subprocess.run([gpu, "--query-gpu=name,driver_version,memory.total", "--format=csv"],check=True)
    else:
        print("nvidia-smi is not on PATH. The PyTorch check will test GPU access.")
    folder = Path(os.environ["LOCALAPPDATA"]) / "BloomPass" / "fruit-py313-cu124-v1"
    exe = setup(folder)
    if exe:
        return subprocess.call([str(exe), "-E", "-s", "-X", "utf8", str(HERE/"app.py")],cwd=HERE)
    return 0

if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(0)
    except subprocess.CalledProcessError:
        print("\nSetup stopped. Check the error above. After fixing it, reopen Start BloomPass.cmd.")
        sys.exit(1)
    except Exception as exc:
        print("\nSetup stopped.", str(exc))
        sys.exit(1)
