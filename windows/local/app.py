"""Load the gated model only after a real GPU test. No token in browser or settings."""
import os
import sys
from getpass import getpass

os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
os.environ['HF_HUB_DISABLE_IMPLICIT_TOKEN'] = '1'
os.environ['HF_HUB_DISABLE_SYMLINKS_WARNING'] = '1'
os.environ['HF_HUB_DOWNLOAD_TIMEOUT'] = '120'
os.environ['TOKENIZERS_PARALLELISM'] = 'false'

REPO = "facebook/sam3"

def gpu_check(torch):
    if not torch.cuda.is_available():
        raise RuntimeError("PyTorch cannot see your NVIDIA GPU. Run nvidia-smi in Command Prompt and check the driver.")
    values = torch.ones((8, 8), device="cuda")
    if (values @ values)[0, 0].item() != 8:
        raise RuntimeError("The GPU calculation failed.")
    print("GPU ready:", torch.cuda.get_device_name(0), "| PyTorch", torch.__version__, "| CUDA", torch.version.cuda)

def read_model(Sam3Processor, Sam3Model, *, offline, token):
    options = dict(token=token, local_files_only=offline, trust_remote_code=False)
    processor = Sam3Processor.from_pretrained(REPO, **options)
    detector = Sam3Model.from_pretrained(REPO, use_safetensors=True, **options)
    return processor, detector

def prepare_model(Sam3Processor, Sam3Model):
    print("Looking for SAM 3 in your Hugging Face cache...")
    try:
        return read_model(Sam3Processor, Sam3Model, offline=True, token=False)
    except (OSError, ValueError, TypeError, KeyError):
        pass
    print("\nSAM 3 needs a first download from https://huggingface.co/facebook/sam3")
    print("Use a read token from the approved account. Paste only here, then press Enter.")
    print("No characters will appear. BloomPass does not save your token.")
    if not sys.stdin.isatty():
        raise RuntimeError("Open Start BloomPass.cmd from File Explorer to use the hidden prompt.")
    token = getpass("Hugging Face read token (hidden): ").strip()
    if not token:
        raise RuntimeError("No token was entered. Reopen Start BloomPass.cmd when ready.")
    try:
        print("Downloading the model. Leave this window open...")
        return read_model(Sam3Processor, Sam3Model, offline=False, token=token)
    except Exception as exc:
        cause = exc
        status = None
        for _ in range(5):
            if cause is None:
                break
            response = getattr(cause, "response", None)
            status = getattr(response, "status_code", None)
            if status:
                break
            cause = cause.__cause__ or cause.__context__
        if status in (401, 403):
            reason = "Check model approval and permission to read gated repositories on this account."
        elif status == 429:
            reason = "Hugging Face is limiting downloads. Try again later."
        else:
            reason = "Check the connection, disk space and access to facebook/sam3, then reopen the launcher."
        label = f"HTTP {status}" if status else type(exc).__name__
        raise RuntimeError(f"SAM 3 could not load ({label}). {reason}") from None
    finally:
        del token

def main():
    print("\nChecking PyTorch on your GPU...", flush=True)
    import torch
    gpu_check(torch)
    from transformers import Sam3Model, Sam3Processor
    from fruit import safe_analyze
    from server import serve
    processor, model = prepare_model(Sam3Processor, Sam3Model)
    print("Moving SAM 3 to the GPU...", flush=True)
    model = model.to("cuda").eval()
    print("SAM 3 is ready.")
    serve(lambda data: safe_analyze(data, processor, model))

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(0)
    except Exception as exc:
        print("\nBloomPass stopped.", type(exc).__name__)
        print(str(exc)[:650])
        if "WinError 126" in str(exc) or "WinError 1114" in str(exc):
            print("Check the Microsoft Visual C++ x64 runtime and your NVIDIA driver.")
        print("If you need help, share only the error, never a token.")
        sys.exit(1)
