"""Run the file:// build offline with synthetic microphone input."""
import os
from pathlib import Path
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

APP = (Path(__file__).resolve().parents[1] / "dist" / "Tavi.html").as_uri()
CASES = [
    ("I am so frustrated. This is broken again. Please fix it right now.", "Frustration"),
    ("I am so excited. I love the new design. This is amazing.", "Excitement"),
]


def check_polish(page):
    # Exercise availability and lifecycle without a model, download or network.
    page.evaluate("""async () => {
        window.calls = {create: 0, prompt: 0, destroy: 0};
        window.modelState = "downloadable";
        Object.defineProperty(window, "LanguageModel", { configurable: true, value: {
            availability: async () => window.modelState,
            create: async () => {
                calls.create++;
                return {
                    prompt: async request => {
                        calls.prompt++;
                        if (window.deferReply)
                            return new Promise(resolve => { window.finishReply = resolve; });
                        return "Walk me through the algorithm with a worked example.";
                    },
                    destroy: () => {calls.destroy++;}
                };
            }
        }});
        await checkLocalModel();
    }""")

    def check_blocked():
        before = page.evaluate("calls")
        assert page.locator("#refine").is_hidden()
        # Check the handler too, even if someone invokes the hidden control.
        page.evaluate("() => document.querySelector('#refine').onclick()")
        assert page.evaluate("calls") == before

    check_blocked()
    page.evaluate("async () => {window.modelState = 'available'; await checkLocalModel();}")
    baseline = page.input_value("#augmented")
    page.click("#preferences summary")
    page.check("#original")
    check_blocked()
    page.uncheck("#original")
    assert page.evaluate("calls.create === 0 && calls.prompt === 0")
    page.click("#refine")
    page.locator("#comparison").wait_for()
    assert page.input_value("#augmented") == baseline
    assert page.input_value("#polished").startswith("Walk me through")
    assert page.evaluate("document.body.scrollWidth <= 390")
    page.set_viewport_size({"width": 1180, "height": 870})
    rules = page.locator("#augmented").bounding_box()
    polished = page.locator("#polished").bounding_box()
    assert rules["x"] + rules["width"] < polished["x"] and rules["y"] == polished["y"]
    page.set_viewport_size({"width": 390, "height": 840})
    page.click("#copy")
    assert page.evaluate("window.copiedText") == baseline
    page.click("#discardPolish")
    assert not page.input_value("#polished")
    page.click("#refine")
    page.click("#usePolish")
    assert page.input_value("#augmented").startswith("Walk me through")
    assert page.locator("#comparison").is_hidden()
    page.click("#restore")
    assert page.input_value("#augmented") == baseline

    # Revoking permission while a session is active must ignore stale results.
    page.evaluate("window.deferReply = true")
    page.click("#refine")
    page.wait_for_function("!!window.finishReply")
    page.check("#original")
    page.evaluate("() => window.finishReply('Discard me')")
    page.wait_for_function("calls.destroy === 3")
    assert page.input_value("#augmented") == "Please explain the algorithm"
    assert not page.input_value("#polished")
    check_blocked()
    page.evaluate("window.deferReply = false")

    for text in ["Can you explain 3x + 6 = 18?", "Fix my code but don't modify the tests."]:
        page.click("#write")
        page.fill("#draft", text)
        page.click("#apply")
        safe = page.input_value("#augmented")
        page.click("#refine")
        page.wait_for_function("document.getElementById('draftStatus').textContent.includes('unchanged')")
        assert page.input_value("#augmented") == safe
        assert page.locator("#comparison").is_hidden()

    for text in ["I am disappointed the app crashed.", "Return JSON only"]:
        page.click("#write")
        page.fill("#draft", text)
        page.click("#apply")
        assert page.input_value("#augmented") == text
        assert page.input_value("#depth") == ""
        check_blocked()
    assert page.evaluate("calls.create === 5 && calls.destroy === 5 && calls.prompt === 5")


