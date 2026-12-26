# BloomPass Fruit

Count tomatoes in a photo or a video of one pass along a row. This standalone fruit project has no dependency on the flower counter.

[Open BloomPass Fruit](https://shubhamrlbcau-bot.github.io/bloompass-fruit/)

Choose **Image** or **Video**, then select a file. The built-in sample photo and clip are original illustrations for testing the controls. For your own data, compare the labels to visible fruit. Choose **Add fruit** and click the center to mark a miss. Select an ID to change its color, exclude it, or restore it. Export **Fruit IDs** or **Summary** before reloading.

## Pick a detector

- **Browser estimate** starts without installation. Color, texture and roundness suggest fruit. Leaves and field markings can be confused with tomatoes. Dark, partially hidden and very small fruit can be missed.
- **SAM 3** uses the GPU on the Windows computer that opens the page. Download the [Windows companion](./BloomPass-GPU.zip), extract it, and open **Start BloomPass.cmd**. Close the previous launcher before starting a new one. The companion reuses the BloomPass Python environment and model cache. Use the new tab marked **SAM 3 · GPU**. The terminal also prints an offline address. A new launch creates a new session.
- The companion requires Windows x64, Python 3.13, a compatible NVIDIA GPU and approved access to [facebook/sam3](https://huggingface.co/facebook/sam3). Only enter a Hugging Face read token in the hidden terminal prompt. Never put it into a webpage or commit it. Model weights download separately under Meta's terms.

## Counting rules

The app keeps the full field of view. Browser analysis limits the longest side to 1,152 pixels for images and 820 for video. SAM 3 uses up to 2,048 pixels and the prompt “tomato fruit” with an initial cutoff of 0.60. It merges near-identical masks. A contiguous red patch of at least four pixels occupying at least 1% of the measurement area marks a fruit red, including partial red. Other tomatoes default to green. Check colors manually. The measurement uses a mask for SAM 3 and an approximate circle in browser mode.

Video uses five samples per second by default. Select **Detection** to try two on slow passes. Quick scans can miss fruit. Browser tracking suppresses weak new tracks near the top and bottom edges. Two sightings confirm a track. Any red sighting marks the ID red. Overlap, fast camera motion, return passes and changing light can cause errors. Use **Stop and review** to save partial results. Totals cover a single clip.

The site opens media from the device with a browser file URL. It only sends a sampled JPEG to the loopback service on the same computer in GPU mode. The public website does not host the model. The Windows service accepts the site origin and its own local page, checks the host and a temporary connection key, and binds to 127.0.0.1. Do not share session links.

## Run or publish

Open index.html locally for your own photos and videos or serve this directory with a static web server for all features. GitHub Pages uses main and the repository root. The launcher targets the project URL above. The windows folder includes the Python source. The app license is in LICENSE. No research media, accounts or model files are bundled.
