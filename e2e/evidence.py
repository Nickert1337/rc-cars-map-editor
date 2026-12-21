"""Recognize independent launch, race and scene evidence."""
import re

import numpy as np
from PIL import Image

TRACK = r"(?:beach_[1-4]|country_[1-4]|urban_[12])"
MAP = re.compile(rf"^Level: 0;\s*Map\s+({TRACK})\s*$", re.I)
READY = "gmrLoadInterface(): complete"


def game_log_evidence(text):
    """The game's startup file listing always contains all ten scenes."""
    _, found, session = text.rpartition("Level: 0; debug.gm:")
    track = None
    if found:
        for line in session.splitlines():
            match = MAP.fullmatch(line)
            if match:
                track = match[1].casefold()
            elif READY in line:
                return track, True
    return track, False


def inspect_image(image):
    """Compare normalized regions of the English RC Cars client area."""
    small = image.convert("RGB").resize((560, 315), Image.Resampling.BILINEAR)
    rgb = np.asarray(small, dtype=np.int16)
    r, g, b = rgb.transpose(2, 0, 1)
    red = (r > 126) & (r > g + 55) & (r > b + 39)
    green = (g > 80) & (g > r + 41) & (g > b + 37)
    white = (r > 175) & (g > 175) & (b > 175)
    dark = (r < 90) & (g < 90) & (b < 90)
    center = rgb[75:240, 110:450].mean(axis=2)
    if center.std() < 7 or center.mean() < 9:
        return "blank", center
    # Green Race button, red header, red action buttons, golden menu background.
    gold = (r > 177) & (g > 104) & (b < 99)
    if (image.size == (800, 600) and green[280:307, 7:116].mean() > .17
            and red[10:36, :150].mean() > .18 and red[70:133, 466:].mean() > .22
            and gold.mean() > .14):
        return "menu", center
    # Speedometer rings, lower middle boost meter and lap display.
    def instrument(y, x):
        return (red[y, x].sum() > 19 and white[y, x].sum() > 22
                and dark[y, x].sum() > 50)

    left = instrument(slice(220, 312), slice(3, 125))
    right = instrument(slice(220, 312), slice(435, 557))
    lap = instrument(slice(2, 45), slice(430, 555))
    if left and right and lap:
        if all(red[64:93, x:x+25].mean()>.26 for x in range(217,342,25)):
            return "paused_or_banner", center
        return "race", center
    return "other", center


def timer_pixels(image):
    # Centiseconds in the small white clock at the top centre of the race HUD.
    gray = image.convert("L").resize((560,315), Image.Resampling.BILINEAR)
    return np.asarray(gray, dtype=np.int16)[1:15,262:300]


def timer_advanced(before, after):
    return before is not None and int((np.abs(after - before) > 25).sum()) >= 12


def moving(previous, current):
    """Look away from the pulsing boost icon, timer, car paint and lap counter."""
    if previous is None:
        return False
    change = np.abs(previous - current) > 12
    return change[:, :85].mean() > .06 and change[:, -85:].mean() > .06
