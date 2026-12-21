"""Exercise the actual editor in headless Chromium and update the README images."""
import json
import threading

from playwright.sync_api import sync_playwright
from circuits import JOURNAL, ROOT
from fly import server

OUT = ROOT / "docs" / "screenshots"


def exercise(page, url):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on("dialog", lambda dialog: dialog.accept())
    page.set_default_timeout(30000)
    page.goto(url)

    def ready(name):
        page.wait_for_function("""name => {
          const status = document.querySelector('#textureStatus').textContent;
          const [a,b] = status.split(' / ').map(s => parseInt(s));
          return a > 0 && a === b && document.querySelector('#track').value === name &&
            document.querySelector('#toast').hidden;
        }""", arg=name)
        page.wait_for_timeout(450)
        print(name, page.inner_text("#textureStatus"), flush=True)

    def capture(name):
        page.mouse.move(10, 10)
        page.wait_for_timeout(350)
        page.screenshot(path=OUT / (name + ".png"))

    ready("Beach_1")
    capture("terrain")
    clip = dict(x=370, y=280, width=660, height=300)
    original = page.screenshot(clip=clip)
    for toggle in ["lights", "textures"]:
        page.uncheck("#" + toggle)
        page.wait_for_timeout(250)
        assert page.screenshot(clip=clip) != original
        page.check("#" + toggle)
        page.wait_for_timeout(250)
        assert page.screenshot(clip=clip) == original

    page.click("#objectMode")
    page.select_option("#selection", "cp_1")
    page.click("#locate")
    capture("checkpoints")
    page.fill("#yaw", "30")
    page.click("#transform button")
    page.select_option("#category", "Object")
    page.select_option("#selection", "Tonic2")
    page.click("#locate")
    page.wait_for_timeout(350)
    pin = page.locator(".pin.selected")
    x, y = float(page.input_value("#posX")), float(page.input_value("#posY"))
    pin.hover()
    page.mouse.down()
    page.mouse.move(840, 480, steps=6)
    page.mouse.up()
    assert float(page.input_value("#posX")) != x and float(page.input_value("#posY")) == y
    page.click("#undo")
    assert float(page.input_value("#posX")) == x
    page.click("#redo")
    assert float(page.input_value("#posX")) != x
    page.click("#terrainMode")
    page.click("#spawn")
    page.click("[data-tool=raise]")
    page.mouse.move(720, 535)
    page.mouse.down()
    page.wait_for_timeout(400)
    page.mouse.up()
    page.mouse.move(10, 10)
    page.wait_for_timeout(250)
    assert page.screenshot(clip=clip) != original
    page.click("#undo")
    assert "0 vertices" in page.inner_text("#dirty")
    page.click("#redo")
    with page.expect_download() as downloaded:
        page.click("#save")
    project = json.loads(downloaded.value.path().read_bytes())
    assert project["terrain"] and set(project["changes"]) == {"cp_1", "Tonic2"}
    assert project["changes"]["cp_1"][3] == 30
    assert page.is_enabled("#apply")
    page.set_input_files("#file", downloaded.value.path())
    page.wait_for_function("() => document.querySelector('#toast').hidden")
    ready("Beach_1")
    assert "2 markers" in page.inner_text("#dirty")
    for name in ("Country_3", "Urban_1"):
        with page.expect_response(lambda r: r.url.endswith("/surfaces/" + name)):
            page.select_option("#track", name)
        ready(name)
    page.click("#above")
    page.click("#objectMode")
    page.select_option("#category", "Object")
    capture("objects")

    page.click("#terrainMode")
    with page.expect_response(lambda r: r.url.endswith("/surfaces/Country_1")):
        page.select_option("#track", "Country_1")
    ready("Country_1")
    page.click("#findMesh")
    page.fill("#meshSearch", "group107")
    assert page.locator("#meshList option").count() == 2
    page.click("#goMesh")
    page.mouse.move(720, 460)
    page.wait_for_function("() => document.querySelector('#shapeInfo').textContent.includes('CONSTR_telaga')")
    assert "NC_telega" in page.inner_text("#meshName")
    assert page.inner_text("#shapeCount") == "121"
    page.wait_for_timeout(350)
    page.screenshot(path=OUT / "collision.png")
    shell = page.screenshot(clip=clip)
    page.uncheck("#shapes")
    assert page.is_disabled("#opacity")
    page.mouse.move(720, 460)
    page.wait_for_timeout(350)
    assert not page.inner_text("#shapeInfo")
    assert "NC_telega" in page.inner_text("#meshName")
    assert page.screenshot(clip=clip) != shell
    page.check("#shapes")
    page.locator("#opacity").press("End")
    page.wait_for_timeout(350)
    assert page.inner_text("#opacityValue") == "100%"
    assert page.screenshot(clip=clip) != shell
    page.check("#coll")
    page.uncheck("#textures")
    page.mouse.move(720, 460)
    page.wait_for_timeout(350)
    assert "CONSTR_telaga" in page.inner_text("#shapeInfo")
    assert "NC_telega" not in page.inner_text("#meshName")
    assert "0 vertices" in page.inner_text("#dirty")
    assert not errors, errors


def main():
    if JOURNAL.exists():
        raise SystemExit("Restore the active variant before refreshing screenshots.")
    OUT.mkdir(exist_ok=True, parents=True)
    with server() as httpd, sync_playwright() as pw:
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            browser = pw.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader"])
            page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="en-US", accept_downloads=True)
            page.route("**/*", lambda route: route.continue_() if route.request.method == "GET" else route.abort())
            exercise(page, httpd.url)
        finally:
            httpd.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
