"""BloomPass fruit detector. Both the notebook and the local server use this module."""

import io
import math
import numpy as np
from PIL import Image
from scipy import ndimage

MIN_RED_PART = 0.01
FRUIT_PROMPT = 'tomato fruit'
MIN_FRUIT_SCORE = 0.30

def red_part(pixels, mask):
    """Fraction of the mask occupied by the largest contiguous red patch."""
    n = int(mask.sum())
    if n == 0:
        return 0.0
    r, g, b = pixels.astype(np.float32).transpose(2, 0, 1)
    # Hue near red, with enough saturation and light to distinguish it from gray.
    spread = r - np.minimum(g, b)
    red = (mask & (r >= 60) & (spread >= 0.23*r) & (r >= g) & (r >= b)
           & (np.abs(g-b) <= 0.42*spread))
    if not np.any(red):
        return 0.0
    components, _ = ndimage.label(red, structure=np.ones((3, 3), dtype=np.uint8))
    largest = int(np.bincount(components.ravel())[1:].max())
    return largest/n if largest >= 4 else 0.0

def pack_fruits(image, boxes, scores, masks):
    """One proposal per fruit irrespective of color. Discard near-identical masks."""
    pixels = np.asarray(image)
    width, height = image.size
    accepted, results = [], []
    for j in sorted(range(len(scores)), key=lambda i: -scores[i]):
        score = float(scores[j])
        if not math.isfinite(score) or score < MIN_FRUIT_SCORE:
            continue
        x1,y1,x2,y2 = map(float, boxes[j])
        x1,y1 = max(0,math.floor(x1)),max(0,math.floor(y1))
        x2,y2 = min(width,math.ceil(x2)),min(height,math.ceil(y2))
        if x2<=x1 or y2<=y1:
            continue
        # Mask indexing is only for color measurement after full-frame inference.
        region = masks[j][y1:y2,x1:x2]
        if hasattr(region, "detach"):
            region = region.detach().cpu().numpy()
        mask = np.asarray(region, dtype=bool)
        area = int(mask.sum())
        if area==0:
            continue
        duplicate = False
        for l,t,r,b,prior,prior_area in accepted:
            u,v,s,q = max(l,x1),max(t,y1),min(r,x2),min(b,y2)
            if s<=u or q<=v:
                continue
            shared = int(np.count_nonzero(mask[v-y1:q-y1,u-x1:s-x1] & prior[v-t:q-t,u-l:s-l]))
            if shared >= 0.75*(area+prior_area-shared):
                duplicate = True
                break
        if duplicate:
            continue
        accepted.append((x1,y1,x2,y2,mask,area))
        fraction = red_part(pixels[y1:y2,x1:x2],mask)
        results.append(dict(x=(x1+x2)/2, y=(y1+y2)/2, w=x2-x1, h=y2-y1,
                            score=score, red=fraction >= MIN_RED_PART, patch=fraction))
    return results

def analyze_fruit(payload, processor, model):
    import torch
    if not isinstance(payload, bytes) or len(payload) > 16000000:
        raise ValueError("Choose a smaller image.")
    with Image.open(io.BytesIO(payload)) as src:
        if src.format != "JPEG" or max(src.size) > 2048:
            raise ValueError("Unsupported frame.")
        image = src.convert("RGB")
    with torch.inference_mode():
        batch = processor(images=image, text=FRUIT_PROMPT, return_tensors="pt").to(model.device)
        prediction = model(**batch)
        output = processor.post_process_instance_segmentation(
            prediction, threshold=0.20, mask_threshold=0.50,
            target_sizes=[[image.height,image.width]])[0]
        boxes = output["boxes"].tolist()
        scores = output["scores"].tolist()
        return {"fruits":pack_fruits(image, boxes, scores, output["masks"]),
                "width":image.width, "height":image.height}

def safe_analyze(payload, processor, model):
    try:
        return analyze_fruit(payload, processor, model)
    except Exception as exc:
        print("Frame processing failed.", type(exc).__name__)
        name = type(exc).__name__
        if 'OutOfMemory' in name:
            return {"error":"GPU memory is full. Close other GPU apps and restart BloomPass."}
        return {"error":f"SAM 3 could not finish the frame ({name}). Check the model and try again."}


