import io

import av
import pytest

from app.convert import to_voice_note, video_details


def recording(format, codec, seconds=2):
    """A silent recording like the ones browsers make."""
    output = io.BytesIO()
    with av.open(output, "w", format=format) as container:
        stream = container.add_stream(codec, rate=48_000, layout="mono")
        sample_format = stream.codec_context.format.name
        for i in range(seconds * 50):
            frame = av.AudioFrame(format=sample_format, layout="mono", samples=960)
            for plane in frame.planes:
                plane.update(bytes(plane.buffer_size))
            frame.sample_rate, frame.pts = 48_000, i * 960
            container.mux(stream.encode(frame))
        container.mux(stream.encode(None))
    output.seek(0)
    return output


@pytest.mark.parametrize(("format", "codec"), [("webm", "libopus"), ("mp4", "aac")])
def test_browser_recordings_become_voice_notes(format, codec):
    voice, seconds = to_voice_note(recording(format, codec))
    assert seconds == 2
    with av.open(voice) as result:
        assert result.format.name == "ogg"
        assert result.streams.audio[0].codec_context.name in ("opus", "libopus")


def test_unreadable_video_is_still_sendable():
    file = io.BytesIO(b"not a video")
    assert video_details(file) is None
    assert file.tell() == 0
