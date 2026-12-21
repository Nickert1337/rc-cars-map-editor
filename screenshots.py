"""Exercise the actual editor in headless Chromium and update the README images."""
import json
import threading

from playwright.sync_api import sync_playwright
from circuits import JOURNAL, ROOT, catalog
from fly import server
from terrain import World

OUT = ROOT / "docs" / "screenshots"


def exercise_quick(page):
    # Intercept the request locally. Never apply the scene or run RC Cars.
    requests = []

    def intercept(route):
        requests.append(route.request.post_data_json)
        route.fulfill(json=dict(quick=True, watching=True))

    page.route("**/quick", intercept)
    page.hover("#quick")
    assert page.is_visible("#target") and not page.is_visible("#target.invalid"), page.inner_text("#quickHint")
    page.screenshot(path=OUT / "quick-test.png")
    with page.expect_response("**/quick"):
        page.click("#quick")
    page.wait_for_function("() => !document.querySelector('#quick').disabled")
    assert len(requests) == 1
    data = requests[0]
    assert data["key"] == "Beach_1" and data["project"]["terrain"]
    assert set(data["project"]["changes"]) == {"cp_1", "Tonic2"}
    x, y, z, yaw = data["spawn"]
    assert -8 < x < -5 and -2 < y < 2 and -50 < z < -44 and 16 < yaw < 18, data["spawn"]
    assert page.is_disabled("#apply") and "2 markers" in page.inner_text("#dirty")
    page.mouse.move(720, 500)
    page.mouse.down(button="right")
    page.mouse.move(720, 240, steps=3)
    page.mouse.up(button="right")
    page.hover("#quick")
    assert page.is_visible("#target.invalid")
    page.click("#quick")
    assert "Aim the center" in page.inner_text("#toast") and len(requests) == 1
    page.click("#spawn")
    return data["project"]


def exercise_fence(page):
    # Reproduce both reported starts with the installed Urban 2 mesh.
    results = page.evaluate("""async () => {
        const {clearStart}=await import('./spawn.js');
        const {Vector3}=await import('./three.module.min.js');
        const model=await (await fetch('scene/Urban_2')).json();
        const xyz=Float32Array.from(model.xyz);
        function tryStart(x,y,z,yaw) {
            const a=yaw*Math.PI/180;
            return clearStart(model,xyz,new Vector3(x,y-.5,z),new Vector3(Math.sin(a),0,Math.cos(a)));
        }
        return [
            tryStart(7.67196,-.690187,.55143,81.031433),
            tryStart(9.267503,-.651206,-.529069,87.21938),
            tryStart(7.67196,-.690187,.55143,261.031433),
            tryStart(7.67196,3,.55143,81.031433)
        ];
    }""")
    for placement in results[:2]:
        assert placement and 0 < placement["back"] <= 3, results
        assert placement["point"]["x"] < 6.7 and -1.2 < placement["point"]["y"] < -1, results
    assert results[2]["back"] == 0 and results[3] is None