def exercise(engine, path, sentence, expected):
    subprocess.run([
        "ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
        f"flite=text='{sentence}':voice=slt", "-af",
        "adelay=550:all=1,apad=pad_dur=2.5", "-ar", "48000", "-ac", "1", str(path)
    ], check=True)
    browser = engine.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=[
        "--disable-gpu", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
        "--use-file-for-fake-audio-capture=" + str(path)])
    try:
        page = browser.new_page(viewport={"width": 1180, "height": 870})
        page.set_default_timeout(15000)
        errors, external = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda req: external.append(req.url)
                if req.url.startswith(("https:", "http:")) else None)
        page.context.set_offline(True)
        page.goto(APP)
        page.evaluate("""() => {
          const mic = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          window.tracks = [];
          navigator.mediaDevices.getUserMedia = async o => {
            const s = await mic(o); tracks.push(...s.getAudioTracks()); return s;
          };
        }""")
        if expected == "Excitement":
            page.click("#baseline")
            page.locator("body.live").wait_for()
            page.locator("#cancel").wait_for(state="hidden", timeout=30000)
            assert page.evaluate("!!ref && !job && !capture")
        page.click("#record")
        page.locator("body.live").wait_for()
        page.locator("#cancel").wait_for(state="hidden", timeout=120000)
        assert page.evaluate("tracks.every(t=>t.readyState==='ended') && !job && !capture")
        assert page.inner_text("#title") == expected, page.inner_text("#title")
        assert page.locator(".signal").count() == 4
        assert page.locator(".token").count() >= 6
        assert page.evaluate("""last.result.tokens.every(t => Number.isInteger(t.score) &&
          t.score >= -10 && t.score <= 10) && last.result.tokens.some(t => Number.isFinite(t.confidence))""")
        assert "do not measure probability or certainty" in page.text_content("#info")
        # Each visible percentage and accessible name must match its independent score.
        values = page.evaluate("last.result.percentages")
        assert max(values) > 0
        if expected == "Frustration":
            assert sum(values) > 100
        for bar, value in zip(page.locator(".evidence").all(), values):
            assert bar.locator("strong").inner_text().endswith(f"{value}%")
            assert f"{value}%" in bar.get_attribute("aria-label")
        if expected == "Excitement":
            assert "calibrated" in page.inner_text("#source")
        page.locator(".evidence").first.click()
        assert page.locator(".reason").first.is_visible()
        page.click("#edit")
        page.fill("#draft", "I am really happy, but I have five minutes left.")
        page.click("#apply")
        assert page.locator(".token").count() == 10
        page.locator(".token").nth(3).click()
        assert "happy" in page.inner_text("#explain")
        page.click("#hide")
        assert page.locator("#wordView").is_hidden()
        assert page.locator("#breakdown").is_hidden()
        page.click("#hide")
        before = page.evaluate("last.result.percentages")
        page.click("#correct")
        page.locator("#fixes button").first.click()
        assert page.inner_text("#title") == "Frustration"
        if expected == "Excitement":
            # Feedback can teach the next take, never retroactively boost this one.
            page.click("#settings")
            page.uncheck("#blend")
            page.check("#blend")
            page.keyboard.press("Escape")
            assert page.inner_text("#title") == "Frustration"
            assert page.evaluate("last.result.percentages") == before
            page.click("#correct")
            page.locator("#fixes button").nth(1).click()
            assert page.evaluate("Array.from(taught.keys())") == ["Disappointment"]
        page.click("#clear")
        assert page.evaluate("""!last&&!ref&&!capture&&!job&&!taught.size&&
          !localStorage.length&&!sessionStorage.length&&!document.querySelector('#draft').value&&
          !document.querySelector('#transcript').textContent""")
        page.set_viewport_size({"width":390,"height":840})
        page.click("#samples button:nth-child(3)")
        assert page.evaluate("document.body.scrollWidth <= 390")
        page.click("#write")
        for text in ["  Can you list these names? CSV only.  ", "Return exactly five words.", "Repeat this verbatim."]:
            page.fill("#draft", text)
            page.click("#apply")
            assert page.text_content("#transcript") == text
            assert page.evaluate("document.getElementById('augmented').value ?? document.getElementById('augmented').textContent") == text
            page.click("#write")
        page.fill("#draft", "I feel frustrated and disappointed.")
        page.click("#apply")
        assert page.inner_text("#title") == "Mixed signals"
        assert page.locator(".signal strong").count() == 4
        page.click("#write")
        page.fill("#draft", "Like, I like tools like this.")
        page.click("#apply")
        for index, reason in [(0, "filler"), (2, "preference"), (4, "example")]:
            page.locator(".token").nth(index).click()
            assert reason in page.inner_text("#explain").lower()
        page.click("#edit")
        page.fill("#draft", "like do you even understand stand")
        page.click("#apply")
        assert page.evaluate("last.result.percentages[3]") == 0
        assert page.locator(".token").count() == 6
        page.click("#write")
        page.fill("#draft", "No rush, this is not bad.")
        page.click("#apply")
        assert page.inner_text("#title") == "Neutral"
        page.click("#write")
        original = "I'm frustrated and disappointed. Fix it right now."
        page.fill("#draft", original)
        page.click("#apply")
        adapted = page.input_value("#augmented")
        assert original not in adapted and "reliable alternative" in adapted and "verify" in adapted
        scores = page.evaluate("last.result.percentages")
        page.click("#preferences summary")
        page.select_option("#depth", "Technical")
        page.select_option("#structure", "Steps")
        assert "technical terms" in page.input_value("#augmented")
        assert "numbered steps" in page.input_value("#augmented")
        assert page.evaluate("document.body.scrollWidth <= 390")
        page.check("#original")
        assert page.input_value("#augmented") == original
        page.evaluate("""Object.defineProperty(navigator, 'clipboard', {
            value: { writeText: async t => { window.copiedText = t; } }
        })""")
        page.click("#copy")
        assert page.evaluate("window.copiedText") == original
        page.uncheck("#original")
        page.click("#copy")
        assert page.evaluate("window.copiedText") == page.input_value("#augmented")
        previous = page.input_value("#augmented")
        page.fill("#augmented", "Check the code without changing it.")
        page.click("#copy")
        assert page.evaluate("window.copiedText") == "Check the code without changing it."
        assert page.inner_text("#transcript") == original
        page.click("#restore")
        assert page.input_value("#augmented") == previous
        assert page.evaluate("last.result.percentages") == scores
        page.click("#edit")
        page.fill("#draft", "Please explain the algorithm")
        page.click("#apply")
        assert "technical terms" in page.input_value("#augmented")
        check_polish(page)
        page.click("#clear")
        assert not page.text_content("#planSummary") and not page.input_value("#augmented")
        page.click("#record")
        page.locator("body.live").wait_for()
        page.click("#cancel")
        assert page.evaluate("!capture && tracks.every(t=>t.readyState==='ended')")
        page.evaluate("""() => { navigator.mediaDevices.getUserMedia = async () => {
            throw new DOMException('denied','NotAllowedError')
        }}""")
        page.click("#record")
        page.locator("#error").wait_for()
        assert "blocked" in page.inner_text("#error")
        assert not external and not errors, (external, errors)
        print("PASS offline microphone, transcript, score, privacy and controls", expected)
    finally:
        browser.close()


with tempfile.TemporaryDirectory() as work, sync_playwright() as playwright:
    for source, emotion in CASES:
        exercise(playwright.chromium, Path(work) / "synthetic.wav", source, emotion)
