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


def check_prompt_controls(page):
    # Exercise exact text, including code, line breaks and a negative constraint.
    original = "Fix the <input> handler, but don't change the API.\n  x = a && b;  "
    page.click("#write")
    page.fill("#draft", original)
    page.click("#apply")
    assert page.text_content("#transcript") == original
    assert page.text_content("#augmented").startswith(original + "\n\n")
    page.locator(".token").first.focus()
    page.keyboard.press("ArrowRight")
    page.keyboard.press("Enter")
    assert "the" in page.inner_text("#explain")
    page.click("#prefs")
    page.select_option("#length", label="Brief")
    page.select_option("#structure", label="Steps")
    page.click("#useStyle")
    adapted = original + "\n\nKeep the answer brief. Use numbered steps."
    assert page.text_content("#augmented") == adapted
    # Inspect the clipboard argument without replacing the tester's clipboard.
    page.evaluate("""() => Object.defineProperty(navigator, 'clipboard', {
        configurable: true, value: { writeText: async text => { window.copied = text } }
    })""")
    page.click("#copy")
    assert page.evaluate("window.copied") == adapted
    page.click(".switch")
    page.click("#copy")
    assert page.evaluate("window.copied") == original
    assert page.text_content("#augmented") == original
    page.click("#hide")
    assert page.text_content("#transcript") == original
    assert page.is_hidden("#breakdown")
    page.click("#hide")
    page.click(".switch")
    assert page.text_content("#augmented") == adapted
    page.evaluate("() => { delete navigator.clipboard; delete window.copied }")
    page.click("#choose")
    page.click("#choices button:first-child")
    assert page.is_visible("#sampleResponse")
    page.click("#clear")
    assert page.text_content("#augmented") == ""
    assert page.text_content("#transcript") == ""
    assert not page.is_checked("#only")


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
        page.click("#hide")
        page.click("#correct")
        page.locator("#fixes button").first.click()
        assert page.inner_text("#title") == "Frustration"
        page.click("#clear")
        assert page.evaluate("""!last&&!ref&&!capture&&!job&&!taught.size&&
          !localStorage.length&&!sessionStorage.length&&!document.querySelector('#draft').value&&
          !document.querySelector('#transcript').textContent""")
        check_prompt_controls(page)
        page.set_viewport_size({"width":390,"height":840})
        page.click("#samples button:nth-child(3)")
        assert page.evaluate("document.body.scrollWidth <= 390")
        page.click("#write")
        page.fill("#draft", "No rush, this is not bad.")
        page.click("#apply")
        assert page.inner_text("#title") == "Neutral"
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