def exercise_tree(page):
    page.click("#sceneMode")
    page.mouse.click(720, 460)
    assert "group107" in page.inner_text("#meshSummary")
    page.select_option("#pickMode", "mesh")
    page.wait_for_selector("#frame", state="hidden")
    page.mouse.click(720, 460)
    page.wait_for_function("() => /#118[67]/.test(document.querySelector('#meshSummary').textContent)")
    page.click("#treeParent")
    assert "group107" in page.inner_text("#meshSummary")
    page.select_option("#pickMode", "auto")
    page.fill("#sceneSearch", "group107")
    assert page.locator("#sceneTree .node").count() == 4
    page.click("#spawn")
    page.click("#mesh-node-1185 .symbol")
    assert page.locator("#sceneTree .node").count() == 2
    page.click("#mesh-node-1185 .symbol")
    page.click("#mesh-node-1185 .label")
    page.wait_for_selector("#moveGrip")
    grip=page.locator("#moveGrip").bounding_box()
    assert abs(grip["x"]+grip["width"]/2-720)<2 and abs(grip["y"]+grip["height"]/2-461)<2
    page.keyboard.press("F2")
    page.fill("#renameText","Hay wagon")
    page.press("#renameText","Enter")
    assert "Hay wagon" in page.inner_text("#meshSummary")
    page.click("#undo")
    assert "group107" in page.inner_text("#meshSummary")
    page.click("#redo")
    page.fill("#sceneSearch", "Hay wagon")
    assert page.locator("#sceneTree .node").count() == 4
    page.fill("#sceneSearch", "")
    assert page.locator("#sceneTree").evaluate("el => el.scrollTop > 0")
    page.mouse.move(10, 10)
    page.wait_for_timeout(450)
    page.screenshot(path=OUT / "scene-tree.png")

    for selector, dx, dy in [("#moveGrip",40,6),("#liftGrip",0,-36),("#turnGrip",40,12),
                             ('[aria-label="Scale bottom right"]',40,20)]:
        handle=page.locator(selector)
        handle.hover()
        rect=handle.bounding_box()
        page.mouse.down()
        page.mouse.move(rect["x"]+rect["width"]/2+dx,rect["y"]+rect["height"]/2+dy,steps=3)
        assert page.inner_text("#frameValue")
        page.mouse.up()
        assert "680 vertices" in page.inner_text("#dirty")
        page.keyboard.press("Control+z")
        assert "0 vertices" in page.inner_text("#dirty")
    page.mouse.move(784, 466)
    page.mouse.down()
    page.mouse.move(700, 468, steps=3)
    assert "680 vertices" in page.inner_text("#dirty")
    page.keyboard.press("Escape")
    page.mouse.up()
    assert "0 vertices" in page.inner_text("#dirty")

    def apply_delta(value):
        page.fill("#moveX", value)
        page.click("#changeMesh button[type=submit]")

    # A selected descendant must not be transformed twice.
    page.click("#mesh-node-1186", modifiers=["Control"])
    assert "2 meshes" in page.inner_text("#meshDetails")
    apply_delta("14")
    assert "0 vertices" in page.inner_text("#dirty")
    assert "12-unit limit" in page.inner_text("#toast")
    page.fill("#moveZ", "0.25")
    apply_delta("0.5")
    assert "680 vertices" in page.inner_text("#dirty")
    page.click("#undo")
    assert "0 vertices" in page.inner_text("#dirty")
    page.click("#redo")
    with page.expect_download() as downloaded:
        page.click("#save")
    project = json.loads(downloaded.value.path().read_bytes())
    assert len(project["terrain"]) == 680
    assert project["labels"] == {"1185":"Hay wagon"}
    world = World(catalog()["Country_1"].read_bytes())
    for mid in (1186, 1187):
        _, _, first, points = world.parts[mid]
        for i, original in enumerate(points):
            saved = project["terrain"][str(first+i)]
            assert abs(saved[0]-original[0]-.5) < 1e-5 and abs(saved[2]-original[2]-.25) < 1e-5
    page.set_input_files("#file", downloaded.value.path())
    page.wait_for_function("() => document.querySelector('#toast').hidden")
    assert "680 vertices" in page.inner_text("#dirty")
    page.fill("#sceneSearch", "#1185")
    page.click("#mesh-node-1185 .label")
    assert "Hay wagon" in page.inner_text("#meshSummary")
    page.click("#treeReset")
    assert "0 vertices" in page.inner_text("#dirty")
    page.click("#mesh-node-1186")
    page.fill("#turnY", "10")
    page.fill("#meshScale", "95")
    apply_delta("0.1")
    assert "144 vertices" in page.inner_text("#dirty")
    page.click("#undo")
    page.click("#treeParent")
    page.keyboard.down("Shift")
    page.mouse.move(720, 460)
    page.mouse.down()
    page.mouse.move(766, 482, steps=4)
    page.mouse.up()
    page.keyboard.up("Shift")
    assert "680 vertices" in page.inner_text("#dirty")
    page.keyboard.press("Control+z")
    assert "0 vertices" in page.inner_text("#dirty")


