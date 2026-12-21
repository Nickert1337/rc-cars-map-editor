"""Use the installed 32-bit file library for the track viewer, via an in-memory pipe."""
import ctypes as c
from pathlib import Path
import re
import struct
import sys


def main():
    if c.sizeof(c.c_void_p) != 4:
        raise RuntimeError("The game library requires 32-bit Python.")
    folder = Path.cwd()
    library = str(folder / "CRSGame20.dll")
    win = c.WinDLL(library)
    dll = c.CDLL(library)
    ptr, uint, string = c.c_void_p, c.c_uint32, c.c_char_p

    def api(lib, name, result, *args):
        fn = getattr(lib, name)
        fn.argtypes = args
        fn.restype = result
        return fn

    # CRSGame20 expects its host to supply C runtime allocation functions.
    host = api(win, "_crsDllInit@8", uint, uint, ptr)
    crt = c.CDLL("msvcrt")
    for code, name in enumerate(("malloc", "calloc", "realloc", "free"), 410):
        if host(code, getattr(crt, name)) != 1:
            raise RuntimeError("CRSGame20 could not register memory callbacks.")
    entry = api(win, "_CRSGameInitDll@4", ptr, ptr)(None)
    event = c.CFUNCTYPE(c.c_int, c.c_int)(entry)
    event(1)
    pack = api(dll, "tioPackLoadRoot", ptr, string, string)
    op = api(dll, "tioInitFile", ptr, string, uint)
    size = api(dll, "tiohGetFileSize", uint, ptr)
    read = api(dll, "tiohbRead", uint, ptr, ptr, uint, uint)
    close = api(dll, "tiohTermHandle", uint, ptr)
    if not pack(b"RCCars.pack", b"CREATSTUDIOGames"):
        raise RuntimeError("Could not open RCCars.pack.")
    stream = sys.stdout.buffer
    try:
        for line in sys.stdin.buffer:
            name = line.rstrip(b"\r\n")
            if not re.fullmatch(rb"[A-Za-z0-9_ .()+-]{1,120}", name):
                raise ValueError("Invalid material name")
            handle = op(b"Textures.1\\" + name + b".csi", 5)
            if not handle:
                stream.write(struct.pack("<I", 0))
                continue
            try:
                length = size(handle)
                if not 160 <= length <= 32*1024*1024:
                    raise ValueError("Invalid CSI size")
                buf = c.create_string_buffer(length)
                if read(handle, buf, 1, length) != length or buf[:4] != b"MISC":
                    raise ValueError("Incomplete CSI image")
                # Only send the largest mip level to the viewer.
                width, height, stride = struct.unpack_from("<3I",buf,16)
                first = 160 + width*height*stride
                if first > length:
                    raise ValueError("Invalid CSI format")
                stream.write(struct.pack("<I",first))
                stream.write(memoryview(buf)[:first])
            finally:
                close(handle)
    finally:
        event(2)


if __name__ == "__main__":
    main()
