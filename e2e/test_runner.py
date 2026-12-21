import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch, Mock

import numpy as np
from PIL import Image, ImageDraw

from . import __main__ as runner
from .evidence import game_log_evidence, inspect_image, moving, timer_advanced, timer_pixels

ROOT = Path(__file__).parent
LOG = "Level: 0; debug.gm: \r\nLevel: 0; Map Beach_1\r\nLevel: 0; gmrLoadInterface(): complete\r\n"


def hud():
    image = Image.new("RGB",(560,315),"#6d91ad")
    draw = ImageDraw.Draw(image)
    draw.rectangle((0,160,559,314),fill="#edcc88")
    for x,y in [(15,235),(455,235),(446,4)]:
        draw.rectangle((x,y,x+51,y+31),fill="black",outline="white",width=3)
        draw.rectangle((x+4,y+4,x+32,y+21),fill="red")
    return image


class Checks(unittest.TestCase):
    def test_map_file_is_exclusive(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            path = Path(folder)/"debug.gm"
            first = runner.MapFile(path,"Beach_1")
            first.create()
            self.assertEqual(path.read_bytes(),b"Map Beach_1\r\n")
            other = runner.MapFile(path,"Urban_2")
            with self.assertRaises(FileExistsError):
                other.create()
            other.remove()
            self.assertTrue(path.exists())
            first.remove()
            self.assertFalse(path.exists())
            other.create()
            path.write_bytes(b"edited")
            with self.assertRaises(RuntimeError):
                other.remove()
            self.assertEqual(path.read_bytes(), b"edited")

    def test_logs(self):
        self.assertEqual(game_log_evidence(LOG),("beach_1",True))
        self.assertEqual(game_log_evidence(LOG+"Level: 0; debug.gm:\n"),(None,False))
        self.assertEqual(game_log_evidence("RCCarsDB/Beach_1.sb 17543 bytes\n"),(None,False))
        self.assertEqual(game_log_evidence("Level: 0; debug.gm:\nLevel: 0; Map Urban_2"),("urban_2",False))

    def test_hud_and_motion(self):
        race = hud()
        state, one = inspect_image(race)
        self.assertEqual(state,"race")
        paused=race.copy()
        ImageDraw.Draw(paused).rectangle((213,64,345,93),fill="red")
        self.assertEqual(inspect_image(paused)[0],"paused_or_banner")
        self.assertEqual(inspect_image(Image.new("RGB",(1920,1080)))[0],"blank")
        other = Image.new("RGB",(560,315),"cyan")
        ImageDraw.Draw(other).rectangle((0,160,559,314),fill="brown")
        self.assertNotEqual(inspect_image(other)[0],"race")
        self.assertFalse(moving(one,one))
        center = one.copy()
        center[:,120:220] = 0
        self.assertFalse(moving(one,center))
        self.assertTrue(moving(one,np.zeros_like(one)))
        clock = timer_pixels(race)
        self.assertFalse(timer_advanced(clock,clock))
        ImageDraw.Draw(race).rectangle((266,3,278,12),fill="black")
        self.assertTrue(timer_advanced(clock,timer_pixels(race)))

    def test_no_focus_no_input(self):
        user = Mock()
        with patch.object(runner.c,"windll",SimpleNamespace(user32=user),create=True), \
                patch.object(runner,"foreground",return_value=False):
            with self.assertRaises(RuntimeError):
                runner.throttle(50,42)
            user.keybd_event.assert_not_called()

    def test_passive_observer(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            game = Path(folder)
            (game/"RCCarsDB").mkdir()
            (game/"RCCarsDB"/"beach_1.sb").write_bytes(b"scene")
            (game/"game_dbg.log").write_text(LOG)
            args = SimpleNamespace(launch=False,drive=False,pid=42,track="Beach_1",timeout=10)
            proc = Mock(pid=42)
            proc.exe.return_value = str(game/"RCCars.exe")
            proc.create_time.return_value = 0
            user = Mock()
            user.IsIconic.return_value = False
            with patch.object(runner.c,"windll",SimpleNamespace(user32=user),create=True), \
                    patch.object(runner.psutil,"Process",return_value=proc), \
                    patch.object(runner.psutil,"Popen") as start, \
                    patch.object(runner,"game_window",return_value=10), \
                    patch.object(runner,"timer_advanced",return_value=True), \
                    patch.object(runner.ImageGrab,"grab",return_value=hud().resize((1920,1080))):
                report = {}
                runner.observe(args,game,report,game)
                self.assertEqual(report["screen"],"race")
                self.assertFalse((game/"debug.gm").exists())
                self.assertTrue((game/"start.png").is_file())
                start.assert_not_called()
                user.keybd_event.assert_not_called()
                args.pid=None
                args.watch=True
                report={}
                with patch.object(runner.psutil,"process_iter",return_value=[]), \
                        patch.object(runner,"wait_for_steam_start",return_value=proc), \
                        patch.object(runner,"read_log",side_effect=[b"",LOG.encode(),LOG.encode(),LOG.encode()]):
                    runner.observe(args,game,report,game)
                self.assertEqual(report["screen"],"race")
                self.assertFalse((game/"debug.gm").exists())
                start.assert_not_called()
                user.SetForegroundWindow.assert_not_called()
                user.ShowWindow.assert_not_called()
                user.keybd_event.assert_not_called()
                args.watch=False
                args.pid=42
                args.track="Urban_2"
                (game/"RCCarsDB"/"urban_2.sb").write_bytes(b"scene")
                with self.assertRaisesRegex(RuntimeError,"Unexpected track"):
                    runner.observe(args,game,{},game)


if __name__=="__main__":
    unittest.main()