def exercise_city(page, ready, capture):
    # Follow the road height through sloped sections and the double-level crossing.
    conflicts = page.evaluate("""async()=>{
      const {makeCity,examples}=await import('./city.js');
      const T=await import('./three.module.min.js');
      const {cityCollision,driver,suspension,shoppers}=await import('./city-drive.js');
      const results=[];
      for(const key of Object.keys(examples)){
        const m=makeCity(key);
        const curve=new T.CatmullRomCurve3(m.route.map(n=>new T.Vector3(...m.markers[n].slice(0,3))),true);
        const p=new T.Vector3(),probe=cityCollision(m,m.xyz),conflicts=new Set();
        const step=suspension(probe);
        let y=m.markers.cp_1[1]-.08,flight=0;
        for(let i=0;i<1600;i++){
          curve.getPointAt(i/1600,p);
          const n=step(p.x,y,p.z,curve.getLength()/(1600*5.5));
          if(n.airborne)flight++;
          if(n.hit||Math.abs(n.floor-(p.y-.08))>.23){
            conflicts.add((n.hit||'height')+' '+Math.round(p.x)+' '+Math.round(p.z));
            y=p.y-.08;
          }else y=n.floor;
        }
        if(key==='City_1'&&flight<28)results.push('No flight over barge');
        if(m.shoppers.length){
          const crowd=shoppers(m,m.xyz),a=crowd.actors[0];
          const test=cityCollision(m,m.xyz,crowd);
          const center=a.home.getCenter(new T.Vector3());
          if(test(center.x,0,center.z).hit!==a.name)results.push('Shopper missing');
          crowd.walk(2.9);
          const moved=a.bounds.getCenter(new T.Vector3());
          if(test(moved.x,0,moved.z).hit!==a.name||test(center.x,0,center.z).hit===a.name)
            results.push('Shopper did not cross');
        }
        if(conflicts.size)results.push([key,...conflicts]);
        if(key==='City_3'&&!(probe(1.84,0,7).floor<.1&&probe(1.84,2.24,7).floor>2.2))
          results.push('Rail crossing heights');
        const stunt=driver(m,m.xyz,m.practice.start);
        if(key==='City_1'){
          for(let tick=0;tick<200&&stunt.position.x>-6;tick++){
            const hit=stunt.advance(1/60,1,0);
            if(hit){results.push('Could not land '+hit);break}
          }
          if(stunt.position.x>-6||stunt.position.y>.1)results.push('Jump short');
        }
        const start=m.markers.Player;
        function drive(xyz){
          const car=driver(m,xyz,start);
          let hit;
          for(let j=0;j<600&&!hit;j++)hit=car.advance(.05,1,0);
          if(hit!=='Chicane barrier')results.push([key,hit]);
          return start[2]-car.position.z;
        }
        const moved=m.xyz.slice();
        const [,first,count]=m.parts.find(([name])=>name==='Chicane barrier');
        const center=new T.Box3().setFromArray(moved.slice(3*first,3*(first+count))).getCenter(p);
        for(let i=first;i<first+count;i++){
          moved[i*3]+=start[0]-center.x;
          moved[i*3+2]+=start[2]-1.6-center.z;
        }
        if(!(drive(m.xyz)>5&&drive(moved)<1.2))results.push(key+' barrier did not move');
      }
      return results;
    }""")
    assert not conflicts, conflicts
    def intercept_city(route):
        route.fulfill(json=dict(quick=False, watching=False))

    page.route("**/quick-city", intercept_city)
    for i, title in enumerate(("Canal Loop", "Market Square", "Last Tram"), 1):
        key = f"City_{i}"
        page.click("#sceneMode")
        page.select_option("#track", key)
        ready(key)
        assert page.inner_text("#demoTitle") == title
        assert page.is_hidden("#playtest") and page.is_disabled("#apply") and page.is_disabled("#quick")
        assert "from RC Cars" in page.inner_text("#textureStatus")
        assert page.is_enabled("#installCity") and page.is_enabled("#cityQuick")
        capture("city-" + str(i))
        with page.expect_response("**/quick-city") as quick:
            page.click("#cityQuick")
        data = quick.value.request.post_data_json
        assert data["key"] == "Urban_2" and data["city"]["track"] == key + ".sb"
        assert len(data["spawn"]) == 4 and len(data["city"]["triangles"]) > 30000
        page.wait_for_function("() => !document.querySelector('#cityQuick').disabled")
        page.click("#drive")
        assert page.inner_text("#drive") == "Stop driving"
        page.keyboard.down("w")
        page.wait_for_timeout(650)
        page.keyboard.up("w")
        page.keyboard.press("r")
        page.keyboard.press("Escape")
        assert page.inner_text("#drive") == "Drive in editor"
        page.click("#practice")
        assert page.inner_text("#drive") == "Stop driving"
        capture("stunt-" + str(i))
        page.keyboard.press("Escape")
        page.click("#ride")
        page.wait_for_function("() => document.querySelector('#rideProgress').value > 0.01")
        page.keyboard.press("Escape")
        assert page.is_hidden("#rideProgress")
    page.click("#sceneMode")
    page.fill("#sceneSearch", "Blue tram")
    page.locator("#sceneTree .label").filter(has_text="Blue tram").click()
    page.fill("#moveX", ".3")
    page.click("#changeMesh button[type=submit]")
    with page.expect_download() as downloaded:
        page.click("#save")
    project = json.loads(downloaded.value.path().read_bytes())
    assert project["track"] == "City_3.sb" and project["terrain"]
    page.select_option("#track", "City_1")
    ready("City_1")
    page.set_input_files("#file", downloaded.value.path())
    ready("City_3")
    assert str(len(project["terrain"])) + " vertices" in page.inner_text("#dirty")
    page.select_option("#track", "Beach_1")
    ready("Beach_1")
    assert page.is_visible("#playtest") and page.is_enabled("#quick")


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
    assert page.is_visible("#scenePanel") and page.is_visible("#sceneKeys")
    page.click("#terrainMode")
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
    tested = exercise_quick(page)
    with page.expect_download() as downloaded:
        page.click("#save")
    project = json.loads(downloaded.value.path().read_bytes())
    assert project == tested
    assert project["terrain"] and set(project["changes"]) == {"cp_1", "Tonic2"}
    assert project["changes"]["cp_1"][3] == 30
    assert page.is_enabled("#apply")
    page.set_input_files("#file", downloaded.value.path())
    page.wait_for_function("() => document.querySelector('#toast').hidden")
    ready("Beach_1")
    assert "2 markers" in page.inner_text("#dirty")
    exercise_fence(page)
    page.select_option("#track", "Urban_2")
    ready("Urban_2")
    # The game's Urban 2 preview shows the concrete pillar left of the fence
    # when approaching from the starting side. Check picking as well as rendering.
    page.mouse.move(570, 410)
    page.wait_for_function("() => document.querySelector('#meshName').textContent.includes('polySurface4071')")
    page.click("#objectMode")
    can = page.locator('.pin[data-name="Banka1"]')
    page.wait_for_function("""() => {
        const x=document.querySelector('.pin[data-name="Banka1"]').getBoundingClientRect().x;
        return x>0 && x<710;
    }""")
    assert can.is_visible()
    page.click("#terrainMode")
    page.hover("#quick")
    assert "back for clearance" in page.inner_text("#quickHint"), page.inner_text("#quickHint")
    assert page.locator("#target").bounding_box()["y"] > 450
    page.screenshot(path=OUT / "fence-clearance.png")
    # Moving down the overhead map increases raw game Z.
    mini = page.locator("#mini").bounding_box()
    def jump(fraction):
        page.mouse.click(mini["x"]+mini["width"]/2, mini["y"]+mini["height"]*fraction)
        page.wait_for_timeout(300)
        return float(page.inner_text("#coords").split("Z ")[1])
    assert jump(.3) < jump(.7)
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
    page.uncheck("#coll")
    page.check("#textures")
    page.locator("#opacity").evaluate("el => { el.value = 20; el.dispatchEvent(new Event('input')) }")
    exercise_tree(page)
    exercise_city(page, ready, capture)
    assert not errors, errors


def main():
    if JOURNAL.exists():
        raise SystemExit("Restore the active variant before refreshing screenshots.")
    OUT.mkdir(exist_ok=True, parents=True)
    with server() as httpd, sync_playwright() as pw:
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            browser = pw.chromium.launch(headless=True, args=["--enable-gpu", "--enable-unsafe-swiftshader"])
            page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="en-US", accept_downloads=True)
            page.route("**/*", lambda route: route.continue_() if route.request.method == "GET" else route.abort())
            exercise(page, httpd.url)
        finally:
            httpd.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
