# RC Cars playtests

**Watch Steam launch** uses watch mode. It waits for you to start the game through Steam. It never brings a window to the foreground or sends input. Steam or the game can take focus when you choose Play.

## Test quick

Use [Test quick](../README.md#start-a-race-at-the-camera-target) to drive from the camera target. This button starts `RCCars.exe -dev -debug=5` directly with a temporary `Map` command in `debug.gm`. It requests a minimized window without activation. It needs no Steam launch option changes. The editor sends no input and collects no screenshots or HUD evidence in this mode. While the editor is open, it checks the launched game's dialogs for an access violation during status updates. If detected, the address remains in the playtest panel after cleanup. A dialog closed between updates may be missed.

The editor refuses to replace an existing `debug.gm` or applied variant. A background thread waits for the game process to exit and then restores the track and removes its own unchanged script, even if the browser has closed. Avoid stopping Python during a test. If recovery is interrupted, quit RC Cars, keep `active-variant.json` and use **Restore original** in the same editor folder. Check any remaining `debug.gm` before moving it aside. A quick test writes just one line such as `Map Beach_1`.

## City courses

City uses the Urban 2 slot. For a passive race check, save the project, back up the original, choose **Export to Urban 2**, then **Watch Steam launch**. Click Play in Steam. After quitting the race and game, choose **Restore Urban 2**. The HUD check confirms a race started. Inspect the jump, counters, shop and collision behavior manually. The moving shoppers are an editor preview feature.

**Start line in RC Cars** uses the first gate's horizontal coordinates and yaw. City gates sit 0.08 units above the road, so the Player pivot is placed 0.4 units above the gate. The command starts the game directly with the same minimized launch request as **Test quick**.

If a City export is already installed, the editor verifies its digest and saves changes to Player and any legacy checkpoint lists and icon names separately in `active-variant.start.json`. Quitting restores the prior export and preserves `active-variant.json` for restoring the original Urban 2 later. If interrupted, keep both files. After quitting RC Cars, the next start-line request or restore action recovers the temporary race changes first. With a free slot, the editor uses a temporary City export.

The other City race buttons share the same launch path. **Drive in RC Cars** uses Player, **Section in RC Cars** uses a practice point and **Start here in RC Cars** uses the grounded preview car's position and yaw. The editor sends a temporary start with the City scene. The native engine starts a new race. The browser suite intercepts the requests and checks their payloads without launching RC Cars.

City **Test quick** uses `Map Urban_2` and restores the original on exit. The headless integration test exercises export and recovery in a temporary directory. It never starts the game.

## One-time Steam setup

1. Set the game to windowed 1920 × 1080 for races. The HUD checks expect the English interface at this resolution. The menu may use a different resolution.
2. Copy [Start-RCCars.cmd](Start-RCCars.cmd) into your installed RC Cars directory next to `RCCars.exe`. Back up any existing file with the same name.
3. Open RC Cars in Steam and go to **Properties → General → Launch Options**. Save any existing launch options and enter the following line.

```text
C:\Windows\System32\cmd.exe /d /c Start-RCCars.cmd %command%
```

The script starts the game directly. It uses developer launch flags only when it finds the temporary editor test marker in `debug.gm`. Restore your previous Steam launch options to return to the standard launcher.

If the game repeatedly asks for DirectPlay and fails to start, back up `Config.gm` and check its `NET_Init` setting. On the tested installation, `Set "NET_Init" 0` allowed single-player startup with multiplayer disabled. It leaves Windows DirectPlay unchanged. The optional setting `Set "AutoRunIntro" 0` skips the intro.

## Start at the selected track

Quit any running race. In the 3D editor, choose **Watch Steam launch**. To test an edited project, first save and apply it. When **Click Play in Steam** appears, click **Play** in Steam within 120 seconds. Leave the game running and visible until the check finishes. Quit through the game menu and use **Restore original** if you applied a variant.

You can also run the same check from the repository root.

```powershell
python -m e2e --watch --track Beach_1 --timeout 120
```

Replace `Beach_1` with the original slot name, such as `Urban_2` or `Country_3`. Watch mode creates a temporary `debug.gm` that requests a single-player race on the chosen track. The runner refuses to overwrite an existing file. It removes its own unchanged file when the interface loads or the test finishes. Avoid force-closing the runner while it waits.

## Other modes

- `python -m e2e --track Beach_1` observes an existing debug race. Add `--pid 1234` if multiple sessions are running. The default timeout is 45 seconds.
- `python -m e2e --launch --track Beach_1` explicitly starts the game with `-dev -debug=5`. The runner requests a non-activating window, but the game can still take focus. Use watch mode if you want to decide when the game starts.
- `--drive` explicitly requests keyboard input. After at least four seconds of racing with a moving clock, the runner holds Up for 0.8 seconds if the game already has focus and the key is free. It releases the key on focus loss. It checks for changes on both sides of the car. This is a motion check and cannot validate the driving physics.

## Evidence and limits

The runner checks for a matching Map command under `debug.gm` and a completed interface load in the game log. The startup file listing alone names every scene. The runner then checks two 1920 × 1080 frames for both gauges, the lap display and a moving clock. A paused or minimized session can time out. These checks do not prove that a particular edit is drivable.

Each run creates a directory under `e2e/runs` with `result.json`, the selected scene digest, a log excerpt if available and a window capture for a recognized race. A successful drive check also saves `after.png`. Exit code 0 indicates success. Exit code 3 means the Steam watcher did not see the game process before the deadline. Other failed or skipped checks return 1.

Run `python -m unittest -v e2e.test_runner` for synthetic checks without starting RC Cars, recording the desktop or sending input.
