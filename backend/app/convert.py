"""Prepares recordings and videos the way Telegram expects them. Blocking: run in a thread.

Uploads are temporary files opened for writing too, and without "r" PyAV would write to them.
"""

import io
from typing import BinaryIO

import av
from av.audio.resampler import AudioResampler

RATE = 48_000


def to_voice_note(source: BinaryIO) -> tuple[io.BytesIO, int]:
    """Browsers record WebM or MP4, but voice notes must be Opus in Ogg. Returns it with seconds."""
    output = io.BytesIO()
    samples = 0
    with av.open(source, "r") as recording, av.open(output, "w", format="ogg") as ogg:
        stream = ogg.add_stream("libopus", rate=RATE, layout="mono", options={"b": "32k"})
        resampler = AudioResampler(format="s16", layout="mono", rate=RATE, frame_size=960)

        def write(frame) -> None:
            nonlocal samples
            for part in resampler.resample(frame):
                samples += part.samples
                part.pts = None
                ogg.mux(stream.encode(part))

        for frame in recording.decode(audio=0):
            write(frame)
        write(None)
        ogg.mux(stream.encode(None))
    if not samples:
        raise ValueError("The recording is empty")
    output.seek(0)
    return output, max(1, round(samples / RATE))


def video_details(source: BinaryIO) -> tuple[float, int, int] | None:
    """Seconds, width and height, so Telegram shows a player with the right shape."""
    try:
        with av.open(source, "r") as container:
            stream = container.streams.video[0]
            seconds = (container.duration or 0) / av.time_base
            return seconds, stream.width, stream.height
    except (av.FFmpegError, IndexError):
        return None
    finally:
        source.seek(0)


def audio_seconds(source: BinaryIO) -> int | None:
    """How long a sound file is, so Telegram shows a player for it."""
    try:
        with av.open(source, "r") as container:
            return (
                round((container.duration or 0) / av.time_base) if container.streams.audio else None
            )
    except av.FFmpegError:
        return None
    finally:
        source.seek(0)
