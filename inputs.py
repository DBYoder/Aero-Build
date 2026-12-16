"""Controller input independent of the browser's focus and gamepad policies."""

import asyncio
import ctypes as ct
import json
import sys
from collections import defaultdict

BUTTONS = (
    "a",
    "b",
    "x",
    "y",
    "back",
    None,
    "menu",
    None,
    None,
    "lb",
    "rb",
    "up",
    "down",
    "left",
    "right",
)
XINPUT = {
    1: "up",
    2: "down",
    4: "left",
    8: "right",
    16: "menu",
    32: "back",
    256: "lb",
    512: "rb",
    4096: "a",
    8192: "b",
    16384: "x",
    32768: "y",
}


def report(data):
    print("AERO_EVENT " + json.dumps(data), flush=True)


class Controllers:
    def __init__(self):
        self.states = defaultdict(set)
        self.names = {}
        self.error = ""

    def update(self, identifier, name, buttons):
        if self.states[identifier] == buttons and self.names.get(identifier) == name:
            return
        if name:
            self.names[identifier] = name
        else:
            self.names.pop(identifier, None)
        self.states[identifier] = buttons
        report(
            {"type": "pad", "id": identifier, "name": name, "buttons": sorted(buttons)}
        )

    async def poll(self):
        try:
            if sys.platform == "win32":
                get = ct.windll.xinput1_4.XInputGetState
                state = ct.create_string_buffer(16)
                while True:
                    for i in range(4):
                        live = get(i, ct.byref(state)) == 0
                        bits = int.from_bytes(state.raw[4:6], "little") if live else 0
                        self.update(
                            f"xinput{i}",
                            f"Xbox {i + 1}" if live else None,
                            {b for mask, b in XINPUT.items() if bits & mask},
                        )
                    await asyncio.sleep(0.02)
            else:
                s = ct.CDLL("libSDL3.so.0")
                s.SDL_SetHint(b"SDL_JOYSTICK_ALLOW_BACKGROUND_EVENTS", b"1")
                s.SDL_Init.restype = ct.c_bool
                if not s.SDL_Init(0x2000):
                    raise RuntimeError("Could not start SDL gamepad input")
                s.SDL_GetGamepads.restype = ct.POINTER(ct.c_uint32)
                s.SDL_OpenGamepad.restype = ct.c_void_p
                s.SDL_GetGamepadName.restype = ct.c_char_p
                s.SDL_GetGamepadButton.restype = ct.c_bool
                handles = {}
                tick = 0
                try:
                    while True:
                        s.SDL_PumpEvents()
                        if not tick % 40:
                            count = ct.c_int()
                            devices = s.SDL_GetGamepads(ct.byref(count))
                            ids = {devices[i] for i in range(count.value)}
                            s.SDL_free(devices)
                            for i in set(handles) - ids:
                                s.SDL_CloseGamepad(handles.pop(i)[0])
                                self.update(f"sdl{i}", None, set())
                            for i in ids - set(handles):
                                h = ct.c_void_p(s.SDL_OpenGamepad(i))
                                if h:
                                    handles[i] = (
                                        h,
                                        (s.SDL_GetGamepadName(h) or b"Gamepad").decode(
                                            errors="replace"
                                        ),
                                    )
                        for i, (h, name) in handles.items():
                            self.update(
                                f"sdl{i}",
                                name,
                                {
                                    b
                                    for n, b in enumerate(BUTTONS)
                                    if b and s.SDL_GetGamepadButton(h, n)
                                },
                            )
                        tick += 1
                        await asyncio.sleep(0.02)
                finally:
                    s.SDL_Quit()
        except (OSError, AttributeError, RuntimeError) as e:
            self.error = str(e)


ZAP_SUFFIX = "-19ca-4651-86e5-fa29dcdd09d1"
ZAP = "00000001" + ZAP_SUFFIX


def play_buttons(data):
    """Zwift Play controller notification. Fields are protobuf varints, active low."""
    source = iter(data)

    def number():
        n = 0
        for shift in range(0, 70, 7):
            b = next(source)
            n |= (b & 127) << shift
            if b < 128:
                return n
        raise ValueError("Invalid button value")

    fields = {}
    for tag in source:
        if tag & 7:
            raise ValueError("Unsupported Play firmware message")
        fields[tag >> 3] = number()
    right = fields.get(1) == 0
    keys = (
        ("y", "x", "a", "b", "rb") if right else ("up", "left", "right", "down", "lb")
    )
    return {key for i, key in enumerate(keys, 2) if fields.get(i) == 0}


async def connect_play(client, kind, controllers):
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.ciphers.aead import AESCCM
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF

    private = ec.generate_private_key(ec.SECP256R1())
    public = private.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )[1:]
    ready = asyncio.Event()
    cipher = iv = None

    def message(_, packet):
        nonlocal cipher, iv
        data = bytes(packet)
        try:
            if data.startswith(b"RideOn\x01\x03"):
                peer = data[8:]
                point = ec.EllipticCurvePublicKey.from_encoded_point(
                    ec.SECP256R1(), b"\x04" + peer
                )
                secret = private.exchange(ec.ECDH(), point)
                material = HKDF(hashes.SHA256(), 36, peer + public, b"").derive(secret)
                cipher = AESCCM(material[:32], tag_length=4)
                iv = material[32:]
                ready.set()
            elif cipher and len(data) > 8:
                plain = cipher.decrypt(iv + data[:4], data[4:], None)
                if plain[0] == 7:
                    controllers.update(kind, kind, play_buttons(plain[1:]))
        except (ValueError, InvalidTag, StopIteration, IndexError):
            controllers.error = (
                "Unrecognized Zwift Play message. Check controller firmware."
            )

    await client.start_notify("00000002" + ZAP_SUFFIX, message)
    await client.start_notify("00000004" + ZAP_SUFFIX, message)
    char = client.services.get_characteristic("00000003" + ZAP_SUFFIX)
    await client.write_gatt_char(
        char, b"RideOn\x00\x09" + public, response="write" in char.properties
    )
    await asyncio.wait_for(ready.wait(), 6)
    controllers.update(kind, kind, set())
