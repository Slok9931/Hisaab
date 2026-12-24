import io
import tempfile

import av
import pytest

from app.convert import audio_seconds, to_voice_note, video_details


def upload(data):
    """As the server gets it: a temporary file, which is also open for writing."""
    file = tempfile.SpooledTemporaryFile(max_size=1024)
    file.write(data)
    file.seek(0)
    return file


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
    return upload(output.getvalue())


@pytest.mark.parametrize(("format", "codec"), [("webm", "libopus"), ("mp4", "aac")])
def test_browser_recordings_become_voice_notes(format, codec):
    voice, seconds = to_voice_note(recording(format, codec))
    assert seconds == 2
    with av.open(voice) as result:
        assert result.format.name == "ogg"
        assert result.streams.audio[0].codec_context.name in ("opus", "libopus")


def test_unreadable_video_is_still_sendable():
    file = upload(b"not a video")
    assert video_details(file) is None
    assert audio_seconds(file) is None
    assert file.tell() == 0


def test_details_are_read_without_changing_the_upload():
    output = io.BytesIO()
    with av.open(output, "w", format="mp4") as container:
        stream = container.add_stream("libx264", rate=10)
        stream.width, stream.height, stream.pix_fmt = 64, 48, "yuv420p"
        for i in range(20):
            frame = av.VideoFrame(64, 48, "yuv420p")
            frame.pts = i
            container.mux(stream.encode(frame))
        container.mux(stream.encode(None))
    video = upload(output.getvalue())
    assert video_details(video) == (2, 64, 48)
    assert audio_seconds(video) is None
    assert video.read() == output.getvalue()

    sound = recording("mp4", "aac")
    before = sound.read()
    sound.seek(0)
    assert audio_seconds(sound) == 2
    assert sound.read() == before
