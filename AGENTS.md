# Project guidelines

- Write documentation, interface text, comments and commit messages in English.
- Keep terrain, checkpoints, objects and playtesting in the single 3D editor.
- This is a bring-your-own-game project. Read assets from the user's installed RC Cars copy. Never commit game data, extracted textures, game libraries, local projects, recovery files or test reports.
- After editor changes, run `python -m unittest discover -v` and `npm.cmd run screenshots`. Inspect the current interface captures in `docs/screenshots`, update README references as needed and include changed screenshots in the same commit. Extend `screenshots.py` for new visible features.
- Keep automated checks headless. Do not steal focus or launch the game during routine tests. Use the passive Steam watch flow for interactive playtests.
- After each completed editor change, restart the local editor in Chrome with a fresh Python server and verify the scene and textures load. Reopen the current track when possible. Keep any window with unsaved edits open and never discard a project or interrupt an active playtest.
