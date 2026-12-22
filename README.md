# RC Cars Map Editor

Fly through the ten original **RC Cars** tracks and [three Amsterdam examples](#amsterdam-examples), sculpt the road, move checkpoints and place world objects in one 3D editor for Windows.

**Bring your own game.** You need a purchased, installed copy of RC Cars. This project targets the Steam edition. The editor reads the scenes, textures and baked lighting from your installation. The repository includes editor code and interface screenshots. It contains no game binaries, scene files or standalone textures.

![The Scene workspace with the Country 1 wagon selected and transform handles visible](docs/screenshots/scene-tree.png)

## Install

1. Install RC Cars through Steam and run it once. Quit the game.
2. Install 64-bit Python 3.11 or newer with Tk and the Windows Python launcher, plus Node.js with npm. Use Chrome or Edge with WebGL 2.
3. For game textures, also install **32-bit Python 3.10** alongside your main Python. The game library is 32-bit. Only the texture helper uses this interpreter. Without it, you can edit the scene using fallback colors.
4. Run these commands in PowerShell.

```powershell
git clone https://github.com/Nickert1337/rc-cars-map-editor.git
Set-Location rc-cars-map-editor
python -m pip install -r requirements.txt
npm.cmd ci
py -3.10-32 -c "import struct; print(struct.calcsize('P') * 8)"
python fly.py
```

The check should print `32`. If you skip textures, omit the `py -3.10-32` check. For later sessions, double-click [Editor 3D.cmd](./Editor%203D.cmd). The editor opens a browser window and serves the scene locally on the loopback interface. Closing the window lets the server expire after ten idle minutes.

The default location is `C:\Program Files (x86)\Steam\steamapps\common\RCCars`. If your Steam library is elsewhere, set `RCCARS_DIR` to the directory containing `RCCars.exe` and launch from the same shell.

```powershell
$env:RCCARS_DIR = 'D:\SteamLibrary\steamapps\common\RCCars'
python fly.py
```

### Camera performance

The launcher uses a dedicated Chrome or Edge profile under `%LOCALAPPDATA%\RC Cars Map Editor` and requests Direct3D 11. Your everyday browser can keep its own settings. Press **F3** while flying or click the graphics adapter in the header to inspect frame times, render resolution, visible triangles and draw calls. The editor stops rendering when idle.

**Auto** reduces the pixel count on a software renderer. **Performance** limits the resolution on any adapter. **Full resolution** uses the normal device scale up to 1.7. These settings affect only the viewport. The exported mesh stays the same.

## Amsterdam examples

Open **Amsterdam · Examples** in the circuit list. The [City generator](city.js) builds three fictional courses with editable meshes, checkpoints and player starts. The [material loader](city-art.js) reads street, brick, wood, water, foliage and other textures from your local game. The texture status shows how many came from RC Cars. Signs, window details and lighting use editor artwork. A fallback is available when the game texture helper is missing.

| Course | Challenge | Practice from the right panel |
| --- | --- | --- |
| [City 1 · Canal Loop](docs/screenshots/city-1.png) | Descend to the wharf, return through a warehouse above the same road, then cross a flower market and a dig site. | Pick one of nine starts, then choose **Section in RC Cars**. |
| [City 2 · Market Square](docs/screenshots/city-2.png) | Dodge shoppers, dive under two market counters and climb the loading dock. | [Apple stand](docs/screenshots/stunt-2.png) lines you up with the apple stand. Watch the legs of the counter. |
| [City 3 · Last Tram](docs/screenshots/city-3.png) | Race under the flyover, weave through a bike shop and cross above the tram tracks. | [Bike shop](docs/screenshots/stunt-3.png) starts outside the entrance. Steer between the displays. |

### Canal Loop driving prototype

![The warehouse crossing above the low wharf in Canal Loop](docs/screenshots/city-1.png)

Layout 9 closes the [gap beside the warehouse arch](docs/screenshots/canal-m013.png) from the low quay. The high road now meets the brick piers on both banks. The wooden approaches follow the curved quay. The [dockside crane](docs/screenshots/canal-crane.png) stands on its own loading apron across from the barge. The [eastern pier](docs/screenshots/canal-frontage.png) leads towards a row of stepped gables, warehouses, shops and shuttered homes. Older projects retain their saved geometry. Select City 1 from the circuit list to load the latest version.

![Barge jump between the loading quay and canal houses](docs/screenshots/canal-jump.png)

The road has uneven cobbles, drainage channels, staggered rises, banked turns and dirt ruts. Both the exported collision geometry and the editor use the new surface. The [Canal material atlas](art/README.md) supplies paving, brick, oak and stone.

Choose **Drive in browser** to try your edits immediately. For the installed game, see [Driving controls](#driving-controls). The prototype follows a 590-unit route through 11 gates with about eight units of elevation change. The clock starts at the first gate. The white ring on the minimap marks the next gate. Return through the start after gate 11 to record a lap. Press **Backspace** to recover at the last gate with the clock running, **R** to restart or **Esc** to fly again.

The continuous main route needs no jump. Orange dashes on the minimap show three optional cuts. They rejoin the course before the next gate.

| Practice section | Line to try |
| --- | --- |
| [Wharf cellars](docs/screenshots/canal-cellars.png) | Follow the low quay past the spilled cargo and through the brick arch. |
| [Barge jump](docs/screenshots/stunt-1.png) | Carry speed over the pallet ramp to land on the barge. The longer route follows the pontoons. |
| [Timber pier](docs/screenshots/canal-pier.png) | Line up between the piles to bypass the climb around the eastern hill. |
| [Warehouse](docs/screenshots/canal-warehouse.png) | Cross the upper floor between the coffee crates and the raised pallet. |
| [Flower market](docs/screenshots/canal-market.png) | Slip under a counter or steer around the shoppers on the descent. |
| [Drain pipe](docs/screenshots/canal-pipe.png) | Aim for the pipe or take the wide bank past the excavator. |
| [Cobbled drains](docs/screenshots/canal-drains.png) | Cross the drainage channels at an angle on the descent. |
| [East quay rollers](docs/screenshots/canal-rollers.png) | Thread between the staggered crests along the quay. |
| [Rutted bank](docs/screenshots/canal-ruts.png) | Follow the shallow line around the ridges on the dirt bank. |

The current Canal Loop places signs, market stalls, loose bricks, lamps and crates against the road triangles. Their initial heights account for the camber and both levels of the warehouse crossing. Moving static meshes or sculpting the road later leaves the other meshes in place.

The practice menu, chase buggy, lap clock and shortcut hints are editor aids. The generated track has editable road sections, physical branches and normal RC Cars gates.

### Market Square and Last Tram

![Market Square with striped market stalls, fruit crates and a slalom](docs/screenshots/city-2.png)

![Last Tram with a raised crossing and clock tower](docs/screenshots/city-3.png)

### Driving controls

**Drive in browser** starts at Player on both installed tracks and City projects. This is the default mode. It uses your current terrain and markers, including unsaved edits, without launching Steam or changing the installed scene. You can also drive the open project while its City export occupies Urban 2.

| Key | Action |
| --- | --- |
| W / S or ↑ / ↓ | Accelerate, brake and reverse |
| A / D or ← / → | Steer |
| Space | Handbrake and slide |
| C | Switch between chase and hood views |
| Backspace | Recover at the last gate during a timed run |
| R | Restart at Player or the selected practice point |
| Esc | Return to your editing view |

![Driving an installed course in the browser](docs/screenshots/browser-drive.png)

The browser runs its own vehicle model at 120 simulation steps per second. It samples four wheel heights, models sideways grip, follows slopes and carries launch velocity across gaps. The readout shows speed in scene units per second, jump time and collisions. The driver checks edited solid meshes, collision shapes and City shoppers. Installed tracks' dynamic instances remain editor markers. Handling, contacts and timing can differ from RC Cars. Use the installed game for final validation.

**Start line in RC Cars** starts an actual City race directly at the first gate, aligned with its heading. Back up Urban 2 first and quit any running game. Open the minimized window from the taskbar. Quit the game to finish the test.

**If the car keeps bouncing on flat ground or barely accelerates**, set the frame rate limit in RC Cars to **60 FPS** and restart the race. In a native test on a flat concrete surface made of two triangles, changing `FPS_Limit` from 0 to 60 stopped the bouncing. The editor uses the installed game's settings for native races. This limit does not affect the browser preview.

- With a City export installed, this uses **the installed version**, even if the open project differs. The start is temporary. The editor also adapts older checkpoint lists and icons for this race. Quitting restores the exact installed export.
- With Urban 2 free, the editor temporarily exports the current City project, including unsaved edits. Quitting restores Urban 2.
- For a different starting point with Urban 2 free, select **RC Cars · native**. **Drive in RC Cars** uses Player. **Section in RC Cars** uses the practice start. Both launch minimized and restore the slot on exit.

During a preview, **Start here in RC Cars** starts a fresh race at the car's current ground position and heading. Land first. The launch leaves your project start unchanged. The game initializes its own speed, lap counter and NPCs.

**Preview lap** follows the gate and waypoint curve at a steady speed with shoppers at their initial positions. It stops at obstacles. Enable **Route and gates** to see where to adjust the route after moving a mesh. **Save as…** stores your edits in a JSON project. Older projects reopen with their original layout.

### Try a City export

Older City exports can crash at `0x00493280` on icon `ACP10` or stop in the console with `TOO MANY CHECKPOINTS` and map error 40. New exports use up to seven race gates and retain the other positions as route waypoints. The browser keeps the full gate list. **Start line in RC Cars** converts old exports temporarily. To launch directly from Steam, restore Urban 2 and export again with this version first.

New Canal Loop exports assign the game's stone and wood surface types to the custom paving, masonry and timber. All three City tracks keep the checkered paint out of wheel collisions in both driving modes. The posts and overhead sign remain solid. To update an older installation, save the project, quit RC Cars, restore Urban 2 and export the saved project again.

The export is experimental. Back up Urban 2, save your project and quit RC Cars first. The editor uses the installed **Urban 2** slot for one City at a time. Keep `active-variant.json` until the original has been restored.

- **Test quick** temporarily exports your edits and requests a minimized race. Hover over the button to inspect the proposed start. If the camera has no usable target, City uses Player. Quit the game to restore Urban 2 automatically.
- **Export to Urban 2** installs the current scene until you restore it. Choose **Watch Steam launch** and follow the [Steam setup](e2e/README.md), or select Urban 2 in the game. Quit RC Cars, then choose **Restore Urban 2**. If the editor has been closed, reopen it from the same directory and use **Restore original**.

The export includes solid meshes, the collision grid, game material references, lighting, Player and the route. Current City layouts reference the installed `Man` and `Woman` actors. The editor loads their beach outfits from `RCCarsDB/people.sb` and the local texture library. The in-editor walk and collision bounds are approximations. The export only places native instances. Older saved layouts keep their original static figures. The original slot supplies sounds and shortcut metadata. The exporter does not rebuild AI splines or the minimap. Lighting and signs can look different in RC Cars. The automated checks verify the scene file and recovery. Confirm driving and appearance in the game before relying on an export.

## Make a track variant

1. Select **Beach 1**. The editor opens in **Scene**, the main workspace for static scenery. Right-drag to look around. Fly with **WASD**, descend with **Q**, ascend with **E** and hold **Shift** to move faster. Press **F** to center the selection or approach the surface under the pointer. Click the minimap to jump to a location.
2. On **Terrain**, enable **Wireframe**. Choose **Raise** and briefly hold the left mouse button over the road. **Lower**, **Level**, **Move** and **Reset** change existing vertices. Increase the brush radius if the nearest vertices are outside the brush.
3. On **Dynamic**, select a pin or use the lists. Choose **Go to** for a close view. Drag a pin to move it horizontally at its current height. **Shift-click** a surface to place the selection at the hit point, including its height. Edit X, Y, Z and yaw in degrees, then choose **Apply values**. **Reset** restores the selected marker.
4. Use **Ctrl+Z** and **Ctrl+Y** to undo and redo terrain, mesh and marker changes together. **Save as…** downloads a JSON project. **Open project** reloads it against the same source track. Saving leaves the installed track untouched.

![Beach 1 with terrain brushes and game lighting](docs/screenshots/terrain.png)

![Editing checkpoint cp_1 on Beach 1 with coordinate and yaw controls](docs/screenshots/checkpoints.png)

**Top view** gives you a map overview inside the same editor. Filter the list to isolate checkpoints (gold), waypoints (teal), the player start (orange) or world objects (purple). Pins remain visible through nearby scenery. Use the list to pick overlapping pins.

![Urban 1 from above with the world object filter and Banka1 selected](docs/screenshots/objects.png)

## Inspect scenery and collision shapes

Hover over scenery to see the mesh name, parent group, ID and triangle count. Use **Find mesh** to search these details and fly to a part. Static scenery can consist of multiple meshes. **Dynamic** contains movable instances, the player start and race markers.

On **Country 1**, search for `group107` and choose **Go to mesh**. The wooden wagon has a detailed visible mesh and a simpler collision shape. The two hay bales belong to another group. The cyan overlay starts at 20% opacity. Use **Shape opacity** to adjust it or turn off **Collision shapes** to hide these surfaces and exclude them from brush edits. **Collision meshes only** filters out decorative meshes. Normal textured surfaces such as roads can also be solid.

![The visible wagon and its translucent cyan collision shape on Country 1](docs/screenshots/collision.png)

## Edit groups and meshes

In **Scene**, expand groups with their arrows or search for a name or ID such as `#1185`. Solid diamonds indicate meshes and cyan outlines indicate separate collision shapes. One click on a row highlights and centers the selection. Clicking an arrow only expands or collapses the branch.

In the viewport, **Pick → Auto** selects a mesh together with its paired collision shape when the parent contains exactly that pair. Use **Mesh** for a single part or **Group** for the enclosing group. The footer lists the main shortcuts.

| Control | Action |
|---|---|
| Left-drag an object or the center handle | Move horizontally |
| Drag a corner | Scale uniformly around the selection center |
| Drag the round arrow above the selection | Rotate around Y. Hold Shift to snap to 15° |
| Drag the blue side handle | Change height |
| Shift-drag | Move the current selection even with the pointer away from it |
| Esc | Cancel the current drag or clear the selection |
| F2 or Rename | Set a project display name for one group or mesh |
| F | Center the selection |

Names are saved in the project JSON. Search accepts original names, custom names and IDs. Leave the name blank to restore the original label. Renaming leaves the installed scene and the game's own object references unchanged.

To move the wagon on Country 1, select **group107**. This includes the visible body and its collision shape. To take the hay bales along, search for `SENO95` and `SENO96` and **Ctrl-click** each one. The selection survives search changes. Use **Clear** to deselect everything.

- To make precise adjustments, enter relative X, Y and Z offsets, a Y rotation in degrees or a uniform scale percentage. Choose **Apply transform**. Rotation and scale use the center of the combined bounding box. The fields then return to their defaults.
- Selecting a group includes all its descendants, even hidden collision shapes. A mesh selected twice through different groups moves only once. Selecting an individual mesh leaves its siblings in place.
- **Reset** restores all selected vertices to their original positions, including any previous brush edits. Use **Ctrl+Z** to reverse just the last change. A transform that exceeds the 12-unit displacement limit for even one vertex is rejected as a whole.

The minimap and **Top view** share the same orientation. X increases to the right and Z increases downward. Projects saved with the older mirrored viewport open with their original game coordinates. No conversion is needed.

## Play and restore

**Back up your original track before experimenting.** Both quick tests and manual application can change an installed track on disk. They require write access to the game directory.

### Start a race at the camera target

1. Leave Steam running, quit RC Cars and restore any applied variant. Aim the center of the view at an open stretch of road.
2. Hover over **Test quick** on the right. The gold target shows where the car will start. If a fence or other obstacle is too close, the target can move back up to three game units in half-unit steps. Red means no suitable start was found. Aim at open ground or turn away from the obstruction.
3. Click **Test quick**. The editor uses your current changes, including unsaved edits, and temporarily sets the player start half a unit above the target, facing the camera's horizontal direction. The project keeps its original start and undo history.
4. Open RC Cars from the taskbar to drive. Quit the game to restore the installed track automatically. Save your project separately to keep the edits.

The editor requests a minimized window without activation. The game or Steam can still take focus. The placement check samples ground under four wheel positions and checks a box around the car extending 2.25 units ahead. It includes edited collidable meshes and hidden collision shapes. These dimensions are estimates. Dynamic objects and the rest of the driving route are outside the check.

![Test quick with a target on Beach 1 and the projected start coordinates](docs/screenshots/quick-test.png)

![The adjusted quick start in front of the metal fence on Urban 2](docs/screenshots/fence-clearance.png)

### Apply a variant manually

1. Save your project, quit RC Cars and choose **Apply to game**. Confirm the track name.
2. Start a normal race on that track, or follow the [Steam playtest setup](e2e/README.md) and choose **Watch Steam launch**. Click **Play** yourself when prompted. The editor waits in the background.
3. Quit RC Cars through its menu and choose **Restore original**. Restore before editing another variant, updating the game or verifying files through Steam.

Keep `active-variant.json` in the editor directory until restoration succeeds. It contains the recovery data for the one active variant. Closing the editor leaves that variant installed. Reopen the same editor folder to restore it. If the scene has changed externally, keep your backup and recovery file and investigate before applying anything else.

## Scope and limits

- For installed tracks, editing is limited to existing geometry and markers. City generates its own geometry and reuses an existing slot.
- **Game textures** and **Baked lighting** are independent view controls when textures are available. The preview uses a procedural sky, static water and simplified transparency. Movable instances appear as pins. The game renders their actual models.
- The dotted route and gate outlines are guides. Changing a checkpoint does not move separately modeled decorations or rebuild AI paths, shortcut zones or lighting.
- Terrain editing is experimental. Applying changes updates triangle normals, bounds and the collision index. Large deformations can still cause gaps, overlaps and incorrect collisions. Each vertex can move up to 12 game units. **Selected mesh only** can open seams. **Collidable meshes only** filters whole meshes and cannot guarantee that a particular face is drivable.

See [scene format notes](docs/scene-format.md) for the track structure and [testing instructions](e2e/README.md) for race checks.

## Development

Use English for documentation, interface text and commit messages. Run the tests and refresh the screenshots after changes. The screenshot script uses a headless browser, blocks write requests and leaves the game closed.

```powershell
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
python -m unittest discover -v
npm.cmd run screenshots
```

The full suite needs the local game and the 32-bit texture helper. The City round-trip test uses a temporary copy of Urban 2 and a private recovery journal. Review the images in `docs/screenshots` and commit updated images with the change. Keep local projects, recovery files, Steam configuration, game data and run reports out of Git.
